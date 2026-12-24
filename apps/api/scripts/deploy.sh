#!/usr/bin/env bash
# Deploys the API and applies pending D1 migrations. Migrations run before the new code goes live, except on the
# first deploy, where the database only exists once `wrangler deploy` has provisioned it.
set -euo pipefail
cd "$(dirname "$0")/.."

# Uses ADMIN_EMAIL and ADMIN_NAME when set, otherwise the default data in sample-data.ts.
ensure_admin() {
  if [ -n "${ADMIN_EMAIL:-}" ]; then
    pnpm run admin:create --remote
  else
    pnpm run db:seed:default
  fi
}

migrate() {
  pnpm exec wrangler d1 migrations apply DB --remote --force
  ensure_admin
}

if pnpm exec wrangler d1 info ballot >/dev/null 2>&1; then
  migrate
  pnpm exec wrangler deploy
else
  pnpm exec wrangler deploy
  migrate
fi
