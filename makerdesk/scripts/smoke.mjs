// scripts/smoke.mjs - drives the real HTTP surface end to end and prints a transcript.
// Usage: node scripts/smoke.mjs   (server must already be running)
import fs from 'node:fs';
import path from 'node:path';

const BASE = (process.env.MD_BASE || 'http://localhost:8787').replace(/\/+$/, '');
const KEY =
  process.env.MD_KEY ||
  (fs.existsSync(path.join(process.cwd(), 'data', 'mcp_token')) ? fs.readFileSync(path.join(process.cwd(), 'data', 'mcp_token'), 'utf8').trim() : '');
const EMAIL = process.env.MD_EMAIL || 'demo@makerdesk.app';
const PASSWORD = process.env.MD_PASSWORD || 'makerdemo2026';

let step = 0;
let failures = 0;
const log = (...a) => console.log(...a);
function head(title) {
  step += 1;
  log(`\n${'─'.repeat(80)}\n${String(step).padStart(2, '0')}. ${title}\n${'─'.repeat(80)}`);
}
function check(label, cond, extra = '') {
  if (cond) log(`   PASS  ${label}${extra ? '  ' + extra : ''}`);
  else {
    failures += 1;
    log(`   FAIL  ${label}${extra ? '  ' + extra : ''}`);
  }
}

let rpcId = 0;
async function rpc(method, params, { key = KEY, sessionId } = {}) {
  rpcId += 1;
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
  if (key) headers.Authorization = `Bearer ${key}`;
  if (sessionId) headers['Mcp-Session-Id'] = sessionId;
  const res = await fetch(`${BASE}/mcp`, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: rpcId, method, params }) });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, headers: res.headers, text, json };
}

async function call(name, args) {
  const r = await rpc('tools/call', { name, arguments: args });
  const out = r.json?.result;
  return { raw: r, text: out?.content?.[0]?.text || r.text, structured: out?.structuredContent, isError: Boolean(out?.isError) };
}

