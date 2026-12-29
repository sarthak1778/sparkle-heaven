// store.js - all data access for MakerDesk. No ORM: plain SQL through the driver
// (Postgres in production, SQLite on a laptop). Every function is async.
import crypto from 'node:crypto';
import { query, tx, init as driverInit, close as driverClose, kind as driverKind } from './driver.js';

/* ------------------------------------------------------------------ ids */

export function nowIso() {
  return new Date().toISOString();
}

export function newId(prefix) {
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

export function newSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Buffer.from(bytes).toString('base64url');
}

export const storageKind = driverKind;
export const init = driverInit;

/* ------------------------------------------------------------------ money */

export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD'];

const LOCALES = { INR: 'en-IN', USD: 'en-US', EUR: 'de-DE', GBP: 'en-GB', AED: 'en-AE', SGD: 'en-SG', AUD: 'en-AU', CAD: 'en-CA' };

export function formatMoney(currency, minor) {
  const cur = CURRENCIES.includes(currency) ? currency : 'INR';
  const value = (Number(minor) || 0) / 100;
  const digits = Number.isInteger(value) ? 0 : 2;
  try {
    return new Intl.NumberFormat(LOCALES[cur] || 'en-US', {
      style: 'currency',
      currency: cur,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(value);
  } catch {
    return `${cur} ${value.toFixed(digits)}`;
  }
}

/** Parse "2,450" / "2450" / 2450.5 into minor units (paise/cents). */
export function parseMoneyToMinor(input) {
  if (input === null || input === undefined || input === '') return null;
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 0) return null;
    return Math.round(input * 100);
  }
  const cleaned = String(input).replace(/[,\s\u20b9$\u20ac\u00a3]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(parseFloat(cleaned) * 100);
}

/** "2027-01-12" or "12 Jan 2027" -> "2027-01-12" (or null if unparseable). */
export function parseDate(input) {
  if (!input) return null;
  const s = String(input).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(`${s}T00:00:00Z`);
    return Number.isNaN(d.getTime()) ? null : s;
  }
  const m = s.match(/^(\d{1,2})[\s-]([A-Za-z]{3,9})[\s-](\d{4})$/);
  if (m) {
    const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    const mi = months.indexOf(m[2].slice(0, 3).toLowerCase());
    if (mi >= 0) {
      const iso = `${m[3]}-${String(mi + 1).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
      return Number.isNaN(new Date(`${iso}T00:00:00Z`).getTime()) ? null : iso;
    }
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

/* ------------------------------------------------------------------- auth */

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  try {
    const [scheme, salt, hash] = String(stored).split('$');
    if (scheme !== 'scrypt' || !salt || !hash) return false;
    const candidate = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hash, 'hex');
    return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
  } catch {
    return false;
  }
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

export async function createUser({ email, password, name, brandName = '', brandSite = '' }) {
  const user = { id: newId('usr'), email: String(email).trim().toLowerCase(), name: name || '', created_at: nowIso() };
  await query(
    'INSERT INTO users (id, email, name, brand_name, brand_site, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [user.id, user.email, user.name, brandName, brandSite, hashPassword(password), user.created_at]
  );
  return user;
}

export async function findUserByEmail(email) {
  const { rows } = await query('SELECT * FROM users WHERE email = ?', [String(email || '').trim().toLowerCase()]);
  return rows[0] || null;
}

export async function countUsers() {
  const { rows } = await query('SELECT CAST(COUNT(*) AS INTEGER) AS n FROM users');
  return rows[0]?.n || 0;
}

export async function getUser(id) {
  const { rows } = await query('SELECT * FROM users WHERE id = ?', [id]);
  return rows[0] || null;
}

export async function firstUser() {
  const { rows } = await query('SELECT * FROM users ORDER BY created_at ASC LIMIT 1');
  return rows[0] || null;
}

export async function updateBrand(userId, { brand_name, brand_site, name }) {
  const u = await getUser(userId);
  if (!u) return null;
  await query('UPDATE users SET brand_name = ?, brand_site = ?, name = ? WHERE id = ?', [
    brand_name ?? u.brand_name,
    brand_site ?? u.brand_site,
    name ?? u.name,
    userId,
  ]);
  return getUser(userId);
}

export async function authenticate(email, password) {
  const user = await findUserByEmail(email);
  if (!user) return null;
  return verifyPassword(password, user.password_hash) ? user : null;
}

const SESSION_DAYS = 30;

export async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const created = new Date();
  const expires = new Date(created.getTime() + SESSION_DAYS * 86400000);
  await query('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)', [
    sha256(token),
    userId,
    created.toISOString(),
    expires.toISOString(),
  ]);
  return token;
}

export async function getSessionUser(token) {
  if (!token) return null;
  const { rows } = await query('SELECT * FROM sessions WHERE token_hash = ?', [sha256(token)]);
  const row = rows[0];
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await query('DELETE FROM sessions WHERE token_hash = ?', [row.token_hash]);
    return null;
  }
  return getUser(row.user_id);
}

export async function deleteSession(token) {
  if (!token) return;
  await query('DELETE FROM sessions WHERE token_hash = ?', [sha256(token)]);
}

/* ------------------------------------------------------------------ orders */

async function sectionsFor(orderId) {
  const { rows } = await query(
    'SELECT id, sort_order AS "position", heading, body, created_at, updated_at FROM sections WHERE order_id = ? ORDER BY sort_order ASC, created_at ASC',
    [orderId]
  );
  return rows;
}

export async function viewStats(orderId) {
  const { rows } = await query(
    'SELECT CAST(COUNT(*) AS INTEGER) AS n, MIN(ts) AS first_ts, MAX(ts) AS last_ts, CAST(COUNT(DISTINCT ip_hash) AS INTEGER) AS uniques FROM views WHERE order_id = ?',
    [orderId]
  );
  const row = rows[0] || {};
  return { count: row.n || 0, unique_visitors: row.uniques || 0, first_view_at: row.first_ts || null, last_view_at: row.last_ts || null };
}

export async function recentViews(orderId, limit = 20) {
  const { rows } = await query('SELECT ts, ip_hash, user_agent FROM views WHERE order_id = ? ORDER BY ts DESC LIMIT ?', [orderId, limit]);
  return rows;
}

export async function serializeOrder(o, { withSections = true } = {}) {
  if (!o) return null;
  const price = Number(o.price_minor) || 0;
  const deposit = Number(o.deposit_minor) || 0;
  const out = {
    id: o.id,
    piece_name: o.piece_name,
    piece_type: o.piece_type,
    customer_name: o.customer_name,
    customer_contact: o.customer_contact,
    materials: o.materials,
    size: o.size,
    quantity: Number(o.quantity),
    currency: o.currency,
    price: price / 100,
    price_display: formatMoney(o.currency, price),
    deposit: deposit / 100,
    deposit_display: deposit ? formatMoney(o.currency, deposit) : null,
    balance_display: deposit && deposit < price ? formatMoney(o.currency, price - deposit) : null,
    delivery_date: o.delivery_date || null,
    maker_notes: o.maker_notes,
    status: o.status,
    version: Number(o.version),
    created_at: o.created_at,
    updated_at: o.updated_at,
    published_at: o.published_at || null,
    approved_by_name: o.approved_by_name || null,
    approved_at: o.approved_at || null,
    approved_version: o.approved_version === null || o.approved_version === undefined ? null : Number(o.approved_version),
    approved_current: Boolean(o.approved_at) && Number(o.approved_version) === Number(o.version),
    views: await viewStats(o.id),
  };
  if (withSections) out.sections = await sectionsFor(o.id);
  return out;
}

const FIELD_COLUMNS = {
  piece_name: 'piece_name',
  piece_type: 'piece_type',
  customer_name: 'customer_name',
  customer_contact: 'customer_contact',
  materials: 'materials',
  size: 'size',
  maker_notes: 'maker_notes',
  delivery_date: 'delivery_date',
  currency: 'currency',
  quantity: 'quantity',
  price_minor: 'price_minor',
  deposit_minor: 'deposit_minor',
  status: 'status',
};

/** Fields whose change makes an earlier approval stale. */
const CONTENT_FIELDS = ['piece_name', 'piece_type', 'materials', 'size', 'quantity', 'price_minor', 'deposit_minor', 'delivery_date', 'currency'];

export async function createOrder({
  ownerId,
  pieceName = '',
  pieceType = '',
  customerName = '',
  customerContact = '',
  materials = '',
  size = '',
  quantity = 1,
  currency = 'INR',
  priceMinor = 0,
  depositMinor = 0,
  deliveryDate = '',
  makerNotes = '',
  sections = [],
}) {
  const id = newId('ord');
  const secret = newSecret();
  const ts = nowIso();
  const cur = CURRENCIES.includes(String(currency).toUpperCase()) ? String(currency).toUpperCase() : 'INR';

  await tx(async (q) => {
    await q(
      `INSERT INTO orders (id, owner_id, piece_name, piece_type, customer_name, customer_contact, materials, size, quantity,
         currency, price_minor, deposit_minor, delivery_date, maker_notes, status, version, secret, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', 1, ?, ?, ?)`,
      [
        id, ownerId, String(pieceName || '').trim(), String(pieceType || '').trim(), String(customerName || '').trim(),
        String(customerContact || '').trim(), String(materials || '').trim(), String(size || '').trim(),
        Math.max(1, Math.round(Number(quantity) || 1)), cur, Math.max(0, Math.round(priceMinor)), Math.max(0, Math.round(depositMinor)),
        String(deliveryDate || ''), String(makerNotes || ''), secret, ts, ts,
      ]
    );
    for (const [i, s] of sections.entries()) {
      await q('INSERT INTO sections (id, order_id, sort_order, heading, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
        newId('sec'), id, i, String(s.heading || '').trim(), String(s.body || '').trim(), ts, ts,
      ]);
    }
  });

  await logEvent(id, 'claude', 'order.created', `${pieceName || pieceType || 'custom order'} for ${customerName || 'a customer'} with ${sections.length} section(s)`);
  return getOrder(id);
}

