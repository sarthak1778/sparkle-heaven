# MakerDesk

A custom-order desk for a handmade accessories business. Claude writes the piece spec and the quote; MakerDesk hosts the customer's approval page and keeps the record of who approved which version.

Built for **Sparkle Heaven** — eleven handmade pieces (charm bracelets, phone charms, keychains), made in small numbers, sold through its own site with prices and delivery agreed on WhatsApp. That last part is the problem: a custom order lives in a chat thread, and nobody can prove what was agreed. MakerDesk is the desk behind it.

**There is no AI in this app.** No model, no OpenAI/Anthropic key, no inference call anywhere. Claude does the thinking and the writing, on the customer's own Claude plan. MakerDesk does what Claude cannot: stay online, serve the customer, and hold the proof.

---

## How it works

1. A customer messages on WhatsApp: *"can you make the midnight bracelet with rose quartz, 16 cm, by the 12th?"*
2. The seller pastes that into Claude. Claude writes the spec and the quote and pushes it into MakerDesk over MCP.
3. The order lands as a **draft**: piece type, materials and finish, size, quantity, price, deposit, delivery date, the written spec, and private maker notes.
4. The seller opens the app, fixes anything, and publishes.
5. The customer gets one link: the piece, the price and the delivery date on a single page, with an **Approve this order** button.
6. Approving records the customer's name, the time, and **the exact version** they approved. Editing the order afterwards creates a new version, and the app says the approval is now out of date.

## What is in it

| Piece | What it does |
| --- | --- |
| `/o/<secret>` | Customer approval page: spec, price, deposit, delivery date, approve control, view tracking. Unguessable link, no login. |
| `/app` | Owner area behind a login: orders list with opens and approvals, edit everything, publish/unpublish, activity log. |
| `/mcp` | MCP server over Streamable HTTP (JSON-RPC 2.0) with a bearer API key. This is how Claude writes orders. |
| Storage | Postgres in production (Supabase), SQLite on a laptop. Same SQL, same interface, chosen by environment. |

### MCP tools

| Tool | Purpose |
| --- | --- |
| `create_order` | Create a draft with the piece, the customer, money, delivery date, spec sections and private notes. |
| `add_section` | Append or insert a spec section. |
| `update_section` | Rewrite a section by id, by heading, or by index. |
| `delete_section` | Remove a section. |
| `update_order` | Change customer, piece, price, deposit, delivery date, notes, or status. |
| `publish_order` | Make it live and return the customer approval link. |
| `get_order` | Read the whole order, with section ids. |
| `get_order_status` | Draft or live, version, opens, approval (who, when, which version). |
| `list_orders` | List the shop's orders. |

---

## Run it locally

Needs **Node 22.5 or newer** for the built-in SQLite. One dependency (`pg`) is only loaded when a Postgres
connection is configured; locally there is nothing to install and nothing to configure.

```bash
node server.js
```

```
──────────────────────────────────────────────────────────────────
MakerDesk  v1.0.0  — custom orders, no AI inside
App       http://localhost:8787
MCP       http://localhost:8787/mcp   (Streamable HTTP, JSON-RPC 2.0)
API key   md_xxxxxxxxxxxxxxxxxxxxxxxx
──────────────────────────────────────────────────────────────────
```

It creates `data/makerdesk.db` on first run and seeds one login.

### Test login

| | |
| --- | --- |
| URL | `/login` (or `/` → Sign in) |
| Email | `demo@makerdesk.app` |
| Password | `makerdemo2026` |

The seeded account is the Sparkle Heaven shop. Change the brand name, website and your name on the dashboard; they appear on every approval page.

### The API key

Locally, the app writes an API key to `data/mcp_token` on first boot and prints it; it stays the same across restarts. In production there is no disk to write to, so set `MCP_TOKEN` in the environment instead.

### Optional: sample orders

```bash
node scripts/seed-demo.mjs
```

Creates three Sparkle Heaven orders through the MCP endpoint (one approved by the customer, one live and unopened, one draft). Handy for a local look-around. Nothing in the app depends on it.

### Storage backends

| Environment | Backend | How |
| --- | --- | --- |
| Laptop | SQLite file | default, no configuration |
| Production | Postgres | set `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE` |
| Tests | Postgres in WASM | `DB_DRIVER=pglite` (dev dependency) |

The schema is created on first request in both backends. `src/schema-postgres.sql` is the Postgres DDL;
the SQLite driver carries the same tables in code.

---

## Connect it to Claude

