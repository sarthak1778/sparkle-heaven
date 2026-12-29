// driver-pglite.js - test-only Postgres. PGlite is Postgres compiled to WASM, so the same SQL the
// production driver sends to Supabase can be exercised on a laptop with no server and no credentials.
// Enabled with DB_DRIVER=pglite. Not used in production.
import { PGlite } from '@electric-sql/pglite';

let db = null;

function get() {
  if (!db) db = new PGlite(process.env.PGLITE_DIR || undefined);
  return db;
}

function toPg(sql) {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

export async function query(sql, params = []) {
  const res = await get().query(toPg(sql), params);
  return { rows: res.rows || [], rowCount: res.affectedRows ?? null };
}

export async function tx(fn) {
  const conn = get();
  await conn.exec('BEGIN');
  try {
    const result = await fn((sql, params = []) => query(sql, params));
    await conn.exec('COMMIT');
    return result;
  } catch (e) {
    await conn.exec('ROLLBACK');
    throw e;
  }
}

// Same DDL as driver-pg.js, loaded from the production file so the two cannot drift.
const SCHEMA = (await import('node:fs')).readFileSync(new URL('./schema-postgres.sql', import.meta.url), 'utf8');

let ready = null;

export async function init() {
  if (!ready) ready = get().exec(SCHEMA).catch((e) => { ready = null; throw e; });
  return ready;
}

export async function close() {
  if (db) {
    await db.close();
    db = null;
    ready = null;
  }
}

export const kind = 'postgres (pglite)';