export async function getOrder(id) {
  const { rows } = await query('SELECT * FROM orders WHERE id = ?', [id]);
  return rows[0] || null;
}

export async function getOrderBySecret(secret) {
  if (!secret) return null;
  const { rows } = await query('SELECT * FROM orders WHERE secret = ?', [secret]);
  return rows[0] || null;
}

export async function listOrders(ownerId, { status, limit = 50 } = {}) {
  const { rows } = status
    ? await query('SELECT * FROM orders WHERE owner_id = ? AND status = ? ORDER BY updated_at DESC LIMIT ?', [ownerId, status, limit])
    : await query('SELECT * FROM orders WHERE owner_id = ? ORDER BY updated_at DESC LIMIT ?', [ownerId, limit]);
  return Promise.all(rows.map((o) => serializeOrder(o, { withSections: false })));
}

/**
 * Update an order. A content change on a live order bumps the version, so an approval always names
 * the revision the customer actually saw.
 */
export async function updateOrder(id, patch, actor = 'claude') {
  const o = await getOrder(id);
  if (!o) return null;
  const sets = [];
  const args = [];
  let contentChanged = false;

  for (const [key, col] of Object.entries(FIELD_COLUMNS)) {
    if (patch[key] === undefined || patch[key] === null) continue;
    let value = patch[key];
    if (key === 'currency') {
      const c = String(value).toUpperCase();
      if (!CURRENCIES.includes(c)) continue;
      value = c;
    } else if (key === 'quantity') {
      value = Math.max(1, Math.round(Number(value) || 1));
    } else if (key === 'price_minor' || key === 'deposit_minor') {
      value = Math.max(0, Math.round(Number(value) || 0));
    } else if (key === 'status') {
      if (!['draft', 'published'].includes(value)) continue;
    } else {
      value = String(value).trim();
    }
    if (CONTENT_FIELDS.includes(key) && value !== o[col]) contentChanged = true;
    sets.push(`${col} = ?`);
    args.push(value);
  }
  if (!sets.length) return o;

  sets.push('updated_at = ?');
  args.push(nowIso(), id);
  await query(`UPDATE orders SET ${sets.join(', ')} WHERE id = ?`, args);

  if (contentChanged) await bumpVersionIfLive(id, actor);
  return getOrder(id);
}

