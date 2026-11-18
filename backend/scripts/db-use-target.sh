#!/usr/bin/env bash
# Switch DATABASE_URL / DIRECT_URL between Postgres.app (local) and Supabase.
# Usage: db-use-target.sh local | supabase | supabase-dev
#
# supabase     → SUPABASE_* from .env / .env.supabase (prod project)
# supabase-dev → SUPABASE_DEV_* from .env.local (gitignored) when set
#
# Runtime (Nest): DATABASE_URL = transaction pooler :6543
#                 + pgbouncer=true&connection_limit=8&pool_timeout=20
# Migrations:     DIRECT_URL   = session pooler :5432
# Never print full URLs or passwords — host / project ref only.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$ROOT/.env"
ENV_LOCAL="$ROOT/.env.local"
TARGET="${1:-}"

if [[ "$TARGET" != "local" && "$TARGET" != "supabase" && "$TARGET" != "supabase-dev" ]]; then
  echo "Usage: $0 local|supabase|supabase-dev" >&2
  exit 1
fi

# Dev API always uses Supabase. Local Postgres is for Jest (afterlead_test) only —
# never rewrite backend/.env to 127.0.0.1 (that used to strand npm run dev:api on local).
if [[ "$TARGET" == "local" ]]; then
  echo "REFUS: db:use-local is disabled." >&2
  echo "  • Dev API → Supabase only (backend/.env :6543 / :5432, ALLOW_REMOTE_DB=1)." >&2
  echo "  • Tests → backend/.env.test / Jest setup (afterlead_test on 127.0.0.1) — never touch backend/.env." >&2
  echo "  • To point at Supabase: npm run db:use-supabase -w erp-backend" >&2
  exit 1
fi

if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERREUR : $ENV_FILE introuvable" >&2
  exit 1
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$ENV_FILE.bak.$STAMP"
cp "$ENV_FILE" "$BACKUP"
echo "Backup → $(basename "$BACKUP")"

read_kv() {
  local file="$1" key="$2"
  [[ -f "$file" ]] || return 0
  grep -E "^${key}=" "$file" | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"
}

# Print host (+ port) only — never credentials.
print_host() {
  local label="$1" url="$2"
  node -e "
    try {
      const u = new URL(process.argv[1]);
      const user = decodeURIComponent(u.username || '');
      const ref = user.includes('.') ? user.split('.').slice(1).join('.') : '';
      console.log(process.argv[2] + ': host=' + u.hostname + ' port=' + (u.port || '5432') + (ref ? ' project=' + ref : ''));
    } catch {
      console.log(process.argv[2] + ': (invalid url)');
    }
  " "$url" "$label"
}

# Transaction pooler for Nest runtime.
normalize_tx_url() {
  node -e "
    const u = new URL(process.argv[1]);
    u.port = '6543';
    u.searchParams.set('pgbouncer', 'true');
    u.searchParams.set('connection_limit', '8');
    u.searchParams.set('pool_timeout', '20');
    process.stdout.write(u.toString());
  " "$1"
}

# Session pooler for Prisma migrate (directUrl).
normalize_session_url() {
  node -e "
    const u = new URL(process.argv[1]);
    u.port = '5432';
    u.searchParams.delete('pgbouncer');
    u.searchParams.delete('connection_limit');
    u.searchParams.delete('pool_timeout');
    // keep other params if any
    process.stdout.write(u.toString());
  " "$1"
}

upsert_env() {
  local file="$1" key="$2" value="$3"
  local tmp
  tmp="$(mktemp)"
  if grep -qE "^${key}=" "$file" 2>/dev/null; then
    awk -v k="$key" -v v="$value" '
      BEGIN { done=0 }
      $0 ~ "^"k"=" {
        print k"="v
        done=1
        next
      }
      { print }
      END { if (!done) print k"="v }
    ' "$file" > "$tmp"
  else
    cat "$file" > "$tmp"
    printf '\n%s=%s\n' "$key" "$value" >> "$tmp"
  fi
  mv "$tmp" "$file"
}

