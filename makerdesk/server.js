// server.js - MakerDesk. Plain Node http, zero dependencies.
// Claude writes custom orders over MCP (/mcp); this server stores them, serves the customer's
// approval page and keeps the record of who approved which version.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

import * as store from './src/store.js';
import * as views from './src/views.js';
import { handleMessage, sessionId, SERVER_INFO } from './src/mcp.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// The stylesheet, read once. On a serverless host the working directory is not the project root,
// so try the places it can be.
const CSS = (() => {
  const candidates = [
    path.join(__dirname, 'public', 'style.css'),
    path.join(process.cwd(), 'public', 'style.css'),
    path.join(__dirname, '..', 'public', 'style.css'),
  ];
  for (const candidate of candidates) {
    try {
      return fs.readFileSync(candidate);
    } catch {}
  }
  console.warn('[boot] style.css not found; serving without it');
  return Buffer.from('body{font-family:sans-serif;margin:2rem}');
})();
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');

try {
  fs.mkdirSync(DATA_DIR, { recursive: true });
} catch (e) {
  console.warn('[boot] data dir is not writable (fine on a serverless host):', e.message);
}

/* ------------------------------------------------------------------ setup */

const TEST_EMAIL = (process.env.TEST_EMAIL || 'demo@makerdesk.app').toLowerCase();
const TEST_PASSWORD = process.env.TEST_PASSWORD || 'makerdemo2026';
const OWNER_NAME = process.env.OWNER_NAME || 'Sarthak Choudhary';
const BRAND_NAME = process.env.BRAND_NAME || 'Sparkle Heaven';
const BRAND_SITE = process.env.BRAND_SITE || 'sparkle-heaven-site.vercel.app';

let seeded = false;
let readyPromise = null;

/** Create the schema (once) and the first account (only when the store is empty). */
function ready() {
  if (!readyPromise) {
    readyPromise = (async () => {
      await store.init();
      if ((await store.countUsers()) === 0) {
        try {
          await store.createUser({ email: TEST_EMAIL, password: TEST_PASSWORD, name: OWNER_NAME, brandName: BRAND_NAME, brandSite: BRAND_SITE });
          seeded = true;
        } catch (e) {
          // Two cold starts can race here; the unique email makes the loser fail, which is fine.
          if (!/unique|duplicate/i.test(e.message)) throw e;
        }
      }
    })().catch((e) => {
      readyPromise = null;
      throw e;
    });
  }
  return readyPromise;
}

// The bearer API key Claude's connector sends. From env in production; otherwise generated once and
// kept on disk so a restart does not break a connector that is already configured.
function resolveMcpToken() {
  if (process.env.MCP_TOKEN) return process.env.MCP_TOKEN;
  const file = path.join(DATA_DIR, 'mcp_token');
  try {
    if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
    const token = 'md_' + crypto.randomBytes(24).toString('base64url');
    fs.writeFileSync(file, token, { mode: 0o600 });
    return token;
  } catch {
    console.warn('[boot] no writable disk for the API key. Set MCP_TOKEN in the environment; using an ephemeral key for now.');
    return 'md_' + crypto.randomBytes(24).toString('base64url');
  }
}
const MCP_TOKEN = resolveMcpToken();

// The account Claude acts as. One shop per deployment in this build.
async function mcpOwner() {
  if (process.env.MCP_OWNER_EMAIL) {
    const u = await store.findUserByEmail(process.env.MCP_OWNER_EMAIL);
    if (u) return u;
  }
  return await store.firstUser();
}

/* ---------------------------------------------------------------- helpers */

function baseUrl(req) {
  if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL.replace(/\/+$/, '');
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() || (req.socket.encrypted ? 'https' : 'http');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`).split(',')[0].trim();
  return `${proto}://${host}`;
}

function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket.remoteAddress || '';
}

function ipHash(req) {
  return crypto.createHash('sha256').update('md|' + clientIp(req)).digest('hex').slice(0, 32);
}

function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie;
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function readBody(req, limit = 1_000_000) {
  // Serverless hosts (Vercel) parse the body before the handler runs.
  if (req.body !== undefined && req.body !== null) {
    if (Buffer.isBuffer(req.body)) return Promise.resolve(req.body.toString('utf8'));
    if (typeof req.body === 'string') return Promise.resolve(req.body);
    return Promise.resolve(JSON.stringify(req.body));
  }
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('Body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function formBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  const params = new URLSearchParams(await readBody(req));
  const out = {};
  for (const [k, v] of params) out[k] = v;
  return out;
}

function send(res, status, body, headers = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body ?? ''), 'utf8');
  res.writeHead(status, { 'Content-Length': buf.length, ...headers });
  res.end(buf);
}

