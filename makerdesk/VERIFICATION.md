# Verification

The transcript below is real output, copied from a run of this repository on a clean database
(`rm -rf data && node server.js`). Reproduce it with:

```bash
rm -rf data
node server.js &          # prints the API key and the test login
node scripts/smoke.mjs    # drives the real HTTP surface, exits non-zero on any failure
```

The API key is redacted here; the app prints it on boot. Nothing in this file was written by hand.

## 1. Boot

```
(node:2148) ExperimentalWarning: SQLite is an experimental feature and might change at any time
(Use `node --trace-warnings ...` to show where the warning was created)
──────────────────────────────────────────────────────────────────
MakerDesk  v1.0.0  — custom orders, no AI inside
App       http://localhost:8787
MCP       http://localhost:8787/mcp   (Streamable HTTP, JSON-RPC 2.0)
API key   md_REDACTED
──────────────────────────────────────────────────────────────────
Seeded the test login:
  email    demo@makerdesk.app
  password makerdemo2026
  shop     Sparkle Heaven (sparkle-heaven-site.vercel.app)
Data      /workspace/makerdesk/data/makerdesk.db
──────────────────────────────────────────────────────────────────

[SIGTERM] closing
```

## 2. End-to-end test (55 assertions, 18 groups)

What it covers, in order: health check; MCP rejecting a request with no API key; `initialize`;
`notifications/initialized`; `tools/list`; `create_order` from a WhatsApp-style request; `add_section`;
`publish_order`; the customer opening the approval page (and the private maker notes being absent from
it); the owner signing in and seeing the open; the owner changing the price in the browser, which bumps
the version; the customer approving; `get_order_status` reading the approval back; the owner editing
the spec afterwards, which marks the approval out of date; `list_orders`; unpublish closing the link
(410) and republish restoring it; and the error paths.

