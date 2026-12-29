// views.js - server-rendered HTML. No client framework, no external assets.
import { escapeHtml, renderMarkdown } from './markdown.js';
import { CURRENCIES } from './store.js';

const TZ = process.env.DISPLAY_TZ || 'Asia/Kolkata';

function tzLabel() {
  const map = { 'Asia/Kolkata': 'IST', UTC: 'UTC' };
  return map[TZ] || TZ.split('/').pop().replace(/_/g, ' ');
}

export function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const s = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true,
  })
    .format(d)
    .replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase());
  return `${s} ${tzLabel()}`;
}

/** "2027-01-12" -> "Mon, 12 Jan 2027" */
export function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).format(d);
}

function shortDate(iso) {
  if (!iso) return '—';
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' }).format(d);
}

export function layout({ title, user, body, bodyClass = '', bare = false }) {
  const chrome = bare || !user ? '' : `
  <div class="topbar">
    <a class="brand" href="/app"><span class="mark">M</span>MakerDesk</a>
    <span class="spacer"></span>
    <span class="who">${escapeHtml(user.brand_name || user.name || user.email)}</span>
    <form method="post" action="/logout" style="margin:0"><button class="btn sm ghost" type="submit">Sign out</button></form>
  </div>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" href="/style.css">
</head>
<body class="${bodyClass}">
${chrome}
${body}
</body>
</html>`;
}

function banner(flash) {
  if (!flash || (!flash.ok && !flash.err)) return '';
  if (flash.err) return `<div class="banner err">${escapeHtml(flash.err)}</div>`;
  return `<div class="banner ok">${escapeHtml(flash.ok)}</div>`;
}

/* ---------------------------------------------------------------- landing */

export function landingPage({ mcpUrl }) {
  return layout({
    title: 'MakerDesk — custom orders, approved in writing',
    user: null,
    body: `<div class="wrap narrow">
  <div class="hero">
    <h1>Custom orders, approved in writing.</h1>
    <p class="lede">A customer messages you on WhatsApp: “can you make the midnight bracelet with rose quartz, 16 cm, by the 12th?” You paste it into Claude. Claude writes the spec and the quote, and pushes it into MakerDesk. You check it, send one link, and the customer approves the exact version you both looked at.</p>
    <div class="row" style="margin-top:22px">
      <a class="btn primary" href="/login">Sign in</a>
      <a class="btn" href="#how">How it works</a>
    </div>
  </div>

  <div class="card" id="how">
    <h2>How it works</h2>
    <ol class="steps">
      <li><strong>Paste the request into Claude.</strong> “Priya wants the midnight charm bracelet in rose quartz, 16 cm, ₹2,450, deposit ₹1,000, by 12 Jan.” Claude writes the spec and the quote.</li>
      <li><strong>It lands here as a draft.</strong> Piece type, materials, size, quantity, price, deposit, delivery date, and the written spec — all filled in by Claude.</li>
      <li><strong>You fix anything you want.</strong> Change a material, the price, the date, a line of the spec. Add your own making notes that the customer never sees.</li>
      <li><strong>Publish and send the link.</strong> The customer sees the piece, the price and the delivery date on one page, and approves it with their name.</li>
      <li><strong>Build from the record.</strong> You keep who approved, when, and the exact version they approved — even after you edit the order again.</li>
    </ol>
    <p class="small muted" style="margin:16px 0 0">There is no model inside this app and no AI key anywhere in it. Claude does the writing; MakerDesk does what Claude cannot: stay online, serve the customer, and hold the proof.</p>
  </div>

  <div class="card">
    <h2 style="font-size:16px">Customer one: Sparkle Heaven</h2>
    <p class="small muted" style="margin-bottom:0">Eleven handmade pieces — charm bracelets, phone charms and keychains, made in small numbers — sold through its own site, with prices and delivery agreed on WhatsApp. That last part is where custom orders get expensive: a spec and a price living in a chat thread, and no record of what was agreed. MakerDesk is the desk behind it.</p>
  </div>

  <div class="card">
    <h2 style="font-size:16px">Connect it to Claude</h2>
    <p class="small muted">Add a custom connector in Claude with this URL, and the API key from your README.</p>
    <pre class="code">${escapeHtml(mcpUrl)}</pre>
    <p class="tiny faint" style="margin:10px 0 0">Streamable HTTP, JSON-RPC 2.0, bearer API key. Tools: create_order, add_section, update_section, delete_section, update_order, publish_order, get_order, get_order_status, list_orders.</p>
  </div>
</div>`,
  });
}