function sendHtml(res, status, html, headers = {}) {
  send(res, status, html, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
}

function redirect(res, location, headers = {}) {
  res.writeHead(303, { Location: location, 'Content-Length': 0, ...headers });
  res.end();
}

function flashFrom(url) {
  const ok = url.searchParams.get('ok');
  const err = url.searchParams.get('err');
  return ok || err ? { ok, err } : null;
}

function cookieHeader(name, value, { maxAge, secure }) {
  const bits = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (maxAge !== undefined) bits.push(`Max-Age=${maxAge}`);
  if (secure) bits.push('Secure');
  return bits.join('; ');
}

async function currentUser(req) {
  return await store.getSessionUser(parseCookies(req)['md_session']);
}

/** Same-origin check for cookie-authenticated POSTs. */
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === String(req.headers.host || '').split(',')[0].trim();
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------- login limits */

const attempts = new Map();
function tooManyAttempts(req) {
  const rec = attempts.get(clientIp(req));
  return Boolean(rec && Date.now() <= rec.resetAt && rec.count >= 10);
}
function noteAttempt(req, success) {
  const key = clientIp(req);
  const now = Date.now();
  const rec = attempts.get(key) || { count: 0, resetAt: now + 5 * 60_000 };
  if (now > rec.resetAt) {
    rec.count = 0;
    rec.resetAt = now + 5 * 60_000;
  }
  rec.count = success ? 0 : rec.count + 1;
  attempts.set(key, rec);
}

/* ------------------------------------------------------------------- MCP */

function tokenOk(header, url) {
  const provided = (header && String(header).replace(/^Bearer\s+/i, '').trim()) || url.searchParams.get('token') || '';
  if (!provided || provided.length !== MCP_TOKEN.length) return false;
  return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(MCP_TOKEN));
}

async function handleMcp(req, res, url) {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, Mcp-Session-Id, MCP-Protocol-Version',
    'Access-Control-Expose-Headers': 'Mcp-Session-Id',
    'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS',
  };

  if (req.method === 'OPTIONS') return send(res, 204, '', cors);

  if (!tokenOk(req.headers.authorization, url)) {
    return send(res, 401, JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Unauthorized: send Authorization: Bearer <API key>' } }), {
      'Content-Type': 'application/json',
      'WWW-Authenticate': 'Bearer realm="makerdesk"',
      ...cors,
    });
  }

  const owner = await mcpOwner();
  if (!owner) return send(res, 500, JSON.stringify({ error: 'no owner account' }), { 'Content-Type': 'application/json', ...cors });

  if (req.method === 'GET') return send(res, 405, '', { Allow: 'POST, DELETE, OPTIONS', ...cors });
  if (req.method === 'DELETE') return send(res, 200, JSON.stringify({ ok: true }), { 'Content-Type': 'application/json', ...cors });
  if (req.method !== 'POST') return send(res, 405, '', { Allow: 'POST, DELETE, OPTIONS', ...cors });

  let payload;
  try {
    payload = JSON.parse((await readBody(req, 2_000_000)) || 'null');
  } catch {
    return send(res, 200, JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }), { 'Content-Type': 'application/json', ...cors });
  }

  const ctx = { user: owner, baseUrl: baseUrl(req) };
  const incomingSession = req.headers['mcp-session-id'];
  const headers = { ...cors };
  const isInitialize = (m) => m && m.method === 'initialize';

  if (!incomingSession && (Array.isArray(payload) ? payload.some(isInitialize) : isInitialize(payload))) {
    headers['Mcp-Session-Id'] = sessionId();
  } else if (incomingSession) {
    headers['Mcp-Session-Id'] = String(incomingSession);
  }

  const accept = String(req.headers.accept || '');
  const wantsSse = accept.includes('text/event-stream') && !accept.includes('application/json');

  const respond = (status, obj) => {
    if (obj === null || obj === undefined) return send(res, 202, '', headers);
    const body = JSON.stringify(obj);
    if (wantsSse) {
      return send(res, status, `event: message\ndata: ${body}\n\n`, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', ...headers });
    }
    return send(res, status, body, { 'Content-Type': 'application/json', ...headers });
  };

  if (Array.isArray(payload)) {
    const responses = (await Promise.all(payload.map((m) => handleMessage(m, ctx)))).filter((r) => r !== null);
    if (!responses.length) return respond(202, null);
    return respond(200, responses);
  }

  const response = await handleMessage(payload, ctx);
  return respond(response === null ? 202 : 200, response);
}

