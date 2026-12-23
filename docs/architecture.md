# Architecture notes

## Client

The site is a set of static HTML pages at the repository root. Shared page behavior and presentation are in `assets/js/` and `assets/css/`; local fonts and product photos are in `assets/fonts/` and `assets/img/`. The shop tries the Supabase catalogue first and falls back to the local product list when the network or database is unavailable.

`assets/js/config.js` contains public storefront settings, the WhatsApp ordering number, and the public Supabase anon key. The client creates a Supabase session for account and administration pages. Product, order, and profile access is constrained by the SQL policies in `schema.sql`.

## Order flow

1. A customer adds items to the browser-stored bag.
2. On order handoff, the app calls the `place_order` Supabase RPC when the database is available. The function creates an order and line items and returns the order number.
3. The app opens a prefilled WhatsApp message for the customer to send. The shop confirms price and delivery there; the website does not have an active card checkout.

The order RPC is security-definer and validates the name, item array, quantities, and catalog slugs. The `order_items_decrement_stock` trigger updates inventory for in-stock products. The admin page reads orders, products and profiles under its admin RLS policies.

## Database

`schema.sql` is a data-free reconstruction of the observed Supabase catalog. It contains `products`, `profiles`, `orders`, `order_items`, and `heartbeat`, their constraints and policies, eight public functions, the order number sequence, public-table triggers, and the `auth.users` profile-creation trigger. The schema is based on live catalog metadata read without changing the project. Application grants are deliberately minimal and do not repeat the live project's extra `TRUNCATE`, `TRIGGER`, and `REFERENCES` grants to `anon` and `authenticated`.

The app references a Storage bucket called `product-photos` for admin uploads. Its bucket configuration and Storage policies are maintained separately and are not represented in this public-table schema.

## Heartbeat

The deployed heartbeat behavior was verified from the parent task's source-grounded report: a Vercel cron calls `/api/heartbeat` daily at 22:30 UTC, the handler uses the Supabase service-role key from Vercel environment, and requests without the cron authorization header or key receive 401. The repository's `api/heartbeat.js` and `vercel.json` are reconstructed to match that behavior. They are not the original deployed files. The implementation requires `CRON_SECRET`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` in server-side Vercel settings; no key or password is checked in.

## Reconstructed search files

The live `/robots.txt` and `/sitemap.xml` returned 404. The root-level copies here are reconstructed based on the observed public page list and loaded catalogue, not copied from the deployment. The sitemap lists home, shop and product-detail URLs; it excludes account, cart and admin pages.
