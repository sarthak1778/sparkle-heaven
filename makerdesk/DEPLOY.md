# Deploying MakerDesk

The production target is his own stack: a Vercel project for the app, and a separate Supabase project
for the database. Nothing touches the Sparkle Heaven shop site or its database.

## What the app needs

| Requirement | Why |
| --- | --- |
| A public HTTPS hostname on **port 443** | Claude's connector refuses plain HTTP and any other port. A `*.vercel.app` domain satisfies this. |
| Postgres | Vercel functions have no persistent filesystem, so the SQLite file cannot be the production store. |
| No long-running process | Not needed: the whole app is one stateless request handler, and MCP is request/response. |

No object storage, no queue, no build step beyond installing one dependency.

## The database: a second Supabase project

The shop's project (`sparkle-heaven`) is not touched. The desk has its own project in the same
organisation, so its tables, its credentials and its limits are separate:

| | |
| --- | --- |
| Organisation | Sparkle Heaven (free plan) |
| Project | `makerdesk` |
| Reference | `vhhgkafdyqseymfheafv` |
| Region | `ap-northeast-1` |
| Compute | NANO (free) |

The app creates its own tables on the first request (`src/schema-postgres.sql`), so there is no manual
migration step.

### Connection settings

Use the **session pooler**, which is IPv4 and behaves like a direct connection:

| Variable | Value |
| --- | --- |
| `PGHOST` | `aws-0-ap-northeast-1.pooler.supabase.com` |
| `PGPORT` | `5432` |
| `PGUSER` | `postgres.vhhgkafdyqseymfheafv` |
| `PGDATABASE` | `postgres` |
| `PGPASSWORD` | the project's database password (in the vault) |
| `PGSSLMODE` | `require` |

The password is never passed through a shell command: it is written to the host either from the vault or
in the dashboard's environment-variable form. `node-postgres` reads these variables directly, so the
password never has to be percent-encoded into a URL.

## Deploying

```bash
VERCEL_TOKEN_FILE=/path/to/token ./scripts/deploy-vercel.sh
```

The script creates (or reuses) the project, sets the non-secret environment variables, and deploys to
production. `PGPASSWORD` is added separately, from the vault or the dashboard.

Environment variables:

| Name | Value |
| --- | --- |
| `PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE`, `PGSSLMODE` | see above |
| `PGPASSWORD` | the database password |
| `MCP_TOKEN` | the API key Claude's connector sends (the script generates one if unset) |
| `TEST_EMAIL`, `TEST_PASSWORD` | the seeded login, created only when the database is empty |
| `OWNER_NAME`, `BRAND_NAME`, `BRAND_SITE` | what appears on the approval page |
| `DISPLAY_TZ` | `Asia/Kolkata` |

`PUBLIC_BASE_URL` is optional. Without it the app derives its base URL from the request headers, which is
correct on Vercel for both production and preview domains.

## Verifying a deployment

```bash
MD_BASE=https://<app>.vercel.app MD_KEY=<MCP_TOKEN> node scripts/smoke.mjs
```

That is the same 18-group end-to-end test used locally: it drives the real `/mcp` endpoint with JSON-RPC,
creates and publishes an order, opens the customer link, approves it, edits the spec, checks the version
drift, unpublishes and republishes, and exercises the error paths.

## Why not something else

| Host | Verdict |
| --- | --- |
| **Vercel + Supabase** | Chosen. His own accounts, free on both, HTTPS on 443, data in Postgres. |
| Vercel alone | No persistent disk, so the app would lose every order on each deploy. |
| Fly.io with a volume | The simplest way to keep SQLite (about 2.34 USD/month inside the free allowance), but a new account and a card, and not his stack. |
| Render free | Ephemeral filesystem and 15-minute spin-down: data loss. |
| Cloudflare Workers, Deno Deploy | No disk, no long-running process; SQLite has nowhere to live. |

## Notes and limits

- Cold starts: the first request after a quiet period pays about a second for the function and the
  database connection. Subsequent requests are fast.
- The pool is small (`PGPOOL_MAX`, default 2) because each function instance is short-lived.
- Sessions are rows in Postgres, so a sign-in survives redeploys and works across instances.
- The seeded test login is created only when the users table is empty. Changing the password afterwards
  means updating the row; there is no reset UI yet.