export async function bumpVersionIfLive(orderId, actor = 'owner') {
  const o = await getOrder(orderId);
  if (!o) return;
  if (o.status === 'published') {
    await query('UPDATE orders SET version = version + 1 WHERE id = ?', [orderId]);
    await logEvent(orderId, actor, 'order.revision', `now version ${Number(o.version) + 1}`);
  }
}

export async function publishOrder(id, actor = 'claude') {
  const o = await getOrder(id);
  if (!o) return null;
  const ts = nowIso();
  if (o.status !== 'published') {
    const nextVersion = o.published_at ? Number(o.version) + 1 : Number(o.version);
    await query("UPDATE orders SET status = 'published', published_at = COALESCE(published_at, ?), version = ?, updated_at = ? WHERE id = ?", [
      ts, nextVersion, ts, id,
    ]);
    await logEvent(id, actor, 'order.published', `version ${nextVersion} is live`);
  }
  return getOrder(id);
}

export async function unpublishOrder(id, actor = 'claude') {
  const o = await getOrder(id);
  if (!o) return null;
  if (o.status !== 'draft') {
    await query("UPDATE orders SET status = 'draft', updated_at = ? WHERE id = ?", [nowIso(), id]);
    await logEvent(id, actor, 'order.unpublished', 'approval link closed');
  }
  return getOrder(id);
}