apply_supabase() {
  local label="$1" raw_db="$2" raw_direct="$3"
  if [[ -z "$raw_db" || -z "$raw_direct" ]]; then
    echo "ERREUR : URLs Supabase ($label) manquantes." >&2
    echo "Backup conservé : $(basename "$BACKUP")" >&2
    exit 1
  fi
  if [[ "$raw_db" == *"CHANGE_ME"* || "$raw_db" == *"PASTE"* || "$raw_direct" == *"CHANGE_ME"* || "$raw_direct" == *"PASTE"* ]]; then
    echo "ERREUR : placeholder URLs — fill real Supabase URLs first." >&2
    exit 1
  fi

  local tx session
  tx="$(normalize_tx_url "$raw_db")"
  session="$(normalize_session_url "$raw_direct")"

  upsert_env "$ENV_FILE" DATABASE_URL "$tx"
  upsert_env "$ENV_FILE" DIRECT_URL "$session"
  upsert_env "$ENV_FILE" PRISMA_USE_DIRECT_URL "0"
  upsert_env "$ENV_FILE" ALLOW_REMOTE_DB "1"
  upsert_env "$ENV_FILE" DISABLE_BACKGROUND_JOBS "true"
  upsert_env "$ENV_FILE" SUPABASE_ACTIVE_TARGET "$label"

  if [[ "$label" == "prod" ]]; then
    upsert_env "$ENV_FILE" SUPABASE_DATABASE_URL "$tx"
    upsert_env "$ENV_FILE" SUPABASE_DIRECT_URL "$session"
  fi

  echo "→ Supabase target=$label"
  print_host "  runtime DATABASE_URL" "$tx"
  print_host "  migrate DIRECT_URL" "$session"
  echo "→ PRISMA_USE_DIRECT_URL=0 (Nest uses transaction pooler)"
  echo "→ DISABLE_BACKGROUND_JOBS=true · ALLOW_REMOTE_DB=1"
  echo "→ External webhooks: blocked locally (guard)"
  echo ""
  echo "Also verify APP_CREDENTIALS_ENCRYPTION_KEY + OAUTH_STATE_SECRET match the target project."
}

if [[ "$TARGET" == "supabase-dev" ]]; then
  DEV_DB="$(read_kv "$ENV_LOCAL" SUPABASE_DEV_DATABASE_URL)"
  DEV_DIRECT="$(read_kv "$ENV_LOCAL" SUPABASE_DEV_DIRECT_URL)"
  # Fallback: same keys in .env if someone put them there
  [[ -n "$DEV_DB" ]] || DEV_DB="$(read_kv "$ENV_FILE" SUPABASE_DEV_DATABASE_URL)"
  [[ -n "$DEV_DIRECT" ]] || DEV_DIRECT="$(read_kv "$ENV_FILE" SUPABASE_DEV_DIRECT_URL)"
  if [[ -z "$DEV_DB" || -z "$DEV_DIRECT" ]]; then
    echo "ERREUR : SUPABASE_DEV_DATABASE_URL / SUPABASE_DEV_DIRECT_URL missing." >&2
    echo "Add them to backend/.env.local (gitignored), then re-run." >&2
    echo "Backup conservé : $(basename "$BACKUP")" >&2
    exit 1
  fi
  apply_supabase "dev" "$DEV_DB" "$DEV_DIRECT"
else
  SUPA_DB="$(read_kv "$ENV_FILE" SUPABASE_DATABASE_URL)"
  SUPA_DIRECT="$(read_kv "$ENV_FILE" SUPABASE_DIRECT_URL)"
  if [[ -z "$SUPA_DB" || "$SUPA_DB" == *"CHANGE_ME"* || "$SUPA_DB" == *"PASTE"* ]]; then
    SUPA_DB="$(read_kv "$ROOT/.env.supabase" DATABASE_URL)"
  fi
  if [[ -z "$SUPA_DIRECT" || "$SUPA_DIRECT" == *"CHANGE_ME"* || "$SUPA_DIRECT" == *"PASTE"* ]]; then
    SUPA_DIRECT="$(read_kv "$ROOT/.env.supabase" DIRECT_URL)"
  fi
  apply_supabase "prod" "$SUPA_DB" "$SUPA_DIRECT"
fi

echo "OK. Restart the API."