/* ------------------------------------------------------------------ login */

export function loginPage({ error, email = '' }) {
  return layout({
    title: 'Sign in — MakerDesk',
    user: null,
    body: `<div class="wrap narrow" style="max-width:420px;padding-top:64px">
  <div class="brand" style="margin-bottom:22px"><span class="mark">M</span>MakerDesk</div>
  <div class="card">
    <h1 style="font-size:21px">Sign in</h1>
    <p class="small muted" style="margin-bottom:18px">Your order desk. Customers never see this page.</p>
    ${error ? `<div class="banner err">${escapeHtml(error)}</div>` : ''}
    <form method="post" action="/login">
      <div class="field">
        <label for="email">Email</label>
        <input id="email" name="email" type="email" value="${escapeHtml(email)}" autocomplete="username" required>
      </div>
      <div class="field">
        <label for="password">Password</label>
        <input id="password" name="password" type="password" autocomplete="current-password" required>
      </div>
      <button class="btn primary" type="submit" style="width:100%">Sign in</button>
    </form>
  </div>
</div>`,
  });
}

/* -------------------------------------------------------------- dashboard */

export function dashboardPage({ user, orders, flash, mcpUrl }) {
  const rows = orders.length
    ? orders
        .map((o) => {
          const state = o.approved_at
            ? o.approved_current
              ? `<span class="badge approved">Approved</span>`
              : `<span class="badge drift">Edited after approval</span>`
            : o.status === 'published'
              ? `<span class="badge live">Live</span>`
              : `<span class="badge draft">Draft</span>`;
          return `<tr>
  <td>
    <a href="/app/o/${o.id}"><strong>${escapeHtml(o.piece_name || o.piece_type || 'Custom order')}</strong></a>
    <div class="tiny faint">${escapeHtml(o.customer_name || 'No customer set')} · ${escapeHtml(o.id)}</div>
  </td>
  <td class="nowrap">${escapeHtml(o.price_display)}</td>
  <td class="nowrap tiny">${o.delivery_date ? shortDate(o.delivery_date) : '—'}</td>
  <td class="nowrap">${state}</td>
  <td class="nowrap">${o.views.count} ${o.views.count === 1 ? 'open' : 'opens'}</td>
  <td class="nowrap tiny faint">${o.approved_at ? 'Approved ' + fmtDateTime(o.approved_at) : o.views.last_view_at ? 'Last opened ' + fmtDateTime(o.views.last_view_at) : '—'}</td>
  <td class="nowrap" style="text-align:right"><a class="btn sm" href="/app/o/${o.id}">Open</a></td>
</tr>`;
        })
        .join('\n')
    : '';

  return layout({
    title: 'Custom orders — MakerDesk',
    user,
    body: `<div class="wrap">
  <div class="row between" style="margin-bottom:18px">
    <div>
      <h1 style="margin-bottom:2px">Custom orders</h1>
      <p class="small faint" style="margin:0">Claude writes the spec and the quote. You edit and send. This page is the record.</p>
    </div>
    <div class="row"><a class="btn" href="/app/new">New blank order</a></div>
  </div>
  ${banner(flash)}
  ${orders.length
      ? `<div class="card tight" style="padding:0;overflow:hidden"><table class="grid">
    <thead><tr><th>Piece</th><th>Price</th><th>Delivery</th><th>Status</th><th>Opens</th><th>Latest</th><th></th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`
      : `<div class="empty"><p style="margin-bottom:6px"><strong>No custom orders yet.</strong></p><p class="small">Open Claude, connect the MakerDesk connector, and paste a customer's request. It will appear here as a draft.</p></div>`}

  <div class="row" style="align-items:flex-start;gap:18px;margin-top:22px">
    <div class="card" style="flex:1 1 380px">
      <h2 style="font-size:15px">Your shop</h2>
      <p class="small muted" style="margin-bottom:14px">Shown on every approval page your customers open.</p>
      <form method="post" action="/app/brand">
        <div class="field"><label for="brand_name">Brand name</label><input id="brand_name" name="brand_name" type="text" value="${escapeHtml(user.brand_name)}" placeholder="Sparkle Heaven"></div>
        <div class="field"><label for="brand_site">Website</label><input id="brand_site" name="brand_site" type="text" value="${escapeHtml(user.brand_site)}" placeholder="sparkle-heaven-site.vercel.app"></div>
        <div class="field"><label for="name">Your name</label><input id="name" name="name" type="text" value="${escapeHtml(user.name)}"></div>
        <button class="btn" type="submit">Save</button>
      </form>
    </div>
    <div class="card" style="flex:1 1 320px">
      <h2 style="font-size:15px">Claude connector</h2>
      <p class="small muted" style="margin-bottom:8px">This app is driven from Claude over MCP. Endpoint and API key are in the README.</p>
      <span class="link-box">${escapeHtml(mcpUrl)}</span>
    </div>
  </div>
</div>`,
  });
}

/* ---------------------------------------------------------------- editor */

function currencyOptions(selected) {
  return CURRENCIES.map((c) => `<option value="${c}"${c === selected ? ' selected' : ''}>${c}</option>`).join('');
}

const PIECE_TYPES = ['Charm bracelet', 'Phone charm', 'Keychain', 'Anklet', 'Earrings', 'Necklace', 'Bookmark', 'Bag charm'];

export function editorPage({ user, order, approvalUrl, previewUrl, flash, events, views, snapshot }) {
  const sections = order.sections.length
    ? order.sections
        .map(
          (s, i) => `<form class="section-editor" method="post" action="/app/o/${order.id}/sections/${s.id}">
  <div class="head">
    <span class="num">${String(i + 1).padStart(2, '0')}</span>
    <span class="ttl">${escapeHtml(s.heading || 'Untitled section')}</span>
    <span class="tiny faint">edited ${fmtDateTime(s.updated_at)}</span>
  </div>
  <div class="body">
    <div class="field">
      <label for="h-${s.id}">Heading</label>
      <input id="h-${s.id}" name="heading" type="text" value="${escapeHtml(s.heading)}">
    </div>
    <div class="field">
      <label for="b-${s.id}">Body</label>
      <textarea id="b-${s.id}" name="body" rows="${Math.min(18, Math.max(5, (s.body || '').split('\n').length + 1))}">${escapeHtml(s.body)}</textarea>
      <div class="hint">Blank line for a new paragraph, “- ” for bullets, **bold**, *italic*, \`code\`.</div>
    </div>
    <div class="row">
      <button class="btn primary sm" type="submit">Save section</button>
      <button class="btn sm" type="submit" formaction="/app/o/${order.id}/sections/${s.id}/move" name="dir" value="up">Move up</button>
      <button class="btn sm" type="submit" formaction="/app/o/${order.id}/sections/${s.id}/move" name="dir" value="down">Move down</button>
      <span style="flex:1"></span>
      <button class="btn sm danger" type="submit" formaction="/app/o/${order.id}/sections/${s.id}/delete">Delete</button>
    </div>
  </div>
</form>`
        )
        .join('\n')
    : `<div class="empty"><p style="margin:0">No spec sections yet. Add one below, or ask Claude to write them.</p></div>`;

  const timeline = events.length
    ? events
        .map(
          (e) => `<li><span class="when">${fmtDateTime(e.ts)}</span><span class="what"><strong>${escapeHtml(e.action)}</strong>${e.detail ? ` — ${escapeHtml(e.detail)}` : ''} <span class="tiny faint">(${escapeHtml(e.actor)})</span></span></li>`
        )
        .join('')
    : '<li class="faint">No activity yet.</li>';

  const viewRows = views.length
    ? views.map((v) => `<li><span class="when">${fmtDateTime(v.ts)}</span><span class="what tiny faint">${escapeHtml((v.user_agent || 'unknown device').slice(0, 70))}</span></li>`).join('')
    : '<li class="faint">No opens yet.</li>';

  const stateBadge = order.approved_at
    ? order.approved_current
      ? `<span class="badge approved">Approved · v${order.approved_version}</span>`
      : `<span class="badge drift">Edited after approval</span>`
    : order.status === 'published'
      ? `<span class="badge live">Live · v${order.version}</span>`
      : `<span class="badge draft">Draft · v${order.version}</span>`;

  const approvalCard = order.approved_at
    ? `<div class="card tight" style="border-color:#c9e4d4;background:var(--ok-soft)">
    <div class="row between">
      <div>
        <div class="tiny" style="letter-spacing:.14em;text-transform:uppercase;color:#2e6b4d;font-weight:700">Approved by the customer</div>
        <div style="font-family:var(--serif);font-size:19px;margin-top:2px">${escapeHtml(order.approved_by_name)}</div>
        <div class="small muted">${fmtDateTime(order.approved_at)} · approved version ${order.approved_version} of the order${order.approved_current ? '' : ` · the order is now on version ${order.version}`}</div>
      </div>
      ${order.approved_current ? '' : `<div class="small" style="color:#7d5d16;max-width:280px">You changed the order after this approval. Send the link again and ask the customer to approve the current version.</div>`}
    </div>
  </div>`
    : '';

  return layout({
    title: `${order.piece_name || order.piece_type || 'Order'} — MakerDesk`,
    user,
    body: `<div class="wrap">
  <div class="row between" style="margin-bottom:16px">
    <div>
      <div class="small faint"><a href="/app">Orders</a> / ${escapeHtml(order.id)}</div>
      <h1 style="margin:6px 0 4px">${escapeHtml(order.piece_name || order.piece_type || 'Custom order')}</h1>
      <div class="row" style="gap:10px">${stateBadge}<span class="small faint">${escapeHtml(order.customer_name || 'No customer')}${order.customer_contact ? ' · ' + escapeHtml(order.customer_contact) : ''}</span></div>
    </div>
    <div class="row">
      <a class="btn" href="${previewUrl}" target="_blank" rel="noopener">Preview</a>
      ${order.status === 'published'
        ? `<form method="post" action="/app/o/${order.id}/unpublish" style="margin:0"><button class="btn" type="submit">Unpublish</button></form>`
        : `<form method="post" action="/app/o/${order.id}/publish" style="margin:0"><button class="btn primary" type="submit">Publish</button></form>`}
    </div>
  </div>
  ${banner(flash)}

  <div class="kv" style="margin-bottom:18px">
    <div class="item"><div class="k">Price</div><div class="v">${escapeHtml(order.price_display)}</div></div>
    <div class="item"><div class="k">Deposit</div><div class="v">${order.deposit_display ? escapeHtml(order.deposit_display) : '—'}</div></div>
    <div class="item"><div class="k">Delivery</div><div class="v" style="font-size:13px;font-weight:500">${order.delivery_date ? fmtDate(order.delivery_date) : '—'}</div></div>
    <div class="item"><div class="k">Opens</div><div class="v">${order.views.count}</div></div>
  </div>

  ${approvalCard}

  ${order.status === 'published'
      ? `<div class="card tight">
    <div class="row between" style="align-items:flex-start">
      <div style="flex:1 1 320px">
        <div class="tiny faint" style="margin-bottom:4px">Customer link — anyone with this link can read this order and approve it</div>
        <span class="link-box">${escapeHtml(approvalUrl)}</span>
      </div>
      <div class="row" style="margin-left:auto"><a class="btn sm" href="${approvalUrl}" target="_blank" rel="noopener">Open as customer</a></div>
    </div>
  </div>`
      : `<div class="card tight"><div class="small muted">This is a draft. The customer link only works after you publish. <a href="${previewUrl}" target="_blank" rel="noopener">Preview it</a>.</div></div>`}

  <div class="card">
    <h2 style="font-size:16px;margin-bottom:14px">Order details</h2>
    <form method="post" action="/app/o/${order.id}/meta">
      <div class="field">
        <label for="piece_name">Piece name</label>
        <input id="piece_name" name="piece_name" type="text" value="${escapeHtml(order.piece_name)}" placeholder="Midnight Garden charm bracelet">
        <div class="hint">The headline on the customer's page.</div>
      </div>
      <div class="field-row">
        <div class="field"><label for="piece_type">Piece type</label>
          <input id="piece_type" name="piece_type" type="text" list="piece-types" value="${escapeHtml(order.piece_type)}" placeholder="Charm bracelet">
          <datalist id="piece-types">${PIECE_TYPES.map((t) => `<option value="${t}"></option>`).join('')}</datalist>
        </div>
        <div class="field"><label for="quantity">Quantity</label><input id="quantity" name="quantity" type="number" min="1" step="1" value="${order.quantity}"></div>
      </div>
      <div class="field-row">
        <div class="field"><label for="customer_name">Customer name</label><input id="customer_name" name="customer_name" type="text" value="${escapeHtml(order.customer_name)}" placeholder="Priya Nair"></div>
        <div class="field"><label for="customer_contact">Customer contact</label><input id="customer_contact" name="customer_contact" type="text" value="${escapeHtml(order.customer_contact)}" placeholder="+91 98… (WhatsApp)"></div>
      </div>
      <div class="field-row">
        <div class="field"><label for="materials">Materials &amp; finish</label><input id="materials" name="materials" type="text" value="${escapeHtml(order.materials)}" placeholder="Rose quartz, 18k gold-plated brass, lobster clasp"></div>
        <div class="field"><label for="size">Size / dimensions</label><input id="size" name="size" type="text" value="${escapeHtml(order.size)}" placeholder="16 cm + 3 cm extender"></div>
      </div>
      <div class="field-row">
        <div class="field"><label for="price">Price</label><input id="price" name="price" type="text" value="${order.price}" placeholder="2450"><div class="hint">Number only, e.g. 2450 or 2,450</div></div>
        <div class="field" style="flex:0 0 110px"><label for="currency">Currency</label><select id="currency" name="currency">${currencyOptions(order.currency)}</select></div>
        <div class="field"><label for="deposit">Deposit</label><input id="deposit" name="deposit" type="text" value="${order.deposit}" placeholder="1000"><div class="hint">Leave 0 for no deposit</div></div>
      </div>
      <div class="field-row">
        <div class="field"><label for="delivery_date">Delivery date</label><input id="delivery_date" name="delivery_date" type="date" value="${escapeHtml(order.delivery_date || '')}"></div>
      </div>
      <div class="field">
        <label for="maker_notes">Making notes (private)</label>
        <textarea id="maker_notes" name="maker_notes" rows="3" placeholder="Bead counts, supplier, thread colour, what to check before shipping.">${escapeHtml(order.maker_notes)}</textarea>
        <div class="hint">Only you see this. It is never shown on the customer's page.</div>
      </div>
      <button class="btn primary" type="submit">Save details</button>
    </form>
  </div>

  <h2 style="font-size:16px;margin:26px 0 12px">The written spec</h2>
  ${sections}

  <div class="card" style="margin-top:18px">
    <h2 style="font-size:15px">Add a section</h2>
    <form method="post" action="/app/o/${order.id}/sections">
      <div class="field"><label for="nh">Heading</label><input id="nh" name="heading" type="text" placeholder="What you get" required></div>
      <div class="field"><label for="nb">Body</label><textarea id="nb" name="body" rows="4" placeholder="What is included, how it is made, how it is packed."></textarea></div>
      <button class="btn" type="submit">Add section</button>
    </form>
  </div>

  <div class="card">
    <h2 style="font-size:15px">Activity</h2>
    <div class="row" style="align-items:flex-start;gap:28px">
      <div style="flex:1 1 320px"><div class="tiny faint" style="margin-bottom:6px">WHAT HAPPENED</div><ul class="timeline">${timeline}</ul></div>
      <div style="flex:1 1 240px"><div class="tiny faint" style="margin-bottom:6px">RECENT OPENS</div><ul class="timeline">${viewRows}</ul></div>
    </div>
  </div>
</div>`,
  });
}

export function newOrderPage({ user, error }) {
  return layout({
    title: 'New custom order — MakerDesk',
    user,
    body: `<div class="wrap narrow">
  <div class="small faint" style="margin-bottom:6px"><a href="/app">Orders</a> / New</div>
  <h1 style="margin-bottom:14px">New blank order</h1>
  ${error ? `<div class="banner err">${escapeHtml(error)}</div>` : ''}
  <div class="card">
    <form method="post" action="/app/new">
      <div class="field"><label for="piece_name">Piece name</label><input id="piece_name" name="piece_name" type="text" placeholder="Midnight Garden charm bracelet" required></div>
      <div class="field-row">
        <div class="field"><label for="piece_type">Piece type</label><input id="piece_type" name="piece_type" type="text" list="piece-types" placeholder="Charm bracelet"><datalist id="piece-types">${PIECE_TYPES.map((t) => `<option value="${t}"></option>`).join('')}</datalist></div>
        <div class="field"><label for="customer_name">Customer name</label><input id="customer_name" name="customer_name" type="text" placeholder="Priya Nair"></div>
      </div>
      <div class="field-row">
        <div class="field"><label for="price">Price</label><input id="price" name="price" type="text" placeholder="2450"></div>
        <div class="field" style="flex:0 0 110px"><label for="currency">Currency</label><select id="currency" name="currency">${currencyOptions('INR')}</select></div>
        <div class="field"><label for="delivery_date">Delivery date</label><input id="delivery_date" name="delivery_date" type="date"></div>
      </div>
      <button class="btn primary" type="submit">Create draft</button>
    </form>
  </div>
  <p class="small faint">Usually you do not need this page: paste the customer's request into Claude and the order lands here with the spec already written.</p>
</div>`,
  });
}

/* ------------------------------------------------------ customer approval */

export function customerPage({ order, brand, brandSite, secret, justApproved = false, error = '', previewMode = false }) {
  const approved = Boolean(order.approved_at);
  const specCells = [
    ['Piece', order.piece_type],
    ['Materials', order.materials],
    ['Size', order.size],
    ['Quantity', order.quantity > 1 ? String(order.quantity) : '1'],
    ['Delivery', order.delivery_date ? fmtDate(order.delivery_date) : ''],
  ].filter(([, v]) => v && String(v).trim());

  const sections = order.sections
    .map(
      (s) => `<section>
  <h2>${escapeHtml(s.heading)}</h2>
  <div class="body">${renderMarkdown(s.body)}</div>
</section>`
    )
    .join('\n');

  const priceSub = order.deposit
    ? [`${escapeHtml(order.deposit_display)} deposit to start`, order.balance_display ? `${escapeHtml(order.balance_display)} on delivery` : '']
        .filter(Boolean)
        .join(' · ')
    : '';

  const approvalBlock = approved
    ? `<div class="approved-stamp">
  <div class="tag">Approved</div>
  <div class="sig">${escapeHtml(order.approved_by_name)}</div>
  <div class="when">Approved on ${fmtDateTime(order.approved_at)} · version ${order.approved_version} of this order</div>
  ${order.approved_current ? '' : `<div class="when" style="margin-top:8px;color:#7d5d16">The maker has since updated this order. They will confirm the change with you before making it.</div>`}
</div>`
    : previewMode
      ? `<div class="approve-box"><h3>Approve this order</h3><p style="margin:0">In preview the button is disabled. On the live link the customer types their name and approves, and you see the name, the time and the version.</p></div>`
      : `<div class="approve-box">
  <h3>Approve this order</h3>
  <p>Approving confirms the piece, the price and the delivery date above. We save your name, the time, and this exact version of the order — version ${order.version} — so we are both working from the same thing.</p>
  ${error ? `<div class="banner err">${escapeHtml(error)}</div>` : ''}
  <form method="post" action="/o/${encodeURIComponent(secret)}/approve">
    <div class="field">
      <label for="name">Your name</label>
      <input id="name" name="name" type="text" placeholder="Your full name" autocomplete="name" required>
    </div>
    <button class="btn accent" type="submit">Approve this order</button>
  </form>
  <p class="fine">Something to change first? Message us before approving — nothing is made until you do.</p>
</div>`;

  return layout({
    title: `${order.piece_name || order.piece_type || 'Custom order'} — ${brand}`,
    user: null,
    bodyClass: 'doc-page',
    bare: true,
    body: `<div class="doc">
  <div class="doc-head">
    <div class="doc-kicker"><span>${escapeHtml(brand)}</span><span class="ver">Custom order · v${order.version}</span></div>
    <h1 class="doc-title">${escapeHtml(order.piece_name || order.piece_type || 'Custom order')}</h1>
    ${order.customer_name ? `<div class="doc-for">Made for ${escapeHtml(order.customer_name)}</div>` : ''}
    <div class="doc-meta">
      ${order.customer_contact ? `<span>Contact <strong>${escapeHtml(order.customer_contact)}</strong></span>` : ''}
      <span>Order <strong>${escapeHtml(order.id)}</strong></span>
      <span>Issued <strong>${shortDate((order.published_at || order.created_at || '').slice(0, 10))}</strong></span>
    </div>
  </div>

  ${specCells.length ? `<div class="spec-list">${specCells.map(([k, v]) => `<div class="row"><span class="k">${escapeHtml(k)}</span><span class="v">${escapeHtml(v)}</span></div>`).join('')}</div>` : ''}

  ${sections || '<section><div class="body muted">The spec is still being written.</div></section>'}

  <div class="price-panel">
    <div>
      <div class="label">Price</div>
      <div class="amount">${escapeHtml(order.price_display)}</div>
    </div>
    ${priceSub ? `<div class="sub" style="text-align:right;max-width:260px">${priceSub}</div>` : ''}
  </div>

  ${approvalBlock}

  <div class="doc-foot">
    <span>${escapeHtml(brand)}${brandSite ? ' · ' + escapeHtml(brandSite) : ''}</span>
    <span class="no-print">${escapeHtml(order.id)}</span>
  </div>
</div>`,
  });
}

export function closedPage({ reason = 'not_found' }) {
  const copy =
    reason === 'not_published'
      ? ['This order link is closed', 'The maker has not published this order yet, or has taken the link down. Ask them for a fresh one.']
      : ['Link not found', 'This link does not match any order. Check that you copied all of it, or ask the maker to resend.'];
  return layout({
    title: 'MakerDesk',
    user: null,
    bare: true,
    bodyClass: 'doc-page',
    body: `<div class="doc" style="margin-top:60px;text-align:center">
  <div class="doc-kicker" style="justify-content:center"><span>MakerDesk</span></div>
  <h1 class="doc-title" style="font-size:24px">${copy[0]}</h1>
  <p class="muted">${copy[1]}</p>
</div>`,
  });
}

export function errorPage({ status, message }) {
  return layout({
    title: `${status} — MakerDesk`,
    user: null,
    bare: true,
    body: `<div class="wrap narrow" style="padding-top:60px">
  <h1>${status}</h1>
  <p class="muted">${escapeHtml(message || 'Something went wrong.')}</p>
  <p><a class="btn" href="/">Go to MakerDesk</a></p>
</div>`,
  });
}
