// driver-pg.js - production storage: Postgres (Supabase), reached over a small connection pool.
// The SQL in store.js is written with ? placeholders so it stays portable; this driver rewrites them
// to $1..$n for Postgres.
import pg from 'pg';
import fs from 'node:fs';

const {
  PGHOST,
  PGPORT = '5432',
  PGUSER = 'postgres',
  PGPASSWORD,
  PGDATABASE = 'postgres',
  PGSSLMODE = 'require',
} = process.env;

let pool = null;

function getPool() {
  if (pool) return pool;
  if (!PGHOST) throw new Error('PGHOST is not set');
  pool = new pg.Pool({
    host: PGHOST,
    port: Number(PGPORT),
    user: PGUSER,
    password: PGPASSWORD,
    database: PGDATABASE,
    ssl: PGSSLMODE === 'disable' ? false : { rejectUnauthorized: false },
    max: Number(process.env.PGPOOL_MAX || 2),
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 8_000,
  });
  pool.on('error', (e) => console.error('[pg] idle client error', e.message));
  return pool;
}

/** Rewrite ? placeholders to $1..$n. Our SQL contains no ? inside string literals. */
function toPg(sql) {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

export async function query(sql, params = []) {
  const res = await getPool().query(toPg(sql), params);
  return { rows: res.rows, rowCount: res.rowCount };
}

export async function tx(fn) {
  const client = await getPool().connect();
  const run = async (sql, params = []) => {
    const res = await client.query(toPg(sql), params);
    return { rows: res.rows, rowCount: res.rowCount };
  };
  try {
    await client.query('BEGIN');
    const result = await fn(run);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    try {
      await client.query('ROLLBACK');
    } catch {}
    throw e;
  } finally {
    client.release();
  }
}

// The DDL lives in schema-postgres.sql so the pg driver and the PGlite test driver cannot drift.
const SCHEMA = fs.readFileSync(new URL('./schema-postgres.sql', import.meta.url), 'utf8');

let ready = null;

export async function init() {
  if (!ready) {
    ready = (async () => {
      // CREATE TABLE IF NOT EXISTS is idempotent, but two cold starts can still collide on the catalog.
      // One retry covers that; a real error (bad password, bad host) surfaces on the last try.
      for (let attempt = 1; ; attempt++) {
        const client = await getPool().connect();
        try {
          await client.query(SCHEMA);
          return;
        } catch (e) {
          if (attempt >= 3) throw e;
          await new Promise((r) => setTimeout(r, 250 * attempt));
        } finally {
          client.release();
        }
      }
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

export async function close() {
  if (pool) {
    await pool.end();
    pool = null;
    ready = null;
  }
}

export const kind = 'postgres';
