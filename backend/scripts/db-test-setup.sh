#!/usr/bin/env bash
# Prepares the Postgres schema `test` (Supabase, role afterlead_test) used by Jest / verify.
# Never touches `public`: load-env-test.cjs refuses any URL whose schema is not `test`.
#   npm run db:test-setup            # migrate deploy + status fixtures
#   npm run db:test-prepare          # + empty every table first (run by npm run verify)
#   npm run db:test-reset            # drop and recreate schema `test`, then migrate + fixtures
set -euo pipefail
BACKEND="$(cd "$(dirname "$0")/.." && pwd)"
cd "$BACKEND"

if [[ "${1:-}" == "--reset" ]]; then
  node -r ./scripts/load-env-test.cjs scripts/db-test-reset.cjs
fi

echo "Migrating schema test…"
node -r ./scripts/load-env-test.cjs ./node_modules/prisma/build/index.js migrate deploy

if [[ "${1:-}" == "--clean" ]]; then
  node -r ./scripts/load-env-test.cjs scripts/db-test-clean.cjs
fi

echo "Seeding status fixtures (AWAITING_STOCK / READY_TO_SHIP / DELIVERED)…"
node -r ./scripts/load-env-test.cjs ./node_modules/ts-node/dist/bin.js \
  --compiler-options '{"module":"CommonJS"}' scripts/seed-status-fixtures.ts

echo "OK — schema test ready"