/* ------------------------------------------------------------------ pages */

export async function handleRequest(req, res) {
  await ready();

  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const method = req.method;

  try {
    if (pathname === '/healthz') return send(res, 200, 'ok', { 'Content-Type': 'text/plain' });

    if (pathname === '/style.css') {
      return send(res, 200, CSS, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
    }

    if (pathname === '/mcp') return await handleMcp(req, res, url);

    if (pathname === '/' && method === 'GET') {
      if (await currentUser(req)) return redirect(res, '/app');
      return sendHtml(res, 200, views.landingPage({ mcpUrl: `${baseUrl(req)}/mcp` }));
    }

    if (pathname === '/login') {
      if (method === 'GET') {
        if (await currentUser(req)) return redirect(res, '/app');
        return sendHtml(res, 200, views.loginPage({ error: url.searchParams.get('err') || '', email: url.searchParams.get('email') || '' }));
      }
      if (method === 'POST') {
        if (!sameOrigin(req)) return sendHtml(res, 403, views.errorPage({ status: 403, message: 'Cross-origin request rejected.' }));
        if (tooManyAttempts(req)) return sendHtml(res, 429, views.loginPage({ error: 'Too many attempts. Try again in a few minutes.' }));
        const body = await formBody(req);
        const user = await store.authenticate(body.email, body.password);
        if (!user) {
          noteAttempt(req, false);
          return sendHtml(res, 401, views.loginPage({ error: 'Wrong email or password.', email: body.email || '' }));
        }
        noteAttempt(req, true);
        const token = await store.createSession(user.id);
        return redirect(res, '/app', {
          'Set-Cookie': cookieHeader('md_session', token, { maxAge: 30 * 86400, secure: baseUrl(req).startsWith('https') }),
        });
      }
    }

    if (pathname === '/logout' && method === 'POST') {
      await store.deleteSession(parseCookies(req)['md_session']);
      return redirect(res, '/login', { 'Set-Cookie': cookieHeader('md_session', '', { maxAge: 0, secure: baseUrl(req).startsWith('https') }) });
    }

    /* ---- owner area ---- */
    if (pathname === '/app' || pathname.startsWith('/app/')) {
      const user = await currentUser(req);
      if (!user) return redirect(res, '/login');

      if (pathname === '/app' && method === 'GET') {
        return sendHtml(res, 200, views.dashboardPage({ user, orders: await store.listOrders(user.id), flash: flashFrom(url), mcpUrl: `${baseUrl(req)}/mcp` }));
      }

      if (pathname === '/app/brand' && method === 'POST') {
        if (!sameOrigin(req)) return sendHtml(res, 403, views.errorPage({ status: 403, message: 'Cross-origin request rejected.' }));
        const body = await formBody(req);
        await store.updateBrand(user.id, { brand_name: String(body.brand_name || '').trim(), brand_site: String(body.brand_site || '').trim(), name: String(body.name || '').trim() });
        return redirect(res, `/app?ok=${encodeURIComponent('Shop details saved.')}`);
      }

      if (pathname === '/app/new') {
        if (method === 'GET') return sendHtml(res, 200, views.newOrderPage({ user }));
        if (method === 'POST') {
          if (!sameOrigin(req)) return sendHtml(res, 403, views.errorPage({ status: 403, message: 'Cross-origin request rejected.' }));
          const body = await formBody(req);
          const pieceName = String(body.piece_name || '').trim();
          if (!pieceName) return sendHtml(res, 400, views.newOrderPage({ user, error: 'A piece name is required.' }));
          const o = await store.createOrder({
            ownerId: user.id,
            pieceName,
            pieceType: body.piece_type,
            customerName: body.customer_name,
            currency: body.currency,
            priceMinor: await store.parseMoneyToMinor(body.price) ?? 0,
            deliveryDate: await store.parseDate(body.delivery_date) ?? '',
          });
          return redirect(res, `/app/o/${o.id}?ok=${encodeURIComponent('Draft created. Add the spec, then publish.')}`);
        }
      }

      const m = pathname.match(/^\/app\/o\/([^/]+)(\/.*)?$/);
      if (m) {
        const order = await store.getOrder(decodeURIComponent(m[1]));
        if (!order || order.owner_id !== user.id) return sendHtml(res, 404, views.errorPage({ status: 404, message: 'No such order in your shop.' }));
        const rest = m[2] || '';

        if (rest === '' && method === 'GET') {
          const full = await store.serializeOrder(order);
          return sendHtml(
            res,
            200,
            views.editorPage({
              user,
              order: full,
              approvalUrl: `${baseUrl(req)}/o/${order.secret}`,
              previewUrl: `/app/o/${order.id}/preview`,
              flash: flashFrom(url),
              events: await store.listEvents(order.id, 20),
              views: await store.recentViews(order.id, 8),
              snapshot: await store.approvedSnapshot(order),
            })
          );
        }

        if (rest === '/preview' && method === 'GET') {
          const full = await store.serializeOrder(order);
          return sendHtml(res, 200, views.customerPage({ order: full, brand: user.brand_name || 'MakerDesk', brandSite: user.brand_site, secret: order.secret, previewMode: true }));
        }

        if (method === 'POST' && !sameOrigin(req)) {
          return sendHtml(res, 403, views.errorPage({ status: 403, message: 'Cross-origin request rejected.' }));
        }

        if (rest === '/meta' && method === 'POST') {
          const body = await formBody(req);
          const patch = {
            piece_name: body.piece_name,
            piece_type: body.piece_type,
            customer_name: body.customer_name,
            customer_contact: body.customer_contact,
            materials: body.materials,
            size: body.size,
            maker_notes: body.maker_notes,
            currency: body.currency,
          };
          if (String(body.quantity || '').trim() !== '') patch.quantity = Number(body.quantity);
          if (String(body.price || '').trim() !== '') {
            const minor = await store.parseMoneyToMinor(body.price);
            if (minor === null) return redirect(res, `/app/o/${order.id}?err=${encodeURIComponent('Price must be a number, e.g. 2450 or 2,450.')}`);
            patch.price_minor = minor;
          }
          if (String(body.deposit || '').trim() !== '') {
            const minor = await store.parseMoneyToMinor(body.deposit);
            if (minor === null) return redirect(res, `/app/o/${order.id}?err=${encodeURIComponent('Deposit must be a number, or 0 for none.')}`);
            patch.deposit_minor = minor;
          }
          if (String(body.delivery_date || '').trim() !== '') {
            const d = await store.parseDate(body.delivery_date);
            if (!d) return redirect(res, `/app/o/${order.id}?err=${encodeURIComponent('Delivery date is not a valid date.')}`);
            patch.delivery_date = d;
          }
          await store.updateOrder(order.id, patch, 'owner');
          await store.logEvent(order.id, 'owner', 'order.updated', 'details edited in the app');
          return redirect(res, `/app/o/${order.id}?ok=${encodeURIComponent('Order saved.')}`);
        }

        if (rest === '/sections' && method === 'POST') {
          const body = await formBody(req);
          if (!String(body.heading || '').trim()) return redirect(res, `/app/o/${order.id}?err=${encodeURIComponent('A section needs a heading.')}`);
          await store.addSection(order.id, { heading: body.heading, body: body.body || '' }, 'owner');
          return redirect(res, `/app/o/${order.id}?ok=${encodeURIComponent('Section added.')}`);
        }

        const sec = rest.match(/^\/sections\/([^/]+)(\/[a-z]+)?$/);
        if (sec) {
          const sectionId = decodeURIComponent(sec[1]);
          const action = sec[2] || '';
          const section = await store.getSection(sectionId);
          if (!section || section.order_id !== order.id) return sendHtml(res, 404, views.errorPage({ status: 404, message: 'No such section on this order.' }));
          if (method === 'POST') {
            const body = await formBody(req);
            if (action === '/delete') {
              await store.deleteSection(sectionId, 'owner');
              return redirect(res, `/app/o/${order.id}?ok=${encodeURIComponent('Section deleted.')}`);
            }
            if (action === '/move') {
              const idx = await store.serializeOrder(order).sections.findIndex((s) => s.id === sectionId);
              await store.moveSectionTo(sectionId, body.dir === 'up' ? idx - 1 : idx + 1);
              await store.logEvent(order.id, 'owner', 'section.reordered', body.dir);
              return redirect(res, `/app/o/${order.id}?ok=${encodeURIComponent('Section moved.')}`);
            }
            if (!String(body.heading || '').trim()) return redirect(res, `/app/o/${order.id}?err=${encodeURIComponent('A section needs a heading.')}`);
            await store.updateSection(sectionId, { heading: body.heading, body: body.body ?? '' }, 'owner');
            await store.logEvent(order.id, 'owner', 'section.edited', `"${body.heading}"`);
            return redirect(res, `/app/o/${order.id}?ok=${encodeURIComponent('Section saved.')}`);
          }
        }

        if (rest === '/publish' && method === 'POST') {
          await store.publishOrder(order.id, 'owner');
          return redirect(res, `/app/o/${order.id}?ok=${encodeURIComponent('Published. The customer link is live.')}`);
        }
        if (rest === '/unpublish' && method === 'POST') {
          await store.unpublishOrder(order.id, 'owner');
          return redirect(res, `/app/o/${order.id}?ok=${encodeURIComponent('Unpublished. The customer link is closed.')}`);
        }
      }
    }

    /* ---- customer approval page ---- */
    const pub = pathname.match(/^\/o\/([^/]+)(\/approve)?$/);
    if (pub) {
      const secret = decodeURIComponent(pub[1]);
      const order = await store.getOrderBySecret(secret);
      if (!order) return sendHtml(res, 404, views.closedPage({ reason: 'not_found' }));
      const owner = await store.getUser(order.owner_id);
      const brand = owner?.brand_name || 'MakerDesk';

      if (pub[2] === '/approve') {
        if (method !== 'POST') return redirect(res, `/o/${secret}`);
        const body = await formBody(req);
        const result = await store.approveOrder(order.id, { name: body.name, ipHash: ipHash(req) });
        if (!result.ok) {
          const msg =
            result.reason === 'name_required'
              ? 'Please type your name before approving.'
              : result.reason === 'already_approved'
                ? 'This order was already approved.'
                : 'This order is not open for approval.';
          return sendHtml(res, 400, views.customerPage({ order: await store.serializeOrder(order), brand, brandSite: owner?.brand_site, secret, error: msg }));
        }
        return redirect(res, `/o/${secret}?approved=1`);
      }

      if (method === 'GET') {
        if (order.status !== 'published') return sendHtml(res, 410, views.closedPage({ reason: 'not_published' }));
        if (!url.searchParams.get('approved')) await store.recordView(order.id, { ipHash: ipHash(req), userAgent: req.headers['user-agent'] });
        return sendHtml(
          res,
          200,
          views.customerPage({
            order: await store.serializeOrder(order),
            brand,
            brandSite: owner?.brand_site,
            secret,
            justApproved: Boolean(url.searchParams.get('approved')),
          })
        );
      }
    }

    return sendHtml(res, 404, views.errorPage({ status: 404, message: 'Page not found.' }));
  } catch (err) {
    console.error('[error]', err);
    if (!res.headersSent) sendHtml(res, 500, views.errorPage({ status: 500, message: 'Server error.' }));
    else res.end();
  }
}

const server = http.createServer(handleRequest);

/* ------------------------------------------------------------------- boot */

if (!process.env.VERCEL) {
  await ready().catch((e) => {
    console.error('[boot] storage not ready:', e.message);
    process.exit(1);
  });
}

if (!process.env.VERCEL) server.listen(PORT, HOST, async () => {
  const line = '─'.repeat(66);
  console.log(line);
  console.log(`MakerDesk  v${SERVER_INFO.version}  — custom orders, no AI inside`);
  console.log(`App       http://localhost:${PORT}`);
  console.log(`MCP       http://localhost:${PORT}/mcp   (Streamable HTTP, JSON-RPC 2.0)`);
  console.log(`API key   ${MCP_TOKEN}`);
  if (seeded) {
    console.log(line);
    console.log('Seeded the test login:');
    console.log(`  email    ${TEST_EMAIL}`);
    console.log(`  password ${TEST_PASSWORD}`);
    console.log(`  shop     ${BRAND_NAME} (${BRAND_SITE})`);
  }
  console.log(`Storage   ${await store.storageKind}${process.env.PGHOST ? ' (' + process.env.PGHOST + ')' : ' ' + (process.env.DB_PATH || path.join(process.cwd(), 'data', 'makerdesk.db'))}`);
  console.log(line);
});

export default handleRequest;

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    console.log(`\n[${sig}] closing`);
    try {
      await store.close();
    } catch {}
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