Works on a **free** Claude plan: custom connectors are available on Free (one connector per account), with the API key sent as `Authorization: Bearer`.

Two things Claude requires, and both are about the deployment, not the code:

- the URL must be **HTTPS on port 443** (`https://<app>.vercel.app/mcp` is fine; `http://localhost:8787/mcp` is not);
- Claude connects **from Anthropic's cloud**, so the server must be reachable on the public internet. A local `localhost` server will never connect, even from the same machine.

Steps, on the deployed URL:

1. Open **claude.ai → Settings → Connectors**.
2. Click **Add**, then **Add custom connector**.
3. **Remote MCP server URL:** `https://<your-app>.vercel.app/mcp` — exactly that, including `/mcp`. Click **Continue**.
4. Name it `MakerDesk`.
5. **Sign-in method / Authentication:** choose **API key**.
6. Paste the key (the `MCP_TOKEN` you set on the host).
7. **Send as:** `Authorization: Bearer` — this adds the word `Bearer` for you, so paste the key alone.
8. Click **Add**.
9. In a new chat, click the **+** button at the lower left → **Connectors** → turn **MakerDesk** on for that conversation.

If your dialog has no **API key** option, choose **No sign-in** and add a request header instead: name `Authorization`, value `Bearer <key>`.

### Try it

Paste this into that chat:

> Create a custom order in MakerDesk: Priya Nair wants a charm bracelet in rose quartz and freshwater pearl, 16 cm plus a 3 cm extender, ₹2,450 with a ₹1,000 deposit, delivery by 12 January 2027. Write the spec: the piece, materials and finish, making and delivery, care. Then publish it and give me the customer link.

Claude calls `create_order`, then `publish_order`, and hands back the approval link. Open it, approve as the customer, then ask Claude *"has Priya approved the Midnight Garden order?"* — it calls `get_order_status` and tells you the name, the time and the version.

---

## The order, and what "approved" means

An order holds: customer name and contact, piece name and type, materials and finish, size, quantity, price and currency, deposit, delivery date, the written spec as ordered sections, and private maker notes.

- **Version.** An order starts at version 1. Every change to the piece, the money, the date or the spec while the order is live bumps the version. An approval always names the version the customer actually saw.
- **Approval.** Stored with the customer's name, the timestamp, the version, a hash of the IP, and a frozen JSON snapshot of what was on the page at that moment. Editing afterwards does not rewrite history: the app flags the approval as out of date and asks for a new one.
- **Opens.** Every customer visit to the live link is recorded (time, device, hashed IP) and counted in the owner view and in `get_order_status`.
- **Private notes.** `maker_notes` never render on the customer page. The end-to-end test asserts that the notes' text is absent from the customer HTML.

## Security, briefly

- API key required on `/mcp`; compared in constant time. Without it: `401`.
- Owner area is a signed-in session (random 256-bit token, hashed at rest, `HttpOnly` + `SameSite=Lax` cookie, `Secure` behind HTTPS). Passwords are scrypt-hashed.
- Login is rate-limited to 10 attempts per IP per 5 minutes.
- Cookie-authenticated POSTs are same-origin checked.
- All text is HTML-escaped; section bodies go through a small Markdown subset that escapes first, so pasted content cannot inject markup.
- Customer links are 128-bit random secrets. Unpublishing closes a link immediately (`410`).

## Files

```
server.js               http handler, routes, MCP endpoint, sessions
api/index.js            Vercel entry point (same handler)
src/driver.js           picks the storage backend
src/driver-sqlite.js    local SQLite driver
src/driver-pg.js        Postgres driver (Supabase)
src/driver-pglite.js    test-only Postgres in WASM
src/schema-postgres.sql Postgres schema
src/store.js            orders, versions, approvals, views, events
src/mcp.js              tool definitions + JSON-RPC handling
src/views.js            server-rendered HTML
src/markdown.js         small Markdown subset, escaped first
public/style.css        the only stylesheet
scripts/smoke.mjs       end-to-end test against the real HTTP surface
scripts/seed-demo.mjs   optional sample orders
scripts/deploy-vercel.sh  deploy helper
DEPLOY.md               hosting, in detail
VERIFICATION.md         the real end-to-end transcript
```

## Limits

One shop per deployment (the MCP key maps to one account). No email or WhatsApp sending: the seller sends the link. No payments: the deposit is stated on the page, not collected. Currency formatting covers INR, USD, EUR, GBP, AED, SGD, AUD and CAD.
