#!/usr/bin/env bash
# Crée afterlead_test et applique les migrations (Jest uniquement).
# Prefers Postgres.app on 127.0.0.1:5432; falls back to Docker compose profile `dev`.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BACKEND="$ROOT/backend"
TEST_URL='postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead_test'
export PATH="/Applications/Postgres.app/Contents/Versions/latest/bin:${PATH:-}"

ensure_test_db_local() {
  if ! psql -h 127.0.0.1 -d postgres -c 'SELECT 1' >/dev/null 2>&1; then
    return 1
  fi
  psql -h 127.0.0.1 -d postgres -v ON_ERROR_STOP=1 <<'SQL' >/dev/null
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'afterlead') THEN
    CREATE ROLE afterlead LOGIN PASSWORD 'afterlead' CREATEDB;
  END IF;
END$$;
SQL
  createdb -h 127.0.0.1 -O afterlead afterlead_test 2>/dev/null || true
  psql -h 127.0.0.1 -d afterlead_test -c 'GRANT ALL ON SCHEMA public TO afterlead; ALTER DATABASE afterlead_test OWNER TO afterlead;' >/dev/null 2>&1 || true
  # Stub Supabase roles so enable_rls_public REVOKEs succeed on plain Postgres.
  psql -h 127.0.0.1 -d postgres -v ON_ERROR_STOP=1 <<'SQL' >/dev/null
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
END$$;
SQL
  psql -h 127.0.0.1 -U afterlead -d afterlead_test -c 'SELECT 1' >/dev/null 2>&1
}

if ensure_test_db_local; then
  echo "Using Postgres.app / local Postgres for afterlead_test"
else
  echo "Local Postgres not ready — trying Docker compose profile dev…"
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
fi

cd "$BACKEND"
export DATABASE_URL="$TEST_URL"
export DIRECT_URL="$TEST_URL"
export PRISMA_USE_DIRECT_URL=1

echo "Migrating afterlead_test…"
# Wrapper: CREATE INDEX CONCURRENTLY outside Prisma txn; stub anon/authenticated roles.
node scripts/prisma-migrate-deploy.mjs

echo "Seeding status fixtures (AWAITING_STOCK / READY_TO_SHIP / DELIVERED)…"
npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/seed-status-fixtures.ts

echo "OK — Jest DB ready: $TEST_URL"
