#!/usr/bin/env bash
# Sauvegarde quotidienne de la base de production (pg_dump compressé).
# Cron conseillée : 15 2 * * *  /var/www/after-lead/scripts/prod/backup-db.sh
# Rétention : 14 jours (BACKUP_KEEP_DAYS pour changer).
set -euo pipefail

ENV_FILE="${ENV_FILE:-backend/.env.production}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/afterlead}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"

DATABASE_URL="$(grep -E '^DATABASE_URL=' "$ENV_FILE" | head -1 | cut -d= -f2-)"
if [ -z "${DATABASE_URL:-}" ]; then
  echo "ERREUR : DATABASE_URL introuvable dans $ENV_FILE" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
OUT="$BACKUP_DIR/afterlead-$STAMP.sql.gz"

pg_dump "$DATABASE_URL" | gzip -9 > "$OUT.tmp"
mv "$OUT.tmp" "$OUT"
echo "OK : $OUT ($(du -h "$OUT" | cut -f1))"

# Purge des sauvegardes au-delà de la rétention.
find "$BACKUP_DIR" -name 'afterlead-*.sql.gz' -type f -mtime +"$KEEP_DAYS" -print -delete
