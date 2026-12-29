#!/usr/bin/env bash
# Deploy MakerDesk to Vercel. The Vercel token (and optionally the database password) is read from a
# file so neither secret is ever typed on a command line.
#
#   VERCEL_TOKEN_FILE=/path/to/token PGHOST=... PGPORT=... PGUSER=... PGDATABASE=... ./scripts/deploy-vercel.sh
#
# Add PG_PASSWORD_FILE=/path/to/pw as well to set PGPASSWORD from a file; otherwise set it once in the
# Vercel dashboard.
set -euo pipefail

TOKEN_FILE="${VERCEL_TOKEN_FILE:?set VERCEL_TOKEN_FILE}"
PG_FILE="${PG_PASSWORD_FILE:-}"
PROJECT="${PROJECT:-sparkle-heaven-desk}"
CLI="npx -y vercel@latest"
TOKEN="$(cat "$TOKEN_FILE")"

: "${PGHOST:?set PGHOST}" "${PGPORT:?set PGPORT}" "${PGUSER:?set PGUSER}" "${PGDATABASE:?set PGDATABASE}"

# Commands that take --yes (non-interactive confirmations).
vy() { $CLI "$@" --token "$TOKEN" --yes; }

# env add reads the value from stdin; it must not get --yes, or it can skip the value prompt.
venv() {
  local name="$1" value="$2"
  if printf '%s' "$value" | $CLI env add "$name" production --token "$TOKEN" 2>&1 | tee /tmp/env.out | grep -qi "added\|success"; then
    echo "    set $name"
  elif grep -qi "already exists" /tmp/env.out; then
    echo "    $name already set"
  else
    echo "    FAILED to set $name:"; sed 's/^/      /' /tmp/env.out
  fi
}

echo "==> project: $PROJECT"
vy project add "$PROJECT" >/dev/null 2>&1 || true
vy link --project "$PROJECT" >/dev/null

echo "==> environment"
venv PGHOST "$PGHOST"
venv PGPORT "$PGPORT"
venv PGUSER "$PGUSER"
venv PGDATABASE "$PGDATABASE"
venv PGSSLMODE require
venv MCP_TOKEN "${MCP_TOKEN:-$(openssl rand -base64 32 | tr -d '/+=' | head -c 36)}"
venv TEST_EMAIL "demo@makerdesk.app"
venv TEST_PASSWORD "makerdemo2026"
venv OWNER_NAME "Sarthak Choudhary"
venv BRAND_NAME "Sparkle Heaven"
venv BRAND_SITE "sparkle-heaven-site.vercel.app"
venv DISPLAY_TZ "Asia/Kolkata"

if [ -n "$PG_FILE" ]; then
  echo -n "    set PGPASSWORD (from file)"
  if printf '%s' "$(cat "$PG_FILE")" | $CLI env add PGPASSWORD production --token "$TOKEN" >/tmp/pw.out 2>&1; then
    echo " ok"
  else
    echo " (already set, or failed: see /tmp/pw.out)"
  fi
else
  echo "    PGPASSWORD not set here: add it in the Vercel dashboard before the first request"
fi

echo "==> deploy"
vy deploy --prod | tee /tmp/deploy.out | tail -6

echo
echo "==> done"
grep -oE 'https://[a-z0-9-]+\.vercel\.app' /tmp/deploy.out | tail -1 || true
