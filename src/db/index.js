// Pure-JS SQLite using sql.js — no native build tools required.
// Exposes a better-sqlite3-like prepared statement API so the rest of the app
// doesn't need to care that persistence is file-dump-on-write.

const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', '..', 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_FILE = path.join(DATA_DIR, 'kingpong.db');

let dbInstance = null;
let saveTimeout = null;

function scheduleSave() {
  if (saveTimeout) return;
  saveTimeout = setTimeout(() => {
    saveTimeout = null;
    try {
      const data = dbInstance.export();
      fs.writeFileSync(DB_FILE, Buffer.from(data));
    } catch (e) {
      console.error('[db] save failed:', e);
    }
  }, 50);
}

function saveNow() {
  if (saveTimeout) { clearTimeout(saveTimeout); saveTimeout = null; }
  if (!dbInstance) return;
  const data = dbInstance.export();
  fs.writeFileSync(DB_FILE, Buffer.from(data));
}

async function init() {
  const SQL = await initSqlJs();
  if (fs.existsSync(DB_FILE)) {
    const filebuffer = fs.readFileSync(DB_FILE);
    dbInstance = new SQL.Database(filebuffer);
  } else {
    dbInstance = new SQL.Database();
  }
  dbInstance.run('PRAGMA foreign_keys = ON');
}

function exec(sql) {
  dbInstance.exec(sql);
  scheduleSave();
}

function translateError(e) {
  if (e && typeof e.message === 'string' && e.message.includes('UNIQUE constraint failed')) {
    e.code = 'SQLITE_CONSTRAINT_UNIQUE';
  }
  return e;
}

function prepare(sql) {
  return {
    run(...params) {
      const flat = params.length === 1 && Array.isArray(params[0]) ? params[0] : params;
      try {
        const stmt = dbInstance.prepare(sql);
        try { stmt.run(flat); } finally { stmt.free(); }
        let lastInsertRowid = null;
        try {
          const r = dbInstance.exec('SELECT last_insert_rowid() AS id');
          if (r[0] && r[0].values[0]) lastInsertRowid = r[0].values[0][0];
        } catch (_) {}
        scheduleSave();
        return { lastInsertRowid, changes: dbInstance.getRowsModified() };
      } catch (e) { throw translateError(e); }
    },
    get(...params) {
      const flat = params.length === 1 && Array.isArray(params[0]) ? params[0] : params;
      try {
        const stmt = dbInstance.prepare(sql);
        try {
          stmt.bind(flat);
          if (stmt.step()) return stmt.getAsObject();
          return undefined;
        } finally { stmt.free(); }
      } catch (e) { throw translateError(e); }
    },
    all(...params) {
      const flat = params.length === 1 && Array.isArray(params[0]) ? params[0] : params;
      try {
        const stmt = dbInstance.prepare(sql);
        const rows = [];
        try {
          stmt.bind(flat);
          while (stmt.step()) rows.push(stmt.getAsObject());
          return rows;
        } finally { stmt.free(); }
      } catch (e) { throw translateError(e); }
    },
  };
}

function transaction(fn) {
  return (...args) => {
    dbInstance.run('BEGIN');
    try {
      const result = fn(...args);
      dbInstance.run('COMMIT');
      scheduleSave();
      return result;
    } catch (e) {
      try { dbInstance.run('ROLLBACK'); } catch (_) {}
      throw e;
    }
  };
}

function bootstrapSchema() {
  exec(`
    CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL,
      character TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS tournament (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      status TEXT NOT NULL DEFAULT 'registration',
      schedule_generated INTEGER NOT NULL DEFAULT 0,
      knockout_generated INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    INSERT OR IGNORE INTO tournament (id, status) VALUES (1, 'registration');

    CREATE TABLE IF NOT EXISTS matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stage TEXT NOT NULL,
      group_name TEXT,
      round_label TEXT,
      player1_id INTEGER,
      player2_id INTEGER,
      score1 INTEGER,
      score2 INTEGER,
      winner_id INTEGER,
      played_at TEXT,
      seed_a TEXT,
      seed_b TEXT,
      next_match_id INTEGER,
      next_slot INTEGER
    );

    CREATE TABLE IF NOT EXISTS groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS group_players (
      group_id INTEGER NOT NULL,
      player_id INTEGER NOT NULL,
      PRIMARY KEY (group_id, player_id)
    );

    CREATE TABLE IF NOT EXISTS admin_config (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS match_photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id INTEGER NOT NULL,
      uploader_name TEXT NOT NULL,
      caption TEXT,
      image_data TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_photos_match ON match_photos(match_id);

    CREATE TABLE IF NOT EXISTS match_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id INTEGER NOT NULL,
      author_name TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_comments_match ON match_comments(match_id);
  `);

  const adminRow = prepare('SELECT value FROM admin_config WHERE key = ?').get('admin_password');
  if (!adminRow) {
    const defaultPw = process.env.ADMIN_PASSWORD || 'kingpong';
    prepare('INSERT INTO admin_config (key, value) VALUES (?, ?)').run('admin_password', defaultPw);
    console.log(`[db] Admin password initialised (default: "${defaultPw}" — override with ADMIN_PASSWORD env var)`);
  }
  saveNow();
}

module.exports = {
  init,
  bootstrapSchema,
  prepare,
  exec,
  transaction,
  saveNow,
};
