#!/usr/bin/env bash
# Bascule DATABASE_URL / DIRECT_URL entre Postgres local (Postgres.app) et Supabase.
# Usage : db-use-target.sh local | supabase
# Local = Postgres.app on 127.0.0.1:5432 (no Docker required). Docker postgres profile remains optional.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$ROOT/.env"
TARGET="${1:-}"

if [[ "$TARGET" != "local" && "$TARGET" != "supabase" ]]; then
  echo "Usage: $0 local|supabase" >&2
  exit 1
fi

ensure_postgres_app() {
  export PATH="/Applications/Postgres.app/Contents/Versions/latest/bin:${PATH:-}"
  if ! command -v psql >/dev/null 2>&1; then
    echo "WARN: psql not on PATH — install Postgres.app (brew install --cask postgres-app)" >&2
    return 0
  fi
  if ! psql -h 127.0.0.1 -d postgres -c 'SELECT 1' >/dev/null 2>&1; then
    echo "WARN: Postgres not listening on 127.0.0.1:5432 — open Postgres.app or: pg_ctl -D \"\$HOME/Library/Application Support/Postgres/var-18\" start" >&2
  fi
}

if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERREUR : $ENV_FILE introuvable" >&2
  exit 1
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$ENV_FILE.bak.$STAMP"
cp "$ENV_FILE" "$BACKUP"
echo "Backup → $BACKUP"

# Valeurs : .env (LOCAL_* / SUPABASE_*) puis fallbacks
read_kv() {
  local file="$1" key="$2"
  [[ -f "$file" ]] || return 0
  grep -E "^${key}=" "$file" | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"
}

LOCAL_URL="$(read_kv "$ENV_FILE" LOCAL_DATABASE_URL)"
LOCAL_DIRECT="$(read_kv "$ENV_FILE" LOCAL_DIRECT_URL)"
[[ -n "$LOCAL_URL" ]] || LOCAL_URL='postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead'
[[ -n "$LOCAL_DIRECT" ]] || LOCAL_DIRECT="$LOCAL_URL"

SUPA_DB="$(read_kv "$ENV_FILE" SUPABASE_DATABASE_URL)"
SUPA_DIRECT="$(read_kv "$ENV_FILE" SUPABASE_DIRECT_URL)"
if [[ -z "$SUPA_DB" || "$SUPA_DB" == *"CHANGE_ME"* || "$SUPA_DB" == *"PASTE"* ]]; then
  SUPA_DB="$(read_kv "$ROOT/.env.supabase" DATABASE_URL)"
fi
if [[ -z "$SUPA_DIRECT" || "$SUPA_DIRECT" == *"CHANGE_ME"* || "$SUPA_DIRECT" == *"PASTE"* ]]; then
  SUPA_DIRECT="$(read_kv "$ROOT/.env.supabase" DIRECT_URL)"
fi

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

comment_active_db_block_note() {
  : # no-op placeholder for readability
}

if [[ "$TARGET" == "local" ]]; then
  ensure_postgres_app
  upsert_env "$ENV_FILE" DATABASE_URL "$LOCAL_URL"
  upsert_env "$ENV_FILE" DIRECT_URL "$LOCAL_DIRECT"
  upsert_env "$ENV_FILE" LOCAL_DATABASE_URL "$LOCAL_URL"
  upsert_env "$ENV_FILE" LOCAL_DIRECT_URL "$LOCAL_DIRECT"
  upsert_env "$ENV_FILE" PRISMA_USE_DIRECT_URL "1"
  upsert_env "$ENV_FILE" ALLOW_REMOTE_DB "0"
  upsert_env "$ENV_FILE" DISABLE_BACKGROUND_JOBS "false"
  echo "→ DB locale Postgres.app ($LOCAL_URL)"
  echo "→ DISABLE_BACKGROUND_JOBS=false · ALLOW_REMOTE_DB=0"
  echo "→ Supabase quota: untouched (prod only)"
else
  if [[ -z "$SUPA_DB" || -z "$SUPA_DIRECT" ]]; then
    echo "ERREUR : URLs Supabase manquantes." >&2
    echo "Remplissez SUPABASE_DATABASE_URL + SUPABASE_DIRECT_URL dans backend/.env" >&2
    echo "  ou DATABASE_URL + DIRECT_URL dans backend/.env.supabase" >&2
    echo "Backup conservé : $BACKUP" >&2
    exit 1
  fi
  upsert_env "$ENV_FILE" DATABASE_URL "$SUPA_DB"
  upsert_env "$ENV_FILE" DIRECT_URL "$SUPA_DIRECT"
  upsert_env "$ENV_FILE" SUPABASE_DATABASE_URL "$SUPA_DB"
  upsert_env "$ENV_FILE" SUPABASE_DIRECT_URL "$SUPA_DIRECT"
  upsert_env "$ENV_FILE" PRISMA_USE_DIRECT_URL "1"
  upsert_env "$ENV_FILE" ALLOW_REMOTE_DB "1"
  upsert_env "$ENV_FILE" DISABLE_BACKGROUND_JOBS "true"
  echo "→ DB Supabase (host masqué)"
  node -e "try{const u=new URL(process.argv[1]);console.log('  host='+u.hostname+' db='+u.pathname.slice(1))}catch(e){console.log('  (url invalid)')}" "$SUPA_DIRECT"
  echo "→ DISABLE_BACKGROUND_JOBS=true · ALLOW_REMOTE_DB=1"
  echo ""
  echo "Vérifiez aussi (mêmes valeurs que le serveur prod) :"
  echo "  APP_CREDENTIALS_ENCRYPTION_KEY"
  echo "  OAUTH_STATE_SECRET"
fi

echo "OK. Redémarrez l’API."
