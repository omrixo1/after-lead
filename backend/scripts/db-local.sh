#!/usr/bin/env bash
# Démarre Postgres local, migrate deploy + seed (+ optionnel seed 10k commandes).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BACKEND="$ROOT/backend"

cd "$ROOT"
docker compose --profile dev up -d postgres

echo "Waiting for postgres…"
for i in $(seq 1 30); do
  if docker compose --profile dev exec -T postgres pg_isready -U afterlead -d afterlead >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

cd "$BACKEND"
LOCAL_URL='postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead'
export DATABASE_URL="$LOCAL_URL"
export DIRECT_URL="$LOCAL_URL"
export PRISMA_USE_DIRECT_URL=1

echo "Using DATABASE_URL host=127.0.0.1:5432/afterlead (local only)"

npx prisma migrate deploy
npx prisma db seed

if [[ "${SEED_10K:-0}" == "1" ]]; then
  npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/seed-orders-10k.ts
fi

echo "Local DB ready → $DATABASE_URL"
echo "Login marchand: owner@local.test / LocalDev!2026Aa"
echo "Tests: npm run db:test-setup && npm test"
echo "Import Supabase (manuel): SOURCE_DATABASE_URL=… npm run db:copy-from-supabase"
