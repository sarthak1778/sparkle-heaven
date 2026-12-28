// Public MCP server (Streamable HTTP, stateless) for Sparkle Heaven.
// Read-only: it uses the same public data as the website and never writes orders.

// The site's settings and fallback catalogue are browser scripts that set window.*
globalThis.window = globalThis.window || {};
require("../assets/js/config.js");
require("../assets/js/products.js");
const CFG = globalThis.window.SHOP_CONFIG;
const FALLBACK = globalThis.window.PRODUCTS;

const SITE = "https://sparkle-heaven-site.vercel.app/";
const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];

async function catalogue() {
  try {
    const { url, anonKey } = CFG.supabase;
    const res = await fetch(`${url}/rest/v1/products?select=*&order=sort_order.asc`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      signal: AbortSignal.timeout(5000)
    });
    if (res.ok) {
      const rows = (await res.json()).filter((r) => r.availability !== "hidden");
      if (rows.length) return { live: true, items: rows };
    }
  } catch (_) { /* fall back to the checked-in catalogue */ }
  return { live: false, items: FALLBACK };
}

function availability(p, live) {
  if (!live) return "Confirm on WhatsApp";
  if (p.availability === "sold_out") return "Sold out";
  if (p.availability === "in_stock") return p.stock > 0 ? "In stock" : "Sold out";
  return "Made to order";
}

function view(p, live) {
  const photo = p.photo_url || (p.photos && "assets/img/" + p.photos[0]);
  return {
    slug: p.slug,
    name: p.name,
    category: p.category,
    price_inr: p.price == null ? null : Number(p.price),
    price_note: p.price == null ? "Price on WhatsApp" : undefined,
    availability: availability(p, live),
    summary: p.blurb || "",
    colours: p.colours || [],
    url: `${SITE}product.html?p=${encodeURIComponent(p.slug)}`,
    image: photo ? new URL(photo, SITE).href : undefined
  };
}

const text = (s) => ({ type: "string", description: s });
const readOnly = { readOnlyHint: true };

const TOOLS = [
  {
    name: "search_products",
    description: "List or search Sparkle Heaven's handmade jewellery, phone charms and keychains. All filters are optional.",
    inputSchema: {
      type: "object",
      properties: {
        query: text("Words to match, e.g. 'butterfly' or 'pink'"),
        category: text("Bracelets, Phone Charms or Keychains")
      }
    },
    annotations: readOnly
  },
  {
    name: "get_product",
    description: "Full details of one product, by the slug from search_products.",
    inputSchema: { type: "object", properties: { slug: text("Product slug") }, required: ["slug"] },
    annotations: readOnly
  },
  {
    name: "get_shop_info",
    description: "Contact details, policies and how ordering works.",
    inputSchema: { type: "object", properties: {} },
    annotations: readOnly
  },
  {
    name: "create_order_link",
    description: "Prepare a WhatsApp order message as a link. Nothing is ordered or saved until the customer opens it and taps send.",
    inputSchema: {
      type: "object",
      properties: {
        items: {
          type: "array",
          minItems: 1,
          maxItems: 20,
          items: {
            type: "object",
            properties: {
              slug: text("Product slug"),
              quantity: { type: "integer", minimum: 1, maximum: 99 },
              colour: text("Preferred colour")
            },
            required: ["slug"]
          }
        }
      },
      required: ["items"]
    },
    annotations: readOnly
  }
];

async function runTool(name, args) {
  if (name === "get_shop_info") {
    return {
      name: CFG.brand, about: CFG.tagline, city: CFG.city, website: SITE,
      instagram: CFG.instagramUrl, email: CFG.contact.email, phone: CFG.contact.phoneDisplay,
      policies: CFG.policies, ordering: CFG.orderNote
    };
  }

  const { live, items } = await catalogue();
  const note = live ? undefined : "Live shop database unreachable; showing the saved catalogue, which may be out of date.";
  const find = (slug) => {
    const p = items.find((x) => x.slug === slug);
    if (!p) throw new Error(`No product with slug "${slug}". Use search_products to find slugs.`);
    return p;
  };

  if (name === "search_products") {
    const words = String(args.query || "").toLowerCase().split(/\s+/).filter(Boolean);
    const category = String(args.category || "").toLowerCase();
    const products = items
      .filter((p) => !category || String(p.category).toLowerCase() === category)
      .filter((p) => {
        const hay = [p.name, p.category, p.blurb, p.description, ...(p.colours || []), ...(p.details || [])]
          .join(" ").toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .map((p) => view(p, live));
    return { count: products.length, products, note };
  }

  if (name === "get_product") {
    const p = find(args.slug);
    return { ...view(p, live), description: p.description || "", details: p.details || [], instagram: p.instagram, note };
  }

  if (name === "create_order_link") {
    if (!Array.isArray(args.items) || !args.items.length || args.items.length > 20) {
      throw new Error("Give between 1 and 20 items.");
    }
    const lines = args.items.map((item) => {
      const p = find(item.slug);
      if (availability(p, live) === "Sold out") throw new Error(`${p.name} is sold out.`);
      const qty = item.quantity === undefined ? 1 : item.quantity;
      if (!Number.isInteger(qty) || qty < 1 || qty > 99) throw new Error("Quantity must be 1 to 99.");
      const colour = item.colour ? ` (colour: ${String(item.colour).slice(0, 40)})` : "";
      return `- ${qty} x ${p.name}${colour}\n  ${view(p, live).url}`;
    });
    const message = `Hi ${CFG.shortName}! I would like to order:\n${lines.join("\n")}\nPlease confirm the price and delivery charge.`;
    return {
      whatsapp_link: `https://wa.me/${CFG.whatsapp}?text=${encodeURIComponent(message)}`,
      message,
      next_step: "Open the link and tap send. The order is not placed until then.",
      note
    };
  }
}

async function handle(msg) {
  const { id, method, params = {} } = msg || {};
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  const fail = (code, message) => ({ jsonrpc: "2.0", id: id === undefined ? null : id, error: { code, message } });

  if (!msg || msg.jsonrpc !== "2.0" || typeof method !== "string") return fail(-32600, "Invalid request");
  if (id === undefined) return null; // notification

  if (method === "initialize") {
    return ok({
      protocolVersion: VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0],
      capabilities: { tools: {} },
      serverInfo: { name: "sparkle-heaven", version: "1.0.0" }
    });
  }
  if (method === "ping") return ok({});
  if (method === "tools/list") return ok({ tools: TOOLS });
  if (method === "tools/call") {
    if (!TOOLS.some((t) => t.name === params.name)) return fail(-32602, "Unknown tool");
    try {
      const data = await runTool(params.name, params.arguments || {});
      return ok({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }] });
    } catch (e) {
      return ok({ content: [{ type: "text", text: e.message }], isError: true });
    }
  }
  return fail(-32601, "Method not found");
}

module.exports = async function mcp(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Authorization, Mcp-Protocol-Version, Mcp-Session-Id");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(405).end();
  }

  let body;
  try {
    body = typeof req.body === "string" ? JSON.parse(req.body) : req.body; // Vercel's getter throws on bad JSON
  } catch (_) {
    return res.status(400).json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
  }
  if (Array.isArray(body)) {
    return res.status(400).json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Batches are not supported" } });
  }
  const reply = await handle(body);
  return reply ? res.status(200).json(reply) : res.status(202).end();
};
