const express = require('express');
const cors = require('cors');
const path = require('path');
const multer = require('multer');
const fs = require('fs');
const crypto = require('crypto');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const http = require('http');
require('dotenv').config();

const { db, dbPath, normalizeItemText } = require('./db');
const { hashPassword, verifyPassword } = require('./hash-password');

const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true } });

const PORT = process.env.PORT || 9001;
const uploadDir = path.join(__dirname, 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

// Resolve or persist a strong cryptographic JWT secret (never a static hardcoded string)
function loadOrCreateJwtSecret() {
    if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16) {
        return process.env.JWT_SECRET.trim();
    }
    const secretFile = path.join(path.dirname(dbPath), '.jwt_secret');
    try {
        if (fs.existsSync(secretFile)) {
            const existing = fs.readFileSync(secretFile, 'utf8').trim();
            if (existing.length >= 32) return existing;
        }
        const generated = crypto.randomBytes(32).toString('hex');
        fs.writeFileSync(secretFile, generated, { mode: 0o600 });
        return generated;
    } catch (err) {
        console.warn('Could not persist .jwt_secret file, using ephemeral secret:', err.message);
        return crypto.randomBytes(32).toString('hex');
    }
}

const JWT_SECRET = loadOrCreateJwtSecret();

// Resolve password hash: prefer SHOPPER_PASSWORD_HASH (scrypt:<salt>:<hash>),
// or hash SHOPPER_PASSWORD / APP_PASSWORD in memory at startup so verification never compares plaintext.
function resolvePasswordHash() {
    if (process.env.SHOPPER_PASSWORD_HASH && process.env.SHOPPER_PASSWORD_HASH.trim()) {
        return process.env.SHOPPER_PASSWORD_HASH.trim();
    }
    const legacyPlain = process.env.SHOPPER_PASSWORD || process.env.APP_PASSWORD;
    if (legacyPlain) {
        return hashPassword(legacyPlain);
    }
    console.warn('WARNING: No SHOPPER_PASSWORD_HASH or SHOPPER_PASSWORD set. Using fallback dev password "todo".');
    return hashPassword('todo');
}

const PASSWORD_HASH = resolvePasswordHash();

// Initialize Gemini
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const genAI = process.env.GEMINI_API_KEY ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY) : null;

// Middleware
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Serve static files from the React app
app.use(express.static(path.join(__dirname, '../client/dist')));
app.use('/uploads', express.static(uploadDir, { maxAge: '7d', dotfiles: 'deny' }));

// Socket.IO JWT authentication
io.use((socket, next) => {
    const authToken =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '');
    if (!authToken) {
        return next(new Error('Authentication required'));
    }
    jwt.verify(authToken, JWT_SECRET, (err, user) => {
        if (err) return next(new Error('Invalid token'));
        socket.user = user;
        next();
    });
});

io.on('connection', (socket) => {
    socket.on('disconnect', () => {});
});

// Configure Multer for safe image uploads
const ALLOWED_IMAGE_MIMES = new Map([
    ['image/jpeg', '.jpg'],
    ['image/png', '.png'],
    ['image/webp', '.webp'],
    ['image/gif', '.gif'],
    ['image/heic', '.heic'],
    ['image/heif', '.heif']
]);

