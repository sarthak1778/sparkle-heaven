// driver.js - picks the storage backend. Postgres in production, SQLite on a laptop.
// Set PGHOST (and friends) to use Postgres; DB_DRIVER=pglite selects the in-process test database.
// The driver module is imported lazily on first use, so a host that only has one of them installed
// (no SQLite on a serverless image, no pg on a laptop) still boots.
const forced = (process.env.DB_DRIVER || '').toLowerCase();
const usePglite = forced === 'pglite';
const usePostgres = !usePglite && Boolean(process.env.PGHOST || process.env.DATABASE_URL);

export const kind = usePglite ? 'postgres (pglite)' : usePostgres ? 'postgres' : 'sqlite';

let driverPromise = null;

function driver() {
  if (!driverPromise) {
    driverPromise = usePglite
      ? import('./driver-pglite.js')
      : usePostgres
        ? import('./driver-pg.js')
        : import('./driver-sqlite.js');
  }
  return driverPromise;
}

export async function query(sql, params = []) {
  return (await driver()).query(sql, params);
}

export async function tx(fn) {
  return (await driver()).tx(fn);
}

export async function init() {
  return (await driver()).init();
}

export async function close() {
  if (driverPromise) return (await driverPromise).close();
}