/* --------------------------------------------------------------- sections */

export async function addSection(orderId, { heading, body, position }, actor = 'claude') {
  const o = await getOrder(orderId);
  if (!o) return null;
  const existing = await sectionsFor(orderId);
  let pos = Number.isInteger(position) ? position : existing.length;
  pos = Math.max(0, Math.min(pos, existing.length));
  const ts = nowIso();
  const id = newId('sec');

  await tx(async (q) => {
    await q('UPDATE sections SET sort_order = sort_order + 1 WHERE order_id = ? AND sort_order >= ?', [orderId, pos]);
    await q('INSERT INTO sections (id, order_id, sort_order, heading, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
      id, orderId, pos, String(heading || '').trim(), String(body || '').trim(), ts, ts,
    ]);
    await q('UPDATE orders SET updated_at = ? WHERE id = ?', [ts, orderId]);
  });

  await logEvent(orderId, actor, 'section.added', `"${heading}"`);
  await bumpVersionIfLive(orderId, actor);
  return getSection(id);
}

export async function getSection(sectionId) {
  const { rows } = await query('SELECT id, order_id, sort_order AS "position", heading, body, created_at, updated_at FROM sections WHERE id = ?', [sectionId]);
  return rows[0] || null;
}

export async function findSectionByHeading(orderId, heading) {
  const { rows } = await query(
    'SELECT id, order_id, sort_order AS "position", heading, body, created_at, updated_at FROM sections WHERE order_id = ? AND lower(heading) = lower(?) ORDER BY sort_order LIMIT 1',
    [orderId, String(heading || '').trim()]
  );
  return rows[0] || null;
}

export async function updateSection(sectionId, { heading, body, position }, actor = 'claude') {
  const s = await getSection(sectionId);
  if (!s) return null;
  const sets = [];
  const args = [];
  if (heading !== undefined && heading !== null) {
    sets.push('heading = ?');
    args.push(String(heading).trim());
  }
  if (body !== undefined && body !== null) {
    sets.push('body = ?');
    args.push(String(body));
  }
  if (sets.length) {
    sets.push('updated_at = ?');
    args.push(nowIso(), sectionId);
    await query(`UPDATE sections SET ${sets.join(', ')} WHERE id = ?`, args);
  }
  await query('UPDATE orders SET updated_at = ? WHERE id = ?', [nowIso(), s.order_id]);
  if (Number.isInteger(position)) await moveSectionTo(sectionId, position);
  if (sets.length) await bumpVersionIfLive(s.order_id, actor);
  return getSection(sectionId);
}