const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, uploadDir);
    },
    filename: function (req, file, cb) {
        const ext = ALLOWED_IMAGE_MIMES.get(file.mimetype) || '.jpg';
        cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`);
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Only image uploads are allowed'));
        }
    }
});

function removeUploadFile(imagePath) {
    if (!imagePath || typeof imagePath !== 'string') return;
    const filename = path.basename(imagePath);
    const fullPath = path.join(uploadDir, filename);
    try {
        if (fs.existsSync(fullPath)) {
            fs.unlinkSync(fullPath);
        }
    } catch (err) {
        console.error('Failed to delete uploaded image:', err.message);
    }
}

function cleanupOrphanedUploads() {
    try {
        const referenced = new Set(
            db.prepare('SELECT image_path FROM items WHERE image_path IS NOT NULL')
                .all()
                .map(r => path.basename(r.image_path))
        );
        for (const file of fs.readdirSync(uploadDir)) {
            if (file.startsWith('.')) continue;
            if (referenced.has(file)) continue;
            const fullPath = path.join(uploadDir, file);
            if (fs.statSync(fullPath).isFile()) {
                fs.unlinkSync(fullPath);
            }
        }
    } catch (err) {
        console.error('Upload cleanup error:', err.message);
    }
}

// Simple in-memory login rate limiter (max 10 failed attempts per 15 min per IP)
const loginAttempts = new Map();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 10;

function checkLoginRateLimit(ip) {
    const now = Date.now();
    const entry = loginAttempts.get(ip);
    if (!entry) return { allowed: true };
    if (now - entry.firstAttempt > LOGIN_WINDOW_MS) {
        loginAttempts.delete(ip);
        return { allowed: true };
    }
    if (entry.count >= MAX_FAILED_ATTEMPTS) {
        const retryAfterSec = Math.ceil((LOGIN_WINDOW_MS - (now - entry.firstAttempt)) / 1000);
        return { allowed: false, retryAfterSec };
    }
    return { allowed: true };
}

function recordFailedLogin(ip) {
    const now = Date.now();
    const entry = loginAttempts.get(ip);
    if (!entry || now - entry.firstAttempt > LOGIN_WINDOW_MS) {
        loginAttempts.set(ip, { count: 1, firstAttempt: now });
    } else {
        entry.count += 1;
    }
}

// Auth Middleware
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return res.sendStatus(401);

    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) return res.sendStatus(403);
        req.user = user;
        next();
    });
};

function sanitizeStoreId(rawStoreId) {
    if (rawStoreId === null || rawStoreId === undefined || rawStoreId === '') return null;
    const parsed = Number(rawStoreId);
    if (!Number.isInteger(parsed) || parsed <= 0) return null;
    const exists = db.prepare('SELECT id FROM stores WHERE id = ?').get(parsed);
    return exists ? parsed : null;
}

function sanitizeQuantity(rawQty, fallback = 1) {
    if (rawQty === null || rawQty === undefined || rawQty === '') return fallback;
    const parsed = parseInt(rawQty, 10);
    if (!Number.isFinite(parsed) || parsed < 1) return 1;
    return Math.min(999, parsed);
}

// Parse explicit multiplier syntax like "2x Milk", "3× Avocados", or "Milk x2" without touching "2% Milk" or "2x4"
function parseTextAndQuantity(rawText, explicitQty) {
    let clean = String(rawText || '').trim();
    let parsedQty = null;

    const leadingMatch = clean.match(/^(\d{1,3})\s*[x×]\s+(.+)$/i);
    if (leadingMatch) {
        parsedQty = parseInt(leadingMatch[1], 10);
        clean = leadingMatch[2].trim();
    } else {
        const trailingMatch = clean.match(/^(.+?)\s+[x×]\s*(\d{1,3})$/i);
        if (trailingMatch) {
            clean = trailingMatch[1].trim();
            parsedQty = parseInt(trailingMatch[2], 10);
        }
    }

    const baseQty = sanitizeQuantity(explicitQty, 1);
    const finalQty = parsedQty !== null
        ? sanitizeQuantity(baseQty > 1 ? baseQty * parsedQty : parsedQty, 1)
        : baseQty;

    return { text: clean, quantity: finalQty };
}

// Health check
app.get('/healthz', (req, res) => {
    res.json({ ok: true });
});

// Login
app.post('/api/login', (req, res) => {
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const limit = checkLoginRateLimit(clientIp);
    if (!limit.allowed) {
        return res.status(429).json({
            error: `Too many failed attempts. Try again in ${Math.ceil(limit.retryAfterSec / 60)} min.`
        });
    }

    const { password } = req.body || {};
    if (verifyPassword(password, PASSWORD_HASH)) {
        loginAttempts.delete(clientIp);
        const token = jwt.sign({ user: 'family' }, JWT_SECRET);
        res.json({ token });
    } else {
        recordFailedLogin(clientIp);
        res.status(401).json({ error: 'Invalid password' });
    }
});

// Get app configuration
app.get('/api/config', authenticateToken, (req, res) => {
    res.json({
        aiEnabled: Boolean(genAI)
    });
});

// Get all stores
app.get('/api/stores', authenticateToken, (req, res) => {
    try {
        const stores = db.prepare('SELECT * FROM stores ORDER BY name ASC').all();
        res.json(stores);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Add a new store
app.post('/api/stores', authenticateToken, (req, res) => {
    const name = String(req.body?.name || '').trim();
    const color = String(req.body?.color || '#38bdf8').trim();
    if (!name) return res.status(400).json({ error: 'Store name is required' });
    try {
        const info = db.prepare('INSERT INTO stores (name, color) VALUES (?, ?)').run(name, color);
        const newStore = db.prepare('SELECT * FROM stores WHERE id = ?').get(info.lastInsertRowid);
        io.emit('store_added', newStore);
        res.json(newStore);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Update a store
app.put('/api/stores/:id', authenticateToken, (req, res) => {
    const name = String(req.body?.name || '').trim();
    const color = String(req.body?.color || '#38bdf8').trim();
    const id = parseInt(req.params.id, 10);
    if (!name) return res.status(400).json({ error: 'Store name is required' });
    try {
        db.prepare('UPDATE stores SET name = ?, color = ? WHERE id = ?').run(name, color, id);
        const updated = db.prepare('SELECT * FROM stores WHERE id = ?').get(id);
        if (!updated) return res.status(404).json({ error: 'Store not found' });
        io.emit('store_updated', updated);
        res.json(updated);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Delete a store
app.delete('/api/stores/:id', authenticateToken, (req, res) => {
    const id = parseInt(req.params.id, 10);
    try {
        db.prepare('DELETE FROM stores WHERE id = ?').run(id);
        io.emit('store_deleted', id);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get all items (uncompleted first, newest first)
app.get('/api/items', authenticateToken, (req, res) => {
    try {
        const items = db.prepare('SELECT * FROM items ORDER BY completed ASC, created_at DESC, id DESC').all();
        res.json(items);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Add one or multiple items (merges quantity if same uncompleted item already exists)
app.post('/api/items', authenticateToken, (req, res) => {
    try {
        const insertStmt = db.prepare('INSERT INTO items (text, quantity, store_id) VALUES (?, ?, ?)');
        const selectStmt = db.prepare('SELECT * FROM items WHERE id = ?');
        const allItemsStmt = db.prepare('SELECT * FROM items');

        function upsertSingleEntry(entry, existingPool) {
            const { text: cleanText, quantity } = parseTextAndQuantity(entry?.text, entry?.quantity);
            if (!cleanText) return null;

            const storeId = sanitizeStoreId(entry?.store_id);
            const norm = normalizeItemText(cleanText);

            const activeMatch = existingPool.find(i => !i.completed && normalizeItemText(i.text) === norm);
            if (activeMatch) {
                const nextQty = sanitizeQuantity((activeMatch.quantity || 1) + quantity, 1);
                const nextStore = storeId !== null ? storeId : activeMatch.store_id;
                db.prepare('UPDATE items SET quantity = ?, store_id = ? WHERE id = ?')
                    .run(nextQty, nextStore, activeMatch.id);
                const updated = selectStmt.get(activeMatch.id);
                Object.assign(activeMatch, updated);
                return { item: updated, event: 'item_updated' };
            }

            const completedMatch = existingPool.find(i => i.completed && normalizeItemText(i.text) === norm);
            if (completedMatch) {
                const nextStore = storeId !== null ? storeId : completedMatch.store_id;
                db.prepare('UPDATE items SET completed = 0, quantity = ?, store_id = ? WHERE id = ?')
                    .run(quantity, nextStore, completedMatch.id);
                const updated = selectStmt.get(completedMatch.id);
                Object.assign(completedMatch, updated);
                return { item: updated, event: 'item_updated' };
            }

            const info = insertStmt.run(cleanText, quantity, storeId);
            const created = selectStmt.get(info.lastInsertRowid);
            existingPool.push(created);
            return { item: created, event: 'item_added' };
        }

        // Batch mode: { items: [{ text, quantity, store_id }] }
        if (Array.isArray(req.body?.items)) {
            const results = [];
            const tx = db.transaction((entries) => {
                const pool = allItemsStmt.all();
                for (const entry of entries) {
                    const outcome = upsertSingleEntry(entry, pool);
                    if (outcome) results.push(outcome);
                }
            });
            tx(req.body.items);
            for (const r of results) {
                io.emit(r.event, r.item);
            }
            return res.json({ items: results.map(r => r.item) });
        }

        // Single item mode
        if (!String(req.body?.text || '').trim()) {
            return res.status(400).json({ error: 'Item text is required' });
        }

        const pool = allItemsStmt.all();
        const outcome = upsertSingleEntry(req.body, pool);
        if (!outcome) return res.status(400).json({ error: 'Item text is required' });
        io.emit(outcome.event, outcome.item);
        res.json(outcome.item);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

async function identifyImageWithGemini(filePath, mimeType) {
    const imageBase64 = fs.readFileSync(filePath).toString('base64');
    const prompt = "Identify the grocery or household item in this photo. Return ONLY the concise item name (1 to 4 words, e.g. 'Milk', 'Avocados', 'Dish Soap'), nothing else.";
    const modelsToTry = [GEMINI_MODEL, 'gemini-2.0-flash'].filter((v, idx, arr) => v && arr.indexOf(v) === idx);

    let lastError = null;
    for (const modelName of modelsToTry) {
        try {
            const model = genAI.getGenerativeModel({ model: modelName });
            const result = await model.generateContent([
                prompt,
                { inlineData: { data: imageBase64, mimeType } }
            ]);
            const text = result.response?.text()?.trim();
            if (text) return text.replace(/^["']|["']$/g, '');
        } catch (err) {
            lastError = err;
            console.warn(`Gemini model ${modelName} failed:`, err.message);
        }
    }
    throw lastError || new Error('Gemini identification failed');
}

// Upload image and identify item
app.post('/api/upload', authenticateToken, (req, res) => {
    upload.single('image')(req, res, async (uploadErr) => {
        if (uploadErr) {
            return res.status(400).json({ error: uploadErr.message });
        }
        if (!req.file) {
            return res.status(400).json({ error: 'No image uploaded' });
        }

        const imagePath = `/uploads/${req.file.filename}`;
        const explicitStoreId = sanitizeStoreId(req.body?.store_id);
        const qty = sanitizeQuantity(req.body?.quantity, 1);
        const placeholderText = genAI ? 'Identifying...' : 'Photo Item';

        try {
            const info = db.prepare('INSERT INTO items (text, quantity, image_path, store_id) VALUES (?, ?, ?, ?)')
                .run(placeholderText, qty, imagePath, explicitStoreId);
            const newItem = db.prepare('SELECT * FROM items WHERE id = ?').get(info.lastInsertRowid);

            res.json(newItem);
            io.emit('item_added', newItem);

            if (genAI) {
                (async () => {
                    try {
                        const identifiedText = await identifyImageWithGemini(req.file.path, req.file.mimetype);
                        db.prepare('UPDATE items SET text = ? WHERE id = ?')
                            .run(identifiedText, newItem.id);
                        const updatedItem = db.prepare('SELECT * FROM items WHERE id = ?').get(newItem.id);
                        io.emit('item_updated', updatedItem);
                    } catch (error) {
                        console.error('Background Gemini API Error:', error.message);
                        const fallbackText = 'Photo Item (tap to name)';
                        db.prepare('UPDATE items SET text = ? WHERE id = ?').run(fallbackText, newItem.id);
                        const updatedItem = db.prepare('SELECT * FROM items WHERE id = ?').get(newItem.id);
                        io.emit('item_updated', updatedItem);
                    }
                })();
            }
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });
});

// Update item (completed status, text, quantity, or store_id)
app.put('/api/items/:id', authenticateToken, (req, res) => {
    const { completed, text, store_id, quantity } = req.body || {};
    const id = parseInt(req.params.id, 10);

    try {
        const existing = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
        if (!existing) return res.status(404).json({ error: 'Item not found' });

        const updates = [];
        const params = [];
        let parsedFromTextQty = null;

        if (text !== undefined) {
            const parsed = parseTextAndQuantity(text, 1);
            if (!parsed.text) return res.status(400).json({ error: 'Item text cannot be empty' });
            updates.push('text = ?');
            params.push(parsed.text);
            if (parsed.quantity > 1 && quantity === undefined) {
                parsedFromTextQty = parsed.quantity;
            }
        }
        if (quantity !== undefined || parsedFromTextQty !== null) {
            updates.push('quantity = ?');
            params.push(sanitizeQuantity(quantity !== undefined ? quantity : parsedFromTextQty, 1));
        }
        if (completed !== undefined) {
            updates.push('completed = ?');
            params.push(completed ? 1 : 0);
        }
        if (store_id !== undefined) {
            updates.push('store_id = ?');
            params.push(sanitizeStoreId(store_id));
        }

        if (updates.length > 0) {
            params.push(id);
            db.prepare(`UPDATE items SET ${updates.join(', ')} WHERE id = ?`).run(...params);

            const updatedItem = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
            io.emit('item_updated', updatedItem);
            res.json({ success: true, item: updatedItem });
        } else {
            res.json({ success: true, item: existing });
        }
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Delete all completed items
app.delete('/api/items/completed', authenticateToken, (req, res) => {
    try {
        const completedImages = db.prepare('SELECT image_path FROM items WHERE completed = 1 AND image_path IS NOT NULL').all();
        const info = db.prepare('DELETE FROM items WHERE completed = 1').run();
        for (const row of completedImages) {
            removeUploadFile(row.image_path);
        }
        io.emit('items_cleared');
        res.json({ success: true, changes: info.changes });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Delete single item
app.delete('/api/items/:id', authenticateToken, (req, res) => {
    const id = parseInt(req.params.id, 10);
    try {
        const existing = db.prepare('SELECT image_path FROM items WHERE id = ?').get(id);
        db.prepare('DELETE FROM items WHERE id = ?').run(id);
        if (existing?.image_path) {
            removeUploadFile(existing.image_path);
        }
        io.emit('item_deleted', id);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Catch-all handler for SPA routing
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '../client/dist/index.html'));
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`Shopper server running on port ${PORT}`);
    cleanupOrphanedUploads();
});
