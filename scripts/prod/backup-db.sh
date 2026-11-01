#!/usr/bin/env bash
# Sauvegarde prod via Docker (postgres:17-alpine + pg_dump -Fc).
# Cron : 15 2 * * *  /var/www/after-lead/scripts/prod/backup-db.sh
# Rétention : 14 jours (BACKUP_KEEP_DAYS).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT/backend/.env}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/afterlead}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
PG_IMAGE="${BACKUP_PG_IMAGE:-postgres:17-alpine}"

if [ ! -f "$ENV_FILE" ]; then
  echo "ERREUR : fichier env introuvable : $ENV_FILE" >&2
  exit 1
fi

# DIRECT_URL prioritaire (session pooler / direct — pas transaction pgbouncer).
extract_url() {
  local key="$1"
  grep -E "^${key}=" "$ENV_FILE" | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"
}

DATABASE_URL="$(extract_url DIRECT_URL)"
if [ -z "${DATABASE_URL:-}" ]; then
  DATABASE_URL="$(extract_url DATABASE_URL)"
fi
if [ -z "${DATABASE_URL:-}" ]; then
  echo "ERREUR : DIRECT_URL / DATABASE_URL introuvable dans $ENV_FILE" >&2
  exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "ERREUR : docker requis pour pg_dump via ${PG_IMAGE}" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
OUT="$BACKUP_DIR/afterlead-$STAMP.dump"
TMP="$OUT.tmp"

echo "→ pg_dump -Fc via ${PG_IMAGE} → $OUT"

# Conteneur éphémère : URL injectée en env (pas en argv) pour limiter l’exposition process-list.
if ! docker run --rm \
  -e "DATABASE_URL=$DATABASE_URL" \
  -v "$BACKUP_DIR:$BACKUP_DIR" \
  "$PG_IMAGE" \
  sh -c 'pg_dump -Fc --no-owner --no-acl -f "'"$TMP"'" "$DATABASE_URL"'; then
  echo "ERREUR : pg_dump a échoué" >&2
  rm -f "$TMP"
  exit 1
fi

if [ ! -s "$TMP" ]; then
  echo "ERREUR : dump vide ($TMP)" >&2
  rm -f "$TMP"
  exit 1
fi

mv "$TMP" "$OUT"
echo "OK : $OUT ($(du -h "$OUT" | cut -f1))"

# Purge rétention (custom format .dump + anciens .sql.gz).
find "$BACKUP_DIR" \( -name 'afterlead-*.dump' -o -name 'afterlead-*.sql.gz' \) \
  -type f -mtime +"$KEEP_DAYS" -print -delete || true
