#!/usr/bin/env bash
# Crée afterlead_test et applique les migrations (Jest uniquement).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BACKEND="$ROOT/backend"
TEST_URL='postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead_test'

cd "$ROOT"
docker compose --profile dev up -d postgres

echo "Waiting for postgres…"
for i in $(seq 1 30); do
  if docker compose --profile dev exec -T postgres pg_isready -U afterlead -d afterlead >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

docker compose --profile dev exec -T postgres \
  psql -U afterlead -d postgres -tc "SELECT 1 FROM pg_database WHERE datname='afterlead_test'" \
  | grep -q 1 \
  || docker compose --profile dev exec -T postgres \
       psql -U afterlead -d postgres -c "CREATE DATABASE afterlead_test OWNER afterlead;"

cd "$BACKEND"
export DATABASE_URL="$TEST_URL"
export DIRECT_URL="$TEST_URL"
export PRISMA_USE_DIRECT_URL=1

echo "Migrating afterlead_test…"
npx prisma migrate deploy

echo "Seeding status fixtures (AWAITING_STOCK / READY_TO_SHIP / DELIVERED)…"
npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/seed-status-fixtures.ts

echo "OK — Jest DB ready: $TEST_URL"
