// mcp.js - the Model Context Protocol surface. JSON-RPC 2.0 over Streamable HTTP.
// This is how Claude reaches the app. There is no model call in here: every tool is plain CRUD.
import crypto from 'node:crypto';
import * as store from './store.js';

export const SERVER_INFO = { name: 'makerdesk', version: '1.0.0', title: 'MakerDesk' };

export const INSTRUCTIONS = `MakerDesk is a custom-order desk for a handmade accessories business (charm bracelets, phone charms, keychains). It turns a customer's messy message into a written spec, a price and a delivery date, and gets it approved on a live page.

Flow:
1. Read the customer's request. Ask the user for anything genuinely missing (size, delivery date, price). Do not invent a price: if you have no number, ask.
2. Call create_order with the piece, the customer, materials and finish, size, quantity, currency, price (major units: 2450 means 2,450), deposit if any, delivery date (YYYY-MM-DD) and the written spec as sections of {heading, body}. Write 3-5 short sections, for example "The piece", "Materials and finish", "Making and delivery", "Care", "What is included". Write plainly, in the maker's voice, for a customer — not marketing filler.
3. Call publish_order with the returned id. It returns the customer's approval link. Give that link to the user to send on WhatsApp.
4. Use add_section / update_section / delete_section / update_order when the user asks for changes. Use get_order_status to report whether the customer opened the link or approved it, and which version they approved.

Rules that matter:
- price, deposit and currency are the customer's money. Never round or change them without being asked.
- Changing a published order creates a new version. An approval names the version the customer actually saw, so after an edit, tell the user the customer needs to approve the new version.
- maker_notes are private to the maker and never appear on the customer's page.
- Only get_order_status reports an approval. Never state that a customer approved unless it says so.`;

const CURRENCY_ENUM = store.CURRENCIES;
const S = (description, extra = {}) => ({ type: 'string', description, ...extra });