```
MakerDesk end-to-end test against http://localhost:8787

────────────────────────────────────────────────────────────────────────────────
01. Server is up
────────────────────────────────────────────────────────────────────────────────
   PASS  GET /healthz  -> 200 ok

────────────────────────────────────────────────────────────────────────────────
02. MCP rejects a call with no API key
────────────────────────────────────────────────────────────────────────────────
   POST /mcp  Authorization: (none)  ->  401  {"jsonrpc":"2.0","id":null,"error":{"code":-32001,"message":"Unauthorized: send Authorization: Bearer <API key
   PASS  401 without the key

────────────────────────────────────────────────────────────────────────────────
03. MCP initialize
────────────────────────────────────────────────────────────────────────────────
   POST /mcp  ->  200  protocolVersion=2025-06-18  server=makerdesk
   PASS  initialize returns protocolVersion + tools capability
   PASS  Mcp-Session-Id issued  <uuid>

────────────────────────────────────────────────────────────────────────────────
04. MCP notifications/initialized
────────────────────────────────────────────────────────────────────────────────
   POST /mcp (notification)  ->  202
   PASS  notification accepted with 202 and no body

────────────────────────────────────────────────────────────────────────────────
05. MCP tools/list
────────────────────────────────────────────────────────────────────────────────
   POST /mcp  ->  200   9 tools
     - create_order
     - add_section
     - update_section
     - delete_section
     - update_order
     - publish_order
     - get_order
     - get_order_status
     - list_orders
   PASS  nine tools listed

────────────────────────────────────────────────────────────────────────────────
06. Claude turns a WhatsApp request into an order: tools/call create_order
────────────────────────────────────────────────────────────────────────────────
   POST /mcp  tools/call create_order  ->  200  isError=false
   Created draft ord_7a091d139d: Midnight Garden charm bracelet for Priya Nair — ₹2,450 (deposit ₹1,000), 4 section(s).
   Delivery: 2027-01-12
   Editor: http://localhost:8787/app/o/ord_7a091d139d
   Status: draft — call publish_order with id ord_7a091d139d to get the customer's approval link.
   PASS  order created with an id  ord_7a091d139d
   PASS  four spec sections stored
   PASS  price is 2,450 INR  ₹2,450
   PASS  deposit is 1,000 and balance 1,450
   PASS  delivery date parsed to 2027-01-12

────────────────────────────────────────────────────────────────────────────────
07. Claude adds a section: tools/call add_section
────────────────────────────────────────────────────────────────────────────────
   POST /mcp  tools/call add_section  ->  200  isError=false
   Added "What is included" (sec_11b26689cd) at position 4 of 5.
   
   1. The piece (sec_e578eafd49)
   2. Materials and finish (sec_31fa391dc6)
   3. Making and delivery (sec_bbfeac47f8)
   4. What is included (sec_11b26689cd)
   5. Care (sec_c7f58d8b62)
   PASS  five sections after insert
   PASS  inserted at position 4

────────────────────────────────────────────────────────────────────────────────
08. Claude publishes: tools/call publish_order
────────────────────────────────────────────────────────────────────────────────
   POST /mcp  tools/call publish_order  ->  200  isError=false
   Published: Midnight Garden charm bracelet for Priya Nair — ₹2,450 (deposit ₹1,000), version 1.
   Customer approval link: http://localhost:8787/o/gqh_K-Io6Rkyh1uNGnYpSQ
   Owner editor: http://localhost:8787/app/o/ord_7a091d139d
   The link records every open and the approval, with the version the customer saw. Use get_order_status to check it.
   PASS  published with a customer approval link  http://localhost:8787/o/gqh_K-Io6Rkyh1uNGnYpSQ
   PASS  version is 1 on first publish

────────────────────────────────────────────────────────────────────────────────
09. The customer opens the link
────────────────────────────────────────────────────────────────────────────────
   GET http://localhost:8787/o/gqh_K-Io6Rkyh1uNGnYpSQ  ->  200  3915 bytes
   PASS  approval page returns 200
   PASS  piece name is the headline
   PASS  price rendered
   PASS  deposit and balance rendered
   PASS  delivery date rendered
   PASS  approve control present
   PASS  private maker notes are NOT on the customer page
   PASS  no AI key or model reference in the page

────────────────────────────────────────────────────────────────────────────────
10. Owner signs in and sees the open
────────────────────────────────────────────────────────────────────────────────
   POST /login  ->  303  Location: /app  Set-Cookie: md_session=…
   PASS  login sets a session cookie
   GET /app  ->  dashboard shows: 1 open
   PASS  dashboard lists the order
   PASS  dashboard shows 1 open

────────────────────────────────────────────────────────────────────────────────
11. Owner changes the price in the app (live order, so the version moves)
────────────────────────────────────────────────────────────────────────────────
   POST /app/o/ord_7a091d139d/meta  price 2,450 -> 2,600  ->  303
   PASS  edit accepted
   PASS  new price is live on the customer page
   PASS  live edit bumped the version to 2  version=2
   PASS  editor form shows the price in major units (2600, not 26)  2600
   PASS  editor form shows the deposit in major units (1000, not 10)

────────────────────────────────────────────────────────────────────────────────
12. The customer approves
────────────────────────────────────────────────────────────────────────────────
   POST http://localhost:8787/o/gqh_K-Io6Rkyh1uNGnYpSQ/approve  name=Priya Nair  ->  303  Location: /o/gqh_K-Io6Rkyh1uNGnYpSQ?approved=1
   PASS  approve redirects to the confirmation state
   PASS  customer page shows the approval
   stamp: Approved on 28 Dec 2026, 7:48 PM IST · version 2 of this order · approved version 2

────────────────────────────────────────────────────────────────────────────────
13. Claude reads the outcome: tools/call get_order_status
────────────────────────────────────────────────────────────────────────────────
   POST /mcp  tools/call get_order_status  ->  200
   Midnight Garden charm bracelet for Priya Nair — ₹2,600 (deposit ₹1,000) — published — version 2
   Delivery: 2027-01-12
   Opens: 3, first 2026-12-28T14:18:32.915Z, last 2026-12-28T14:18:32.992Z
   Approved by Priya Nair on 2026-12-28T14:18:32.990Z, version 2.
   Approval link: http://localhost:8787/o/gqh_K-Io6Rkyh1uNGnYpSQ
   Editor: http://localhost:8787/app/o/ord_7a091d139d
   PASS  status says published
   PASS  status counts the opens  count=3
   PASS  approval recorded with the name
   PASS  approval records version 2  v=2
   PASS  approval is current

────────────────────────────────────────────────────────────────────────────────
14. Owner view shows the open and the approval
────────────────────────────────────────────────────────────────────────────────
   PASS  owner page shows the approved badge
   PASS  owner page names who approved
   PASS  owner page shows the open count
   PASS  owner page still shows the private notes

────────────────────────────────────────────────────────────────────────────────
15. Owner edits the spec after approval (approval must go stale)
────────────────────────────────────────────────────────────────────────────────
   PASS  section edit accepted
   PASS  version moved to 3  version=3
   PASS  approval is now flagged as out of date
   PASS  status text tells Claude the customer must re-approve
   PASS  customer page warns that the order changed after approval

────────────────────────────────────────────────────────────────────────────────
16. Claude lists the shop: tools/call list_orders
────────────────────────────────────────────────────────────────────────────────
   POST /mcp  tools/call list_orders  ->  200
   1 order(s):
   ord_7a091d139d · Midnight Garden charm bracelet · Priya Nair · ₹2,600 · due 2027-01-12 · published v3 · 4 open(s) · APPROVED by Priya Nair (v2, edited since)
   PASS  list shows the approval and the drift

────────────────────────────────────────────────────────────────────────────────
17. Unpublish closes the customer link
────────────────────────────────────────────────────────────────────────────────
   POST /app/o/ord_7a091d139d/unpublish  ->  303   GET http://localhost:8787/o/gqh_K-Io6Rkyh1uNGnYpSQ  ->  410
   PASS  unpublished link returns 410
   PASS  republish returns the same link

────────────────────────────────────────────────────────────────────────────────
18. Error handling
────────────────────────────────────────────────────────────────────────────────
   get_order(ord_nope)  ->  isError=true  "No order with id "ord_nope". Call list_orders to see the ids."
   PASS  unknown id is a clean tool error
   PASS  unknown tool name is a clean error
   PASS  deposit larger than price is rejected
   PASS  unknown JSON-RPC method returns -32601

════════════════════════════════════════════════════════════════════════════════
ALL CHECKS PASSED (18 groups)
════════════════════════════════════════════════════════════════════════════════
```

## 3. Persistence across a restart

The server was stopped and started again against the same `data/` directory. The SQLite file, the API
key and the customer link all survived, and the approval still names the version it was given.

```
Midnight Garden charm bracelet for Priya Nair — ₹2,450 (deposit ₹1,000) — published — version 1
Delivery: 2027-01-12
Opens: 2, first 2026-12-28T14:18:36.161Z, last 2026-12-28T14:18:41.336Z
Approved by Priya Nair on 2026-12-28T14:18:36.183Z, version 1.
Approval link: http://localhost:8787/o/Z6pbCp27NSJ3PGMxTtgcIQ
Editor: http://localhost:8787/app/o/ord_f75dd47ca0
```

## 4. What this transcript does not prove

- **The public deployment.** Everything above ran on `http://localhost:8787`. The app is ready for a
  host with a persistent disk and HTTPS on 443 (see DEPLOY.md), but no deployment was made here.
- **A real Claude connector.** The MCP endpoint is exercised with raw JSON-RPC (`initialize`,
  `tools/list`, `tools/call`), which is what a connector sends. The connector dialog itself was not
  driven, because that needs a Claude account and a public URL.
- **The video.** Not part of this build.
