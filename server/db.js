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

// Drop legacy item_history table if created in v2.4/v2.5
db.exec('DROP TABLE IF EXISTS item_history');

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

module.exports = {
    db,
    dbPath,
    normalizeItemText
};
