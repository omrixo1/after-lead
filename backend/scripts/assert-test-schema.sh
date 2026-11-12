#!/usr/bin/env bash
# Refuses seed / migrate dev / reset / db push / skeleton unless the target schema is `test`.
# backend/.env targets `public` (live merchants), so these are always refused against it.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT/.env}"

if [[ -f "$ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  set -a && source "$ENV_FILE" && set +a
fi

node -e "
const { assertTestDatabase } = require('$ROOT/scripts/lib/assert-test-db.cjs')
try {
  assertTestDatabase(process.env.DIRECT_URL || process.env.DATABASE_URL, { label: 'destructive script' })
  assertTestDatabase(process.env.DATABASE_URL, { label: 'destructive script' })
} catch { process.exit(1) }
"
