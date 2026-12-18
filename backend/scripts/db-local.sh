#!/usr/bin/env bash
# Prefers Postgres.app on 127.0.0.1:5432; falls back to Docker compose profile `dev`.
# Then migrate deploy + seed (+ optional SEED_10K=1).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BACKEND="$ROOT/backend"
export PATH="/Applications/Postgres.app/Contents/Versions/latest/bin:${PATH:-}"

LOCAL_URL='postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead'
wait_local_pg() {
  for i in $(seq 1 30); do
    if psql -h 127.0.0.1 -U afterlead -d afterlead -c 'SELECT 1' >/dev/null 2>&1; then
      return 0
    fi
    if psql -h 127.0.0.1 -d postgres -c 'SELECT 1' >/dev/null 2>&1; then
      # Server up but role/db missing — create them (Postgres.app trust auth as OS user).
      psql -h 127.0.0.1 -d postgres -v ON_ERROR_STOP=1 <<'SQL' >/dev/null
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'afterlead') THEN
    CREATE ROLE afterlead LOGIN PASSWORD 'afterlead' CREATEDB;
  END IF;
END$$;
SQL
      createdb -h 127.0.0.1 -O afterlead afterlead 2>/dev/null || true
      createdb -h 127.0.0.1 -O afterlead afterlead_test 2>/dev/null || true
      psql -h 127.0.0.1 -d afterlead -c 'GRANT ALL ON SCHEMA public TO afterlead; ALTER DATABASE afterlead OWNER TO afterlead;' >/dev/null 2>&1 || true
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
      if psql -h 127.0.0.1 -U afterlead -d afterlead -c 'SELECT 1' >/dev/null 2>&1; then
        return 0
      fi
    fi
    sleep 1
  done
  return 1
}

if wait_local_pg; then
  echo "Using Postgres.app / local Postgres on 127.0.0.1:5432"
else
  echo "Local Postgres not ready — trying Docker compose profile dev…"
  cd "$ROOT"
  if ! docker compose --profile dev up -d postgres; then
    echo "ERREUR: ni Postgres.app ni Docker postgres. Install Postgres.app then retry." >&2
    exit 1
  fi
  echo "Waiting for Docker postgres…"
  for i in $(seq 1 30); do
    if docker compose --profile dev exec -T postgres pg_isready -U afterlead -d afterlead >/dev/null 2>&1; then
      break
    fi
    sleep 1
  done
fi

cd "$BACKEND"
export DATABASE_URL="$LOCAL_URL"
export DIRECT_URL="$LOCAL_URL"
export PRISMA_USE_DIRECT_URL=1

echo "Using DATABASE_URL host=127.0.0.1:5432/afterlead (local only)"

# Wrapper: CREATE INDEX CONCURRENTLY outside Prisma txn; stub anon/authenticated roles.
node scripts/prisma-migrate-deploy.mjs
npx prisma db seed

if [[ "${SEED_10K:-0}" == "1" ]]; then
  npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/seed-orders-10k.ts
fi

echo "Local DB ready → $DATABASE_URL"
echo "Login marchand: owner@local.test / LocalDev!2026Aa"
echo "Tests: npm run db:test-setup && npm test"
echo "Import Supabase (manuel): SOURCE_DATABASE_URL=… npm run db:copy-from-supabase"
