// driver-sqlite.js - local development storage. Node 22's built-in SQLite, one file on disk.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const DB_PATH = process.env.DB_PATH || path.join(process.cwd(), 'data', 'makerdesk.db');

let db = null;

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL DEFAULT '',
  brand_name    TEXT NOT NULL DEFAULT '',
  brand_site    TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id                TEXT PRIMARY KEY,
  owner_id          TEXT NOT NULL,
  piece_name        TEXT NOT NULL DEFAULT '',
  piece_type        TEXT NOT NULL DEFAULT '',
  customer_name     TEXT NOT NULL DEFAULT '',
  customer_contact  TEXT NOT NULL DEFAULT '',
  materials         TEXT NOT NULL DEFAULT '',
  size              TEXT NOT NULL DEFAULT '',
  quantity          INTEGER NOT NULL DEFAULT 1,
  currency          TEXT NOT NULL DEFAULT 'INR',
  price_minor       INTEGER NOT NULL DEFAULT 0,
  deposit_minor     INTEGER NOT NULL DEFAULT 0,
  delivery_date     TEXT NOT NULL DEFAULT '',
  maker_notes       TEXT NOT NULL DEFAULT '',
  status            TEXT NOT NULL DEFAULT 'draft',
  version           INTEGER NOT NULL DEFAULT 1,
  secret            TEXT NOT NULL UNIQUE,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  published_at      TEXT,
  approved_by_name  TEXT,
  approved_at       TEXT,
  approved_version  INTEGER,
  approved_snapshot TEXT,
  approved_ip_hash  TEXT
);

CREATE TABLE IF NOT EXISTS sections (
  id         TEXT PRIMARY KEY,
  order_id   TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL,
  heading    TEXT NOT NULL,
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS views (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  ts         TEXT NOT NULL,
  ip_hash    TEXT,
  user_agent TEXT
);

CREATE TABLE IF NOT EXISTS events (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT,
  ts       TEXT NOT NULL,
  actor    TEXT NOT NULL,
  action   TEXT NOT NULL,
  detail   TEXT
);

CREATE INDEX IF NOT EXISTS idx_sections_order ON sections(order_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_views_order ON views(order_id, ts);
CREATE INDEX IF NOT EXISTS idx_orders_owner ON orders(owner_id, created_at);
CREATE INDEX IF NOT EXISTS idx_events_order ON events(order_id, ts);
`;

function handle() {
  if (db) return db;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  db = new DatabaseSync(DB_PATH);
  db.exec(SCHEMA);
  return db;
}

const isRead = (sql) => /^\s*(select|with)\b/i.test(sql);

export async function query(sql, params = []) {
  const h = handle();
  const stmt = h.prepare(sql);
  if (isRead(sql)) return { rows: stmt.all(...params), rowCount: null };
  const info = stmt.run(...params);
  return { rows: [], rowCount: info.changes };
}

export async function tx(fn) {
  const h = handle();
  h.exec('BEGIN');
  try {
    const result = await fn((sql, params = []) => query(sql, params));
    h.exec('COMMIT');
    return result;
  } catch (e) {
    h.exec('ROLLBACK');
    throw e;
  }
}

export async function init() {
  handle();
}

export async function close() {
  if (db) {
    try {
      db.close();
    } catch {}
    db = null;
  }
}

export const kind = 'sqlite';