export const TOOLS = [
  {
    name: 'create_order',
    title: 'Create a custom order',
    description:
      'Create a DRAFT custom order with the piece details, money, delivery date and written spec. Returns the order id and the owner editor link. The customer link only exists after publish_order.',
    inputSchema: {
      type: 'object',
      properties: {
        customer_name: S('Customer name, e.g. "Priya Nair".'),
        customer_contact: S('How to reach the customer, e.g. "+91 98450 12345 (WhatsApp)".'),
        piece_name: S('Short name for the piece, e.g. "Midnight Garden charm bracelet". Shown as the headline.'),
        piece_type: S('Type of piece: charm bracelet, phone charm, keychain, anklet, earrings, necklace.'),
        materials: S('Materials and finish, e.g. "Rose quartz, 18k gold-plated brass, lobster clasp".'),
        size: S('Size or dimensions, e.g. "16 cm + 3 cm extender".'),
        quantity: { type: 'integer', description: 'How many pieces. Default 1.' },
        currency: { type: 'string', enum: CURRENCY_ENUM, description: 'ISO currency code. Defaults to INR.' },
        price: { type: 'number', description: 'Total price in major units: 2450 means 2,450. Decimals allowed.' },
        deposit: { type: 'number', description: 'Deposit to start, in major units. Omit or 0 for none.' },
        delivery_date: S('Promised delivery date as YYYY-MM-DD, e.g. "2027-01-12".'),
        maker_notes: S('Private notes for the maker. Never shown to the customer.'),
        sections: {
          type: 'array',
          description: 'The written spec the customer reads, in order.',
          items: {
            type: 'object',
            properties: { heading: S('Section heading, e.g. "Materials and finish".'), body: S('Section text. Blank lines separate paragraphs; "- " starts a bullet.') },
            required: ['heading', 'body'],
          },
        },
      },
      required: ['customer_name', 'piece_type'],
    },
    annotations: { title: 'Create a custom order', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'add_section',
    title: 'Add a spec section',
    description: 'Add one section to the written spec on an existing order. Appends at the end unless position is given (0-based).',
    inputSchema: {
      type: 'object',
      properties: {
        order_id: S('Order id returned by create_order.'),
        heading: S('Section heading.'),
        body: S('Section text.'),
        position: { type: 'integer', description: '0-based index to insert at. Omit to append.' },
      },
      required: ['order_id', 'heading', 'body'],
    },
    annotations: { title: 'Add a section', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'update_section',
    title: 'Rewrite a spec section',
    description: 'Replace the heading and/or body of one section. Identify it by section_id, by its current heading, or by its 1-based index.',
    inputSchema: {
      type: 'object',
      properties: {
        order_id: S('Order id.'),
        section_id: S('Section id, if you have it.'),
        heading_match: S('Current heading text, used to find the section when section_id is unknown.'),
        index: { type: 'integer', description: '1-based position, used when neither id nor heading is given.' },
        heading: S('New heading. Omit to keep the current one.'),
        body: S('New body. Omit to keep the current one.'),
        position: { type: 'integer', description: 'Optional new 0-based position, to move the section.' },
      },
      required: ['order_id'],
    },
    annotations: { title: 'Rewrite a section', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'delete_section',
    title: 'Delete a spec section',
    description: 'Remove one section from an order.',
    inputSchema: {
      type: 'object',
      properties: { order_id: S('Order id.'), section_id: S('Section id.'), heading_match: S('Current heading text, if the id is unknown.') },
      required: ['order_id'],
    },
    annotations: { title: 'Delete a section', readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'update_order',
    title: 'Update an order',
    description: 'Change the customer, the piece details, the price, the deposit, the delivery date, the private notes, or the status (draft / published).',
    inputSchema: {
      type: 'object',
      properties: {
        order_id: S('Order id.'),
        customer_name: S('New customer name.'),
        customer_contact: S('New customer contact.'),
        piece_name: S('New piece name.'),
        piece_type: S('New piece type.'),
        materials: S('New materials and finish.'),
        size: S('New size or dimensions.'),
        quantity: { type: 'integer', description: 'New quantity.' },
        currency: { type: 'string', enum: CURRENCY_ENUM, description: 'New ISO currency code.' },
        price: { type: 'number', description: 'New price in major units.' },
        deposit: { type: 'number', description: 'New deposit in major units. 0 removes it.' },
        delivery_date: S('New delivery date as YYYY-MM-DD.'),
        maker_notes: S('New private maker notes.'),
        status: { type: 'string', enum: ['draft', 'published'], description: 'published makes the customer link live; draft closes it.' },
      },
      required: ['order_id'],
    },
    annotations: { title: 'Update an order', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'publish_order',
    title: 'Publish an order',
    description: 'Make the order live and return the customer approval link. Safe to call again: it returns the same link.',
    inputSchema: { type: 'object', properties: { order_id: S('Order id.') }, required: ['order_id'] },
    annotations: { title: 'Publish an order', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'get_order',
    title: 'Read an order',
    description: 'Read one order in full: piece details, money, delivery date, spec sections with their ids, private notes, links, opens and approval.',
    inputSchema: { type: 'object', properties: { order_id: S('Order id.') }, required: ['order_id'] },
    annotations: { title: 'Read an order', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'get_order_status',
    title: 'Check an order',
    description: 'Status only: draft or live, current version, how many times the customer opened it and when, and whether they approved it (who, when, which version).',
    inputSchema: { type: 'object', properties: { order_id: S('Order id.') }, required: ['order_id'] },
    annotations: { title: 'Check an order', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'list_orders',
    title: 'List orders',
    description: 'List the custom orders in this workspace, newest first, with price, delivery date, status, opens and approval.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['draft', 'published'], description: 'Filter by status.' },
        limit: { type: 'integer', description: 'Max rows, default 20.' },
      },
    },
    annotations: { title: 'List orders', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
];

/* --------------------------------------------------------------- helpers */

function links(base, o) {
  return { editor: `${base}/app/o/${o.id}`, approval: o.status === 'published' ? `${base}/o/${o.secret}` : null };
}

function moneyLine(o) {
  const price = o.price_display || store.formatMoney(o.currency, o.price_minor || 0);
  if (!o.deposit_display && !o.deposit_minor) return price;
  return `${price} (deposit ${o.deposit_display || store.formatMoney(o.currency, o.deposit_minor)})`;
}

function textResult(text, structured) {
  return { content: [{ type: 'text', text }], structuredContent: structured, isError: false };
}

function errorResult(text) {
  return { content: [{ type: 'text', text }], isError: true };
}

async function requireOrder(ctx, id) {
  const o = await store.getOrder(String(id || ''));
  if (!o) return { error: `No order with id "${id}". Call list_orders to see the ids.` };
  if (o.owner_id !== ctx.user.id) return { error: `Order "${id}" is not in this workspace.` };
  return { order: o };
}

async function resolveSection(orderId, args) {
  if (args.section_id) {
    const s = await store.getSection(String(args.section_id));
    if (s && s.order_id === orderId) return { section: s };
    return { error: `No section "${args.section_id}" on this order.` };
  }
  if (args.heading_match) {
    const s = await store.findSectionByHeading(orderId, args.heading_match);
    if (s) return { section: s };
    return { error: `No section headed "${args.heading_match}" on this order.` };
  }
  if (Number.isInteger(args.index)) {
    const list = (await store.serializeOrder(await store.getOrder(orderId))).sections;
    const s = list[args.index - 1];
    if (s) return { section: s };
    return { error: `No section at index ${args.index}. The order has ${list.length} section(s).` };
  }
  return { error: 'Give section_id, heading_match, or index so I know which section to change.' };
}

function sectionList(o) {
  return o.sections.map((s, i) => `${i + 1}. ${s.heading} (${s.id})`).join('\n');
}

/* ----------------------------------------------------------- tool calls */

const handlers = {
  async create_order(ctx, args) {
    const customerName = String(args.customer_name || '').trim();
    const pieceType = String(args.piece_type || '').trim();
    if (!customerName) return errorResult('customer_name is required.');
    if (!pieceType) return errorResult('piece_type is required (charm bracelet, phone charm, keychain, …).');

    const currency = String(args.currency || 'INR').toUpperCase();
    if (!store.CURRENCIES.includes(currency)) return errorResult(`Unsupported currency "${currency}". Use one of: ${store.CURRENCIES.join(', ')}.`);

    let priceMinor = 0;
    if (args.price !== undefined && args.price !== null) {
      const parsed = store.parseMoneyToMinor(args.price);
      if (parsed === null) return errorResult('price must be a non-negative number in major units, e.g. 2450 or 2450.50.');
      priceMinor = parsed;
    }
    let depositMinor = 0;
    if (args.deposit !== undefined && args.deposit !== null) {
      const parsed = store.parseMoneyToMinor(args.deposit);
      if (parsed === null) return errorResult('deposit must be a non-negative number in major units.');
      depositMinor = parsed;
    }
    if (depositMinor > priceMinor) return errorResult(`deposit (${store.formatMoney(currency, depositMinor)}) is larger than price (${store.formatMoney(currency, priceMinor)}).`);

    let deliveryDate = '';
    if (args.delivery_date) {
      const parsed = store.parseDate(args.delivery_date);
      if (!parsed) return errorResult('delivery_date must be a date like "2027-01-12".');
      deliveryDate = parsed;
    }

    const sections = Array.isArray(args.sections) ? args.sections : [];
    for (const [i, s] of sections.entries()) {
      if (!s || typeof s !== 'object') return errorResult(`sections[${i}] must be an object with heading and body.`);
      if (!String(s.heading || '').trim()) return errorResult(`sections[${i}].heading is required.`);
    }

    const o = await store.createOrder({
      ownerId: ctx.user.id,
      pieceName: args.piece_name,
      pieceType,
      customerName,
      customerContact: args.customer_contact,
      materials: args.materials,
      size: args.size,
      quantity: args.quantity,
      currency,
      priceMinor,
      depositMinor,
      deliveryDate,
      makerNotes: args.maker_notes,
      sections: sections.map((s) => ({ heading: s.heading, body: s.body })),
    });
    const out = await store.serializeOrder(o);
    const url = links(ctx.baseUrl, o);
    const gaps = [];
    if (!out.price) gaps.push('no price yet');
    if (!out.delivery_date) gaps.push('no delivery date yet');
    if (!out.sections.length) gaps.push('no spec sections yet');
    return textResult(
      `Created draft ${o.id}: ${out.piece_name || out.piece_type} for ${out.customer_name} — ${moneyLine(out)}, ${out.sections.length} section(s).\n` +
        (out.delivery_date ? `Delivery: ${out.delivery_date}\n` : '') +
        `Editor: ${url.editor}\n` +
        (gaps.length ? `Still missing: ${gaps.join(', ')}.\n` : '') +
        `Status: draft — call publish_order with id ${o.id} to get the customer's approval link.`,
      { order: out, links: url }
    );
  },

  async add_section(ctx, args) {
    const found = await requireOrder(ctx, args.order_id);
    if (found.error) return errorResult(found.error);
    if (!String(args.heading || '').trim()) return errorResult('heading is required.');
    const s = await store.addSection(found.order.id, { heading: args.heading, body: args.body || '', position: args.position });
    const fresh = await store.getOrder(found.order.id);
    const out = await store.serializeOrder(fresh);
    return textResult(
      `Added "${s.heading}" (${s.id}) at position ${s.position + 1} of ${out.sections.length}.` +
        (fresh.status === 'published' ? ` The order is live, so this is now version ${out.version}.` : '') +
        `\n\n${sectionList(out)}`,
      { section: s, order: out, links: links(ctx.baseUrl, fresh) }
    );
  },

  async update_section(ctx, args) {
    const found = await requireOrder(ctx, args.order_id);
    if (found.error) return errorResult(found.error);
    const target = await resolveSection(found.order.id, args);
    if (target.error) return errorResult(target.error);
    if (args.heading === undefined && args.body === undefined && !Number.isInteger(args.position)) {
      return errorResult('Give a new heading, a new body, or a position.');
    }
    const s = await store.updateSection(target.section.id, { heading: args.heading, body: args.body, position: args.position });
    const fresh = await store.getOrder(found.order.id);
    const out = await store.serializeOrder(fresh);
    return textResult(
      `Updated "${s.heading}" (${s.id}).` + (fresh.status === 'published' ? ` The order is live, so this is now version ${out.version}.` : '') + `\n\n${sectionList(out)}`,
      { section: s, order: out, links: links(ctx.baseUrl, fresh) }
    );
  },

  async delete_section(ctx, args) {
    const found = await requireOrder(ctx, args.order_id);
    if (found.error) return errorResult(found.error);
    const target = await resolveSection(found.order.id, args);
    if (target.error) return errorResult(target.error);
    await store.deleteSection(target.section.id, 'claude');
    const fresh = await store.getOrder(found.order.id);
    const out = await store.serializeOrder(fresh);
    return textResult(`Deleted "${target.section.heading}". ${out.sections.length} section(s) left.\n\n${sectionList(out) || '(no sections)'}`, {
      deleted_section_id: target.section.id,
      order: out,
      links: links(ctx.baseUrl, fresh),
    });
  },

  async update_order(ctx, args) {
    const found = await requireOrder(ctx, args.order_id);
    if (found.error) return errorResult(found.error);
    const patch = {};
    for (const key of ['customer_name', 'customer_contact', 'piece_name', 'piece_type', 'materials', 'size', 'quantity', 'maker_notes', 'delivery_date', 'currency']) {
      if (args[key] !== undefined) patch[key] = args[key];
    }
    if (args.delivery_date !== undefined) {
      const parsed = store.parseDate(args.delivery_date);
      if (!parsed) return errorResult('delivery_date must be a date like "2027-01-12".');
      patch.delivery_date = parsed;
    }
    if (args.currency !== undefined) {
      const c = String(args.currency).toUpperCase();
      if (!store.CURRENCIES.includes(c)) return errorResult(`Unsupported currency "${args.currency}".`);
      patch.currency = c;
    }
    if (args.price !== undefined) {
      const parsed = store.parseMoneyToMinor(args.price);
      if (parsed === null) return errorResult('price must be a non-negative number in major units.');
      patch.price_minor = parsed;
    }
    if (args.deposit !== undefined) {
      const parsed = store.parseMoneyToMinor(args.deposit);
      if (parsed === null) return errorResult('deposit must be a non-negative number in major units.');
      patch.deposit_minor = parsed;
    }
    if (args.status !== undefined) patch.status = args.status;
    if (!Object.keys(patch).length) return errorResult('Nothing to change: pass customer_name, piece_name, price, delivery_date, status, or another order field.');

    let o = await store.updateOrder(found.order.id, patch, 'claude');
    if (patch.status === 'published') o = await store.publishOrder(o.id, 'claude');
    if (patch.status === 'draft') o = await store.unpublishOrder(o.id, 'claude');
    const out = await store.serializeOrder(o);
    const url = links(ctx.baseUrl, o);
    const approvalNote = out.approved_at && !out.approved_current ? `\nThe customer approved version ${out.approved_version}; the order is now version ${out.version}, so they need to approve again.` : '';
    return textResult(
      `Updated ${o.id}: ${out.piece_name || out.piece_type} for ${out.customer_name} — ${moneyLine(out)}, ${out.status}, version ${out.version}.` +
        (url.approval ? `\nApproval link: ${url.approval}` : '') +
        `\nEditor: ${url.editor}` +
        approvalNote,
      { order: out, links: url }
    );
  },

  async publish_order(ctx, args) {
    const found = await requireOrder(ctx, args.order_id);
    if (found.error) return errorResult(found.error);
    const wasPublished = found.order.status === 'published';
    const o = await store.publishOrder(found.order.id, 'claude');
    const out = await store.serializeOrder(o);
    const url = links(ctx.baseUrl, o);
    const warnings = [];
    if (!out.sections.length) warnings.push('it has no spec sections, so the customer would read an empty page');
    if (!out.price) warnings.push('the price is 0');
    if (!out.delivery_date) warnings.push('there is no delivery date');
    return textResult(
      `${wasPublished ? 'Already live' : 'Published'}: ${out.piece_name || out.piece_type} for ${out.customer_name} — ${moneyLine(out)}, version ${out.version}.\n` +
        `Customer approval link: ${url.approval}\nOwner editor: ${url.editor}\n` +
        (warnings.length ? `\nCheck before you send: ${warnings.join('; ')}.\n` : '') +
        `The link records every open and the approval, with the version the customer saw. Use get_order_status to check it.`,
      { order: out, links: url }
    );
  },

  async get_order(ctx, args) {
    const found = await requireOrder(ctx, args.order_id);
    if (found.error) return errorResult(found.error);
    const out = await store.serializeOrder(found.order);
    const url = links(ctx.baseUrl, found.order);
    const body = out.sections.map((s, i) => `${i + 1}. ${s.heading} (${s.id})\n${s.body}`).join('\n\n');
    return textResult(
      `${out.piece_name || out.piece_type} for ${out.customer_name} — ${moneyLine(out)} — ${out.status} — version ${out.version}\n` +
        `Piece: ${out.piece_type}${out.size ? `, ${out.size}` : ''}${out.quantity > 1 ? `, qty ${out.quantity}` : ''}${out.materials ? ` — ${out.materials}` : ''}\n` +
        `Delivery: ${out.delivery_date || 'not set'}\nContact: ${out.customer_contact || 'not set'}\n` +
        `Opens: ${out.views.count}${out.views.last_view_at ? ` (last ${out.views.last_view_at})` : ''}\n` +
        (out.approved_at ? `APPROVED by ${out.approved_by_name} on ${out.approved_at}, version ${out.approved_version}${out.approved_current ? '' : ' — order edited since'}\n` : 'Not approved yet.\n') +
        `Approval link: ${url.approval || '(not published)'}\nEditor: ${url.editor}\n` +
        (out.maker_notes ? `\nPrivate maker notes: ${out.maker_notes}\n` : '') +
        `\n${body || '(no sections)'}`,
      { order: out, links: url }
    );
  },

  async get_order_status(ctx, args) {
    const found = await requireOrder(ctx, args.order_id);
    if (found.error) return errorResult(found.error);
    const out = await store.serializeOrder(found.order, { withSections: false });
    const url = links(ctx.baseUrl, found.order);
    const events = await store.listEvents(found.order.id, 10);
    const status = {
      id: out.id,
      piece_name: out.piece_name,
      piece_type: out.piece_type,
      customer_name: out.customer_name,
      status: out.status,
      version: out.version,
      price: out.price,
      currency: out.currency,
      price_display: out.price_display,
      deposit_display: out.deposit_display,
      delivery_date: out.delivery_date,
      published_at: out.published_at,
      views: out.views,
      approved: Boolean(out.approved_at),
      approved_by_name: out.approved_by_name,
      approved_at: out.approved_at,
      approved_version: out.approved_version,
      approved_current: out.approved_current,
      approval_url: url.approval,
      editor_url: url.editor,
      recent_activity: events,
    };
    const lines = [
      `${out.piece_name || out.piece_type} for ${out.customer_name} — ${moneyLine(out)} — ${out.status} — version ${out.version}`,
      `Delivery: ${out.delivery_date || 'not set'}`,
      `Opens: ${out.views.count}${out.views.first_view_at ? `, first ${out.views.first_view_at}` : ''}${out.views.last_view_at ? `, last ${out.views.last_view_at}` : ''}`,
      out.approved_at
        ? `Approved by ${out.approved_by_name} on ${out.approved_at}, version ${out.approved_version}` +
          (out.approved_current ? '.' : ` — but the order is now version ${out.version}, so the approval is out of date and the customer needs to approve again.`)
        : 'Not approved yet.',
      url.approval ? `Approval link: ${url.approval}` : 'No approval link: the order is a draft.',
      `Editor: ${url.editor}`,
    ];
    return textResult(lines.join('\n'), status);
  },

  async list_orders(ctx, args) {
    const limit = Number.isInteger(args.limit) ? Math.min(Math.max(args.limit, 1), 100) : 20;
    const rows = await store.listOrders(ctx.user.id, { status: args.status, limit });
    if (!rows.length) return textResult('No custom orders yet. Create one with create_order.', { orders: [], count: 0 });
    const lines = rows.map(
      (o) =>
        `${o.id} · ${o.piece_name || o.piece_type} · ${o.customer_name} · ${o.price_display} · due ${o.delivery_date || '—'} · ${o.status} v${o.version} · ${o.views.count} open(s)` +
        (o.approved_at ? ` · APPROVED by ${o.approved_by_name} (v${o.approved_version}${o.approved_current ? '' : ', edited since'})` : '')
    );
    const withLinks = [];
    for (const o of rows) {
      const raw = await store.getOrder(o.id);
      withLinks.push({ ...o, approval_url: raw && raw.status === 'published' ? `${ctx.baseUrl}/o/${raw.secret}` : null });
    }
    return textResult(`${rows.length} order(s):\n` + lines.join('\n'), { count: rows.length, orders: withLinks });
  },
};

/* --------------------------------------------------------- JSON-RPC core */

export async function callTool(name, args, ctx) {
  const handler = handlers[name];
  if (!handler) return errorResult(`Unknown tool "${name}". Available: ${TOOLS.map((t) => t.name).join(', ')}.`);
  try {
    return await handler(ctx, args && typeof args === 'object' ? args : {});
  } catch (e) {
    return errorResult(`Tool "${name}" failed: ${e.message}`);
  }
}

const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

export async function handleMessage(msg, ctx) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
    return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
  }
  const { id, method, params } = msg;
  const isNotification = id === undefined || id === null;

  const reply = (result) => ({ jsonrpc: '2.0', id, result });
  const fail = (code, message, data) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message, ...(data ? { data } : {}) } });

  if (!method || typeof method !== 'string') return isNotification ? null : fail(-32600, 'Invalid Request: method missing');

  switch (method) {
    case 'initialize': {
      const requested = params?.protocolVersion;
      return reply({
        protocolVersion: PROTOCOL_VERSIONS.includes(requested) ? requested : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
    }
    case 'notifications/initialized':
    case 'notifications/cancelled':
    case 'notifications/roots/list_changed':
      return null;
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: TOOLS });
    case 'tools/call': {
      const name = params?.name;
      if (!name) return fail(-32602, 'Invalid params: tools/call needs a tool name');
      return reply(await callTool(name, params?.arguments, ctx));
    }
    case 'resources/list':
      return reply({ resources: [] });
    case 'prompts/list':
      return reply({ prompts: [] });
    default:
      return isNotification ? null : fail(-32601, `Method not found: ${method}`);
  }
}

export function sessionId() {
  return crypto.randomUUID();
}