const main = async () => {
  log(`MakerDesk end-to-end test against ${BASE}`);

  /* 1 */
  head('Server is up');
  const health = await fetch(`${BASE}/healthz`);
  check('GET /healthz', health.status === 200, `-> ${health.status} ${await health.text()}`);

  /* 2 */
  head('MCP rejects a call with no API key');
  const noAuth = await rpc('tools/list', {}, { key: '' });
  log(`   POST /mcp  Authorization: (none)  ->  ${noAuth.status}  ${noAuth.text.slice(0, 110)}`);
  check('401 without the key', noAuth.status === 401);

  /* 3 */
  head('MCP initialize');
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smoke-test', version: '1.0.0' } });
  const initResult = init.json?.result;
  log(`   POST /mcp  ->  ${init.status}  protocolVersion=${initResult?.protocolVersion}  server=${initResult?.serverInfo?.name}`);
  const sessionId = init.headers.get('mcp-session-id');
  check('initialize returns protocolVersion + tools capability', Boolean(initResult?.protocolVersion && initResult?.capabilities?.tools));
  check('Mcp-Session-Id issued', Boolean(sessionId), sessionId || '');

  /* 4 */
  head('MCP notifications/initialized');
  const notif = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${KEY}`, 'Mcp-Session-Id': sessionId },
    body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
  });
  log(`   POST /mcp (notification)  ->  ${notif.status}`);
  check('notification accepted with 202 and no body', notif.status === 202);

  /* 5 */
  head('MCP tools/list');
  const list = await rpc('tools/list', {}, { sessionId });
  const tools = list.json?.result?.tools || [];
  log(`   POST /mcp  ->  ${list.status}   ${tools.length} tools`);
  for (const t of tools) log(`     - ${t.name}`);
  check('nine tools listed', tools.length === 9);

  /* 6 */
  head('Claude turns a WhatsApp request into an order: tools/call create_order');
  const created = await call('create_order', {
    customer_name: 'Priya Nair',
    customer_contact: '+91 98450 12345 (WhatsApp)',
    piece_name: 'Midnight Garden charm bracelet',
    piece_type: 'Charm bracelet',
    materials: 'Rose quartz, freshwater pearl, 18k gold-plated brass, lobster clasp',
    size: '16 cm + 3 cm extender',
    quantity: 1,
    currency: 'INR',
    price: 2450,
    deposit: 1000,
    delivery_date: '2027-01-12',
    maker_notes: 'Supplier: Meenakari House, Jaipur. Two 2 mm spacer beads either side of the rose quartz. Check clasp tension before packing.',
    sections: [
      {
        heading: 'The piece',
        body:
          'One handmade charm bracelet, made to Priya\u2019s size. Nine charms on a gold-plated chain: a rose quartz drop in the centre, flanked by freshwater pearls and two small gold leaves.\n\nEvery piece is strung by hand, so the charm spacing on yours will be close to the photograph but never identical.',
      },
      {
        heading: 'Materials and finish',
        body:
          '- Rose quartz, 10 mm drop, natural stone\n- Freshwater pearls, 6 mm\n- 18k gold-plated brass chain, charms and lobster clasp\n- Nylon-coated steel beading wire, doubled\n\nThe gold plating is 3 microns. It will not flake, but take it off before swimming.',
      },
      {
        heading: 'Making and delivery',
        body:
          'Made to order in 6 to 8 working days, then packed in a cotton pouch and a rigid box.\n\nDelivery by **12 January 2027**. Shipping is included in the price. You get a tracking link as soon as it leaves the studio.',
      },
      {
        heading: 'Care',
        body: 'Keep it away from perfume, chlorine and hot water. Wipe with a dry soft cloth and store it in the pouch it arrives in.',
      },
    ],
  });
  log(`   POST /mcp  tools/call create_order  ->  ${created.raw.status}  isError=${created.isError}`);
  log(`   ${created.text.split('\n').join('\n   ')}`);
  const orderId = created.structured?.order?.id;
  check('order created with an id', Boolean(orderId), orderId || '');
  check('four spec sections stored', created.structured?.order?.sections?.length === 4);
  check('price is 2,450 INR', created.structured?.order?.price === 2450 && created.structured?.order?.price_display.includes('2,450'), created.structured?.order?.price_display);
  check('deposit is 1,000 and balance 1,450', created.structured?.order?.deposit === 1000 && created.structured?.order?.balance_display.includes('1,450'));
  check('delivery date parsed to 2027-01-12', created.structured?.order?.delivery_date === '2027-01-12');

  /* 7 */
  head('Claude adds a section: tools/call add_section');
  const added = await call('add_section', {
    order_id: orderId,
    heading: 'What is included',
    body: 'The bracelet, a cotton pouch, a rigid gift box and a polishing cloth. Gift note on request, no extra charge.',
    position: 3,
  });
  log(`   POST /mcp  tools/call add_section  ->  ${added.raw.status}  isError=${added.isError}`);
  log(`   ${added.text.split('\n').join('\n   ')}`);
  check('five sections after insert', added.structured?.order?.sections?.length === 5);
  check('inserted at position 4', added.structured?.order?.sections?.[3]?.heading === 'What is included');

  /* 8 */
  head('Claude publishes: tools/call publish_order');
  const published = await call('publish_order', { order_id: orderId });
  log(`   POST /mcp  tools/call publish_order  ->  ${published.raw.status}  isError=${published.isError}`);
  log(`   ${published.text.split('\n').join('\n   ')}`);
  const approvalUrl = published.structured?.links?.approval;
  check('published with a customer approval link', Boolean(approvalUrl), approvalUrl || '');
  check('version is 1 on first publish', published.structured?.order?.version === 1);

  /* 9 */
  head('The customer opens the link');
  const page1 = await fetch(approvalUrl, { headers: { 'User-Agent': 'smoke-test/customer-visit-1' } });
  const html1 = await page1.text();
  log(`   GET ${approvalUrl}  ->  ${page1.status}  ${html1.length} bytes`);
  check('approval page returns 200', page1.status === 200);
  check('piece name is the headline', html1.includes('Midnight Garden charm bracelet'));
  check('price rendered', html1.includes('2,450'));
  check('deposit and balance rendered', html1.includes('1,000') && html1.includes('1,450'));
  check('delivery date rendered', html1.includes('Tue, 12 Jan 2027'));
  check('approve control present', html1.includes('Approve this order'));
  check('private maker notes are NOT on the customer page', !html1.includes('Meenakari House') && !html1.includes('spacer beads'));
  check('no AI key or model reference in the page', !/openai|anthropic|api[_-]?key/i.test(html1));

  /* 10 */
  head('Owner signs in and sees the open');
  const login = await fetch(`${BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ email: EMAIL, password: PASSWORD }),
    redirect: 'manual',
  });
  const cookie = (login.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
  log(`   POST /login  ->  ${login.status}  Location: ${login.headers.get('location')}  Set-Cookie: ${cookie.split('=')[0]}=…`);
  check('login sets a session cookie', login.status === 303 && cookie.includes('md_session'));

  const dash = await (await fetch(`${BASE}/app`, { headers: { Cookie: cookie } })).text();
  const openMatch = dash.match(/(\d+)\s+opens?/);
  log(`   GET /app  ->  dashboard shows: ${openMatch ? openMatch[0].trim() : 'no open count'}`);
  check('dashboard lists the order', dash.includes('Midnight Garden charm bracelet'));
  check('dashboard shows 1 open', openMatch && Number(openMatch[1]) >= 1);

  /* 11 */
  head('Owner changes the price in the app (live order, so the version moves)');
  const edit = await fetch(`${BASE}/app/o/${orderId}/meta`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie, Origin: BASE },
    body: new URLSearchParams({
      piece_name: 'Midnight Garden charm bracelet',
      piece_type: 'Charm bracelet',
      customer_name: 'Priya Nair',
      customer_contact: '+91 98450 12345 (WhatsApp)',
      materials: 'Rose quartz, freshwater pearl, 18k gold-plated brass, lobster clasp',
      size: '16 cm + 3 cm extender',
      quantity: '1',
      currency: 'INR',
      price: '2,600',
      deposit: '1,000',
      delivery_date: '2027-01-12',
      maker_notes: 'Supplier: Meenakari House, Jaipur. Two 2 mm spacer beads either side of the rose quartz. Check clasp tension before packing.',
    }),
    redirect: 'manual',
  });
  log(`   POST /app/o/${orderId}/meta  price 2,450 -> 2,600  ->  ${edit.status}`);
  check('edit accepted', edit.status === 303);
  const page2 = await (await fetch(approvalUrl)).text();
  check('new price is live on the customer page', page2.includes('2,600'));
  const statusAfterEdit = await call('get_order_status', { order_id: orderId });
  check('live edit bumped the version to 2', statusAfterEdit.structured?.version === 2, `version=${statusAfterEdit.structured?.version}`);
  const editorHtml = await (await fetch(`${BASE}/app/o/${orderId}`, { headers: { Cookie: cookie } })).text();
  check('editor form shows the price in major units (2600, not 26)', /id="price"[^>]*value="2600"/.test(editorHtml), (editorHtml.match(/id="price"[^>]*value="([^"]*)"/) || [])[1] || 'not found');
  check('editor form shows the deposit in major units (1000, not 10)', /id="deposit"[^>]*value="1000"/.test(editorHtml));

  /* 12 */
  head('The customer approves');
  const approve = await fetch(`${approvalUrl}/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'smoke-test/customer-approve' },
    body: new URLSearchParams({ name: 'Priya Nair' }),
    redirect: 'manual',
  });
  log(`   POST ${approvalUrl}/approve  name=Priya Nair  ->  ${approve.status}  Location: ${approve.headers.get('location')}`);
  check('approve redirects to the confirmation state', approve.status === 303);
  const page3 = await (await fetch(approvalUrl)).text();
  check('customer page shows the approval', page3.includes('Approved') && page3.includes('Priya Nair'));
  const stamp = page3.match(/Approved on ([^<]+)</);
  const stampVer = page3.match(/version (\d+) of this order/);
  log(`   stamp: Approved on ${stamp ? stamp[1].trim() : '(missing)'} · approved version ${stampVer ? stampVer[1] : '?'}`);

  /* 13 */
  head('Claude reads the outcome: tools/call get_order_status');
  const status = await call('get_order_status', { order_id: orderId });
  log(`   POST /mcp  tools/call get_order_status  ->  ${status.raw.status}`);
  log(`   ${status.text.split('\n').join('\n   ')}`);
  const s = status.structured || {};
  check('status says published', s.status === 'published');
  check('status counts the opens', s.views?.count >= 3, `count=${s.views?.count}`);
  check('approval recorded with the name', s.approved === true && s.approved_by_name === 'Priya Nair');
  check('approval records version 2', s.approved_version === 2, `v=${s.approved_version}`);
  check('approval is current', s.approved_current === true);

  /* 14 */
  head('Owner view shows the open and the approval');
  const ownerPage = await (await fetch(`${BASE}/app/o/${orderId}`, { headers: { Cookie: cookie } })).text();
  check('owner page shows the approved badge', ownerPage.includes('badge approved'));
  check('owner page names who approved', ownerPage.includes('Priya Nair'));
  check('owner page shows the open count', /Opens<\/div><div class="v">\d+/.test(ownerPage));
  check('owner page still shows the private notes', ownerPage.includes('Meenakari House'));

  /* 15 */
  head('Owner edits the spec after approval (approval must go stale)');
  const full = (await call('get_order', { order_id: orderId })).structured.order;
  const careSection = full.sections.find((x) => x.heading === 'Care');
  const editSection = await fetch(`${BASE}/app/o/${orderId}/sections/${careSection.id}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie, Origin: BASE },
    body: new URLSearchParams({
      heading: 'Care',
      body: 'Keep it away from perfume, chlorine and hot water. Wipe with a dry soft cloth. We now also include a second polishing cloth.',
    }),
    redirect: 'manual',
  });
  check('section edit accepted', editSection.status === 303);
  const afterSection = await call('get_order_status', { order_id: orderId });
  check('version moved to 3', afterSection.structured?.version === 3, `version=${afterSection.structured?.version}`);
  check('approval is now flagged as out of date', afterSection.structured?.approved_current === false);
  check('status text tells Claude the customer must re-approve', /needs to approve again|out of date/i.test(afterSection.text));
  const page4 = await (await fetch(approvalUrl)).text();
  check('customer page warns that the order changed after approval', page4.includes('updated this order'));

  /* 16 */
  head('Claude lists the shop: tools/call list_orders');
  const listed = await call('list_orders', {});
  log(`   POST /mcp  tools/call list_orders  ->  ${listed.raw.status}`);
  log(`   ${listed.text.split('\n').join('\n   ')}`);
  check('list shows the approval and the drift', listed.text.includes('APPROVED by Priya Nair') && listed.text.includes('edited since'));

  /* 17 */
  head('Unpublish closes the customer link');
  const unpub = await fetch(`${BASE}/app/o/${orderId}/unpublish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie, Origin: BASE },
    redirect: 'manual',
  });
  const closed = await fetch(approvalUrl);
  log(`   POST /app/o/${orderId}/unpublish  ->  ${unpub.status}   GET ${approvalUrl}  ->  ${closed.status}`);
  check('unpublished link returns 410', closed.status === 410);
  const repub = await call('publish_order', { order_id: orderId });
  check('republish returns the same link', repub.structured?.links?.approval === approvalUrl);

  /* 18 */
  head('Error handling');
  const bad = await call('get_order', { order_id: 'ord_nope' });
  log(`   get_order(ord_nope)  ->  isError=${bad.isError}  "${bad.text}"`);
  check('unknown id is a clean tool error', bad.isError === true && bad.text.includes('No order'));
  const badTool = await call('does_not_exist', {});
  check('unknown tool name is a clean error', badTool.isError === true);
  const badDeposit = await call('create_order', { customer_name: 'Test', piece_type: 'Keychain', price: 500, deposit: 900 });
  check('deposit larger than price is rejected', badDeposit.isError === true && /larger than price/.test(badDeposit.text));
  const unknown = await rpc('no/such/method', {});
  check('unknown JSON-RPC method returns -32601', unknown.json?.error?.code === -32601);

  log(`\n${'═'.repeat(80)}`);
  log(failures === 0 ? `ALL CHECKS PASSED (${step} groups)` : `${failures} CHECK(S) FAILED`);
  log(`${'═'.repeat(80)}`);
  process.exit(failures === 0 ? 0 : 1);
};

main().catch((e) => {
  console.error('SMOKE TEST CRASHED:', e);
  process.exit(1);
});
