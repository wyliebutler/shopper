const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// Use a volume path in production, or local file in dev
const dbPath = process.env.DB_PATH || path.join(__dirname, 'shopper.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new Database(dbPath);

// Enable WAL for better concurrency and enforce foreign keys (ON DELETE SET NULL)
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS stores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    color TEXT DEFAULT '#38bdf8',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL,
    quantity INTEGER DEFAULT 1,
    completed INTEGER DEFAULT 0,
    image_path TEXT,
    store_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL
  )
`);

// Smart item memory: remembers frequent items and their preferred store
db.exec(`
  CREATE TABLE IF NOT EXISTS item_history (
    normalized_text TEXT PRIMARY KEY,
    text TEXT NOT NULL,
    store_id INTEGER,
    use_count INTEGER DEFAULT 1,
    last_used_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL
  )
`);

function addColumnIfNotExists(tableName, columnName, definition) {
    const tableInfo = db.prepare(`PRAGMA table_info(${tableName})`).all();
    const columnExists = tableInfo.some(col => col.name === columnName);

    if (!columnExists) {
        console.log(`Adding column ${columnName} to ${tableName}...`);
        db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`);
    }
}

addColumnIfNotExists('items', 'image_path', 'TEXT');
addColumnIfNotExists('items', 'store_id', 'INTEGER REFERENCES stores(id) ON DELETE SET NULL');
addColumnIfNotExists('items', 'quantity', 'INTEGER DEFAULT 1');

// Heal any historical orphaned store_ids created before foreign_keys = ON was enforced
db.exec(`
  UPDATE items
  SET store_id = NULL
  WHERE store_id IS NOT NULL
    AND store_id NOT IN (SELECT id FROM stores)
`);

function normalizeItemText(text) {
    return String(text || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

const upsertHistoryStmt = db.prepare(`
  INSERT INTO item_history (normalized_text, text, store_id, use_count, last_used_at)
  VALUES (?, ?, ?, 1, CURRENT_TIMESTAMP)
  ON CONFLICT(normalized_text) DO UPDATE SET
    text = excluded.text,
    store_id = COALESCE(excluded.store_id, item_history.store_id),
    use_count = item_history.use_count + 1,
    last_used_at = CURRENT_TIMESTAMP
`);

const updateHistoryStoreStmt = db.prepare(`
  INSERT INTO item_history (normalized_text, text, store_id, use_count, last_used_at)
  VALUES (?, ?, ?, 1, CURRENT_TIMESTAMP)
  ON CONFLICT(normalized_text) DO UPDATE SET
    text = excluded.text,
    store_id = excluded.store_id,
    last_used_at = CURRENT_TIMESTAMP
`);

function recordItemHistory(text, storeId, { overwriteStore = false } = {}) {
    const cleanText = String(text || '').trim().replace(/\s+/g, ' ');
    const norm = normalizeItemText(cleanText);
    if (!norm || norm === 'identifying...' || norm.startsWith('err:')) return;

    const cleanStoreId = storeId ? Number(storeId) : null;
    if (overwriteStore) {
        updateHistoryStoreStmt.run(norm, cleanText, cleanStoreId);
    } else {
        upsertHistoryStmt.run(norm, cleanText, cleanStoreId);
    }
}

// Backfill item_history on first upgrade if empty
const historyCount = db.prepare('SELECT COUNT(*) AS cnt FROM item_history').get().cnt;
if (historyCount === 0) {
    const existingItems = db.prepare('SELECT text, store_id FROM items ORDER BY created_at ASC').all();
    for (const row of existingItems) {
        recordItemHistory(row.text, row.store_id);
    }
}

module.exports = {
    db,
    dbPath,
    normalizeItemText,
    recordItemHistory
};
