// Simulates how Vercel invokes the function: default export, pre-parsed body, no listening socket.
import handler from '/workspace/makerdesk/server.js';
import fs from 'node:fs';
import path from 'node:path';

const token = fs.readFileSync(path.join('/workspace/makerdesk', 'data', 'mcp_token'), 'utf8').trim();

function mockRes() {
  const chunks = [];
  const res = {
    statusCode: 0,
    headers: {},
    headersSent: false,
    writeHead(code, headers) {
      this.statusCode = code;
      Object.assign(this.headers, headers || {});
      this.headersSent = true;
      return this;
    },
    end(body) {
      if (body) chunks.push(Buffer.isBuffer(body) ? body : Buffer.from(String(body)));
      this.body = Buffer.concat(chunks).toString('utf8');
      return this;
    },
    getHeader(n) {
      return this.headers[n];
    },
    setHeader(n, v) {
      this.headers[n] = v;
    },
  };
  return res;
}

function mockReq({ method = 'GET', url = '/', headers = {}, body } = {}) {
  const listeners = {};
  return {
    method,
    url,
    headers,
    body, // Vercel hands us a parsed body for JSON and form posts
    socket: { remoteAddress: '203.0.113.9', encrypted: false },
    on() {},
  };
}

async function call(opts) {
  const res = mockRes();
  await handler(mockReq(opts), res);
  return res;
}

let fails = 0;
const check = (label, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`);
  if (!cond) fails++;
};

// 1. health
let r = await call({ url: '/healthz' });
check('GET /healthz', r.statusCode === 200, `${r.statusCode} ${r.body}`);

// 2. landing page (no session)
r = await call({ url: '/' });
check('GET / serves the landing page', r.statusCode === 200 && r.body.includes('Custom orders, approved in writing'));

// 3. stylesheet from the bundle
r = await call({ url: '/style.css' });
check('GET /style.css', r.statusCode === 200 && r.headers['Content-Type'].includes('text/css'), `${r.body.length} bytes`);

// 4. MCP initialize with a PRE-PARSED body, as Vercel delivers it
r = await call({
  method: 'POST',
  url: '/mcp',
  headers: { authorization: `Bearer ${token}`, accept: 'application/json, text/event-stream', 'content-type': 'application/json', host: 'makerdesk.vercel.app', 'x-forwarded-proto': 'https' },
  body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {} } },
});
const init = JSON.parse(r.body);
check('POST /mcp initialize (parsed body)', r.statusCode === 200 && init.result?.protocolVersion === '2025-06-18', init.result?.serverInfo?.name);
check('session id header set', Boolean(r.headers['Mcp-Session-Id']));

// 5. tools/list
r = await call({
  method: 'POST',
  url: '/mcp',
  headers: { authorization: `Bearer ${token}`, accept: 'application/json', 'content-type': 'application/json', host: 'makerdesk.vercel.app', 'x-forwarded-proto': 'https' },
  body: { jsonrpc: '2.0', id: 2, method: 'tools/list' },
});
const tools = JSON.parse(r.body).result.tools;
check('POST /mcp tools/list', tools.length === 9);

// 6. create + publish through the tool surface, and check the client URL uses the https host
r = await call({
  method: 'POST',
  url: '/mcp',
  headers: { authorization: `Bearer ${token}`, accept: 'application/json', 'content-type': 'application/json', host: 'makerdesk.vercel.app', 'x-forwarded-proto': 'https' },
  body: {
    jsonrpc: '2.0', id: 3, method: 'tools/call',
    params: {
      name: 'create_order',
      arguments: {
        customer_name: 'Serverless Test', piece_type: 'Keychain', price: 500, delivery_date: '2027-02-01',
        sections: [{ heading: 'The piece', body: 'A keychain.' }],
      },
    },
  },
});
const created = JSON.parse(r.body).result.structuredContent;
check('create_order over the serverless handler', Boolean(created?.order?.id), created?.order?.id);

r = await call({
  method: 'POST',
  url: '/mcp',
  headers: { authorization: `Bearer ${token}`, accept: 'application/json', 'content-type': 'application/json', host: 'makerdesk.vercel.app', 'x-forwarded-proto': 'https' },
  body: { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'publish_order', arguments: { order_id: created.order.id } } },
});
const pub = JSON.parse(r.body).result.structuredContent;
check('publish_order returns an https client link', pub?.links?.approval?.startsWith('https://makerdesk.vercel.app/o/'), pub?.links?.approval);

// 7. the customer page renders from the serverless handler
r = await call({ url: new URL(pub.links.approval).pathname, headers: { host: 'makerdesk.vercel.app', 'x-forwarded-proto': 'https', 'user-agent': 'sim' } });
check('customer approval page renders', r.statusCode === 200 && r.body.includes('Approve this order'));

// 8. approve with a PRE-PARSED form body
r = await call({
  method: 'POST',
  url: new URL(pub.links.approval).pathname + '/approve',
  headers: { host: 'makerdesk.vercel.app', 'x-forwarded-proto': 'https', 'content-type': 'application/x-www-form-urlencoded' },
  body: { name: 'Serverless Test' },
});
check('approve with parsed form body', r.statusCode === 303, r.headers.Location);

// 9. login with a PRE-PARSED form body, then the dashboard
r = await call({
  method: 'POST', url: '/login',
  headers: { host: 'makerdesk.vercel.app', 'x-forwarded-proto': 'https', 'content-type': 'application/x-www-form-urlencoded' },
  body: { email: 'demo@makerdesk.app', password: 'makerdemo2026' },
});
const setCookie = String(r.headers['Set-Cookie'] || '');
check('login sets a Secure session cookie', r.statusCode === 303 && setCookie.includes('Secure'), setCookie.split(';').slice(1).join(';').trim());
const cookie = setCookie.split(';')[0];
r = await call({ url: '/app', headers: { host: 'makerdesk.vercel.app', 'x-forwarded-proto': 'https', cookie } });
check('dashboard renders with the session', r.statusCode === 200 && r.body.includes('Custom orders'));

console.log(fails === 0 ? '\nSERVERLESS SIMULATION PASSED' : `\n${fails} FAILED`);
process.exit(fails === 0 ? 0 : 1);
