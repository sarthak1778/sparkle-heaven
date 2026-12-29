// scripts/seed-demo.mjs - optional: creates three sample Sparkle Heaven orders through the MCP endpoint.
// Useful for local demos and screenshots. Nothing here is used by the app at runtime.
// Usage: MD_BASE=http://localhost:8787 MD_KEY=<api key> node scripts/seed-demo.mjs
import fs from 'node:fs';
import path from 'node:path';

const BASE = (process.env.MD_BASE || 'http://localhost:8787').replace(/\/+$/, '');
const KEY = process.env.MD_KEY || (fs.existsSync(path.join(process.cwd(), 'data', 'mcp_token')) ? fs.readFileSync(path.join(process.cwd(), 'data', 'mcp_token'), 'utf8').trim() : '');

let id = 0;
async function call(name, args) {
  const res = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${KEY}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } }),
  });
  const json = await res.json();
  if (json.error) throw new Error(JSON.stringify(json.error));
  return json.result.structuredContent;
}

const orders = [
  {
    customer_name: 'Priya Nair',
    customer_contact: '+91 98450 12345 (WhatsApp)',
    piece_name: 'Midnight Garden charm bracelet',
    piece_type: 'Charm bracelet',
    materials: 'Rose quartz, freshwater pearl, 18k gold-plated brass, lobster clasp',
    size: '16 cm + 3 cm extender',
    currency: 'INR',
    price: 2450,
    deposit: 1000,
    delivery_date: '2027-01-12',
    maker_notes: 'Supplier: Meenakari House, Jaipur. Two 2 mm spacer beads either side of the rose quartz. Check clasp tension before packing.',
    sections: [
      { heading: 'The piece', body: 'One handmade charm bracelet in Priya\u2019s size. Nine charms on a gold-plated chain: a rose quartz drop in the centre, freshwater pearls either side, two small gold leaves.\n\nEvery piece is strung by hand, so the spacing on yours will be close to the photograph but never identical.' },
      { heading: 'Materials and finish', body: '- Rose quartz, 10 mm drop, natural stone\n- Freshwater pearls, 6 mm\n- 18k gold-plated brass chain, charms and lobster clasp\n- Nylon-coated steel beading wire, doubled\n\nThe plating is 3 microns. It will not flake, but take it off before swimming.' },
      { heading: 'Making and delivery', body: 'Made to order in 6 to 8 working days, then packed in a cotton pouch inside a rigid box.\n\nDelivery by **12 January 2027**. Shipping is included. You get a tracking link the day it leaves the studio.' },
      { heading: 'Care', body: 'Keep it away from perfume, chlorine and hot water. Wipe with a dry soft cloth and store it in the pouch it arrives in.' },
    ],
  },
  {
    customer_name: 'Ananya Rao',
    customer_contact: '@ananya.rao on Instagram',
    piece_name: 'Celestial phone charm',
    piece_type: 'Phone charm',
    materials: 'Moonstone chips, gold-filled wire, glass seed beads, wrist strap',
    size: '11 cm drop',
    currency: 'INR',
    price: 890,
    delivery_date: '2027-01-05',
    maker_notes: 'Moonstone lot B is paler than the photo; pick the three chips with the most blue flash. Strap needs the stronger crimp.',
    sections: [
      { heading: 'The piece', body: 'A short phone charm on a gold-filled strap: three moonstone chips, a small star and a run of glass seed beads in warm gold.\n\nIt hangs about 11 cm, so it clears the camera bump on most phones.' },
      { heading: 'Materials', body: '- Moonstone chips, 6 to 8 mm\n- Gold-filled wire and findings (not plated)\n- Japanese glass seed beads\n- Reinforced wrist strap with a crimp bead' },
      { heading: 'Making and delivery', body: 'Ready in 4 to 5 working days. Delivery by **5 January 2027**, shipping included.' },
    ],
  },
  {
    customer_name: 'Rahul Menon',
    customer_contact: '+91 90080 44321 (WhatsApp)',
    piece_name: 'Initial keychain, brushed brass',
    piece_type: 'Keychain',
    materials: 'Brushed brass disc, leather loop, steel split ring',
    size: '3.5 cm disc',
    currency: 'INR',
    price: 650,
    delivery_date: '2027-01-20',
    maker_notes: 'Letter R, serif. Ask which leather colour before cutting.',
    sections: [
      { heading: 'The piece', body: 'A brushed brass disc with the initial **R** stamped by hand, on a tan leather loop with a steel split ring.' },
      { heading: 'Materials', body: '- 1.2 mm brushed brass disc, 3.5 cm\n- Vegetable-tanned leather loop, 2 mm\n- Stainless steel split ring' },
    ],
  },
];

const out = [];
for (const [i, o] of orders.entries()) {
  const created = await call('create_order', o);
  const orderId = created.order.id;
  if (i < 2) {
    const published = await call('publish_order', { order_id: orderId });
    const approval = published.links.approval;
    // The customer opens the link; the first one approves it, the second leaves it open.
    await fetch(approval, { headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1' } });
    let approved = false;
    if (i === 0) {
      const res = await fetch(`${approval}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1' },
        body: new URLSearchParams({ name: o.customer_name }),
        redirect: 'manual',
      });
      approved = res.status === 303;
    }
    out.push({ order: orderId, approval, status: 'published', approved });
  } else {
    out.push({ order: orderId, approval: null, status: 'draft', approved: false });
  }
}
console.log(JSON.stringify(out, null, 2));