export async function moveSectionTo(sectionId, target) {
  const s = await getSection(sectionId);
  if (!s) return;
  const list = await sectionsFor(s.order_id);
  const from = list.findIndex((x) => x.id === sectionId);
  const to = Math.max(0, Math.min(target, list.length - 1));
  if (from < 0 || from === to) return;
  const reordered = list.slice();
  const [item] = reordered.splice(from, 1);
  reordered.splice(to, 0, item);
  await tx(async (q) => {
    for (const [i, row] of reordered.entries()) await q('UPDATE sections SET sort_order = ? WHERE id = ?', [i, row.id]);
  });
}

export async function deleteSection(sectionId, actor = 'owner') {
  const s = await getSection(sectionId);
  if (!s) return null;
  await query('DELETE FROM sections WHERE id = ?', [sectionId]);
  const rest = await sectionsFor(s.order_id);
  await tx(async (q) => {
    for (const [i, row] of rest.entries()) await q('UPDATE sections SET sort_order = ? WHERE id = ?', [i, row.id]);
  });
  await query('UPDATE orders SET updated_at = ? WHERE id = ?', [nowIso(), s.order_id]);
  await logEvent(s.order_id, actor, 'section.deleted', `"${s.heading}"`);
  await bumpVersionIfLive(s.order_id, actor);
  return s;
}

/* ------------------------------------------------------- views / approval */

export async function recordView(orderId, { ipHash, userAgent } = {}) {
  await query('INSERT INTO views (order_id, ts, ip_hash, user_agent) VALUES (?, ?, ?, ?)', [
    orderId, nowIso(), ipHash || null, String(userAgent || '').slice(0, 300),
  ]);
  await logEvent(orderId, 'customer', 'order.viewed', userAgent ? String(userAgent).slice(0, 80) : null);
}

/**
 * The customer approves a specific version. We freeze what they approved (a JSON snapshot of the
 * piece, the money, the date and the spec) so the maker can always show what was agreed, even after
 * the order is edited again.
 */
export async function approveOrder(orderId, { name, ipHash } = {}) {
  const o = await getOrder(orderId);
  if (!o) return { ok: false, reason: 'not_found' };
  if (o.status !== 'published') return { ok: false, reason: 'not_published' };
  if (o.approved_at) return { ok: false, reason: 'already_approved', order: o };
  const clean = String(name || '').trim();
  if (!clean) return { ok: false, reason: 'name_required' };

  const ts = nowIso();
  const sections = await sectionsFor(orderId);
  const snapshot = {
    version: Number(o.version),
    piece_name: o.piece_name,
    piece_type: o.piece_type,
    materials: o.materials,
    size: o.size,
    quantity: Number(o.quantity),
    currency: o.currency,
    price_minor: Number(o.price_minor),
    deposit_minor: Number(o.deposit_minor),
    delivery_date: o.delivery_date,
    sections: sections.map((s) => ({ heading: s.heading, body: s.body })),
    approved_by_name: clean,
    approved_at: ts,
  };

  await query(
    'UPDATE orders SET approved_by_name = ?, approved_at = ?, approved_version = ?, approved_snapshot = ?, approved_ip_hash = ?, updated_at = ? WHERE id = ?',
    [clean, ts, Number(o.version), JSON.stringify(snapshot), ipHash || null, ts, orderId]
  );
  await logEvent(orderId, 'customer', 'order.approved', `${clean} approved version ${o.version}`);
  return { ok: true, order: await getOrder(orderId) };
}

export function approvedSnapshot(order) {
  if (!order?.approved_snapshot) return null;
  try {
    return JSON.parse(order.approved_snapshot);
  } catch {
    return null;
  }
}

/* ----------------------------------------------------------------- events */

export async function logEvent(orderId, actor, action, detail) {
  await query('INSERT INTO events (order_id, ts, actor, action, detail) VALUES (?, ?, ?, ?, ?)', [
    orderId || null, nowIso(), actor, action, detail ? String(detail) : null,
  ]);
}

export async function listEvents(orderId, limit = 30) {
  const { rows } = await query('SELECT ts, actor, action, detail FROM events WHERE order_id = ? ORDER BY id DESC LIMIT ?', [orderId, limit]);
  return rows;
}

export async function close() {
  await driverClose();
}
