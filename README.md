# Sparkle Heaven Accessories

A source package reconstructed from the live Sparkle Heaven storefront at [sparkle-heaven-site.vercel.app](https://sparkle-heaven-site.vercel.app/). It contains the static storefront, local fonts and product photography, client-side Supabase app code, a data-free database schema, and a reconstructed Vercel heartbeat endpoint.

## Screenshots

These screenshots were captured from the rendered live pages after the catalogue finished loading. The shop showed 11 product cards, and each product image had loaded at 1080 px wide.

- [Shop](docs/screenshots/shop.png)
- [Product detail](docs/screenshots/product.png)
- [Home](docs/screenshots/home.png)

## Pages and features

- `index.html`, home page
- `shop.html`, catalogue
- `product.html`, product detail, selected by the `p` query parameter
- `cart.html`, bag and WhatsApp order handoff
- `account.html`, sign-in and order history
- `admin.html`, authenticated shop administration
- `404.html`, custom not-found page
- `assets/`, styles, scripts, fonts and 11 product images

The catalogue loads from Supabase when available and has a local fallback in `assets/js/products.js`. The bag records an order through the `place_order` RPC when the database is reachable, then opens WhatsApp with the same order details for the customer to send. Price, payment and delivery are confirmed with the shop on WhatsApp. Razorpay is disabled in the current client configuration.

## Supabase and security

`assets/js/config.js` contains the Supabase project URL and its **public anon key**. That key is designed to be shipped to browsers; access is limited by the database's row-level security. The **service-role key is never in this repository**. The heartbeat endpoint reads it only from a server-side Vercel environment variable.

`schema.sql` is a reconstructed, data-free schema based on read-only catalog metadata from the connected Supabase project. It includes the five public tables, constraints, RLS policies, functions, application triggers, and auth-user profile trigger. It uses a minimal grant set for the checked-in app paths and is not a raw privilege dump. It does not include customer/order/product rows, auth users, or credentials. Storage bucket setup and Storage policies are separate from this schema export.

**Security note:** the live project currently also grants `TRUNCATE`, `TRIGGER`, and `REFERENCES` on all five public tables to both `anon` and `authenticated`. PostgREST does not expose these as arbitrary SQL or truncate operations, but these extra grants should be revoked. They are intentionally not copied into `schema.sql` as intended application grants.

## Heartbeat endpoint and cron

`api/heartbeat.js` and the cron entry in `vercel.json` are **reconstructed from the deployed behavior, not copied from the deployed source**. The observed behavior is that Vercel calls `/api/heartbeat` daily at 22:30 UTC; the endpoint writes a timestamp row to `public.heartbeat` using the service-role key, and returns HTTP 401 if the cron authorization header or required server-side key is absent. This reconstruction uses a Vercel `CRON_SECRET` bearer header and server-side `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` variables. Do not put those values in client files or Git.

The current live site returned 404 for `/robots.txt` and `/sitemap.xml`. The files in this package are newly reconstructed from the observed public page list, not copies of existing live files. The sitemap includes the home, shop and 11 product URLs observed after the rendered catalogue loaded; it omits account, cart and admin pages.

## Deployment notes

1. Import the repository into Vercel as a static site with serverless functions enabled. The HTML files and `assets/` are at the repository root.
2. Add `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `CRON_SECRET` as Vercel server-side environment variables. Use the existing Supabase project URL and a newly managed cron secret; keep the service-role key only in Vercel.
3. Configure the existing Supabase Storage `product-photos` bucket and its access policies separately if admin image uploads are needed. Bucket and Storage policy metadata are not included in `schema.sql`.
4. Never run the schema against an existing database without first reviewing the DDL and its grants. It is a reconstruction for reference, not a migration plan.

See [`docs/architecture.md`](docs/architecture.md) for component and data-flow notes.
