#!/usr/bin/env bash
# TEST DE RESTAURATION : restaure la sauvegarde la plus récente dans une
# base JETABLE (afterlead_restore_test), vérifie quelques compteurs, puis
# supprime la base jetable. Ne touche JAMAIS la base de production.
# À lancer après chaque changement d'infra, puis 1×/mois (cron : 0 4 1 * *).
# Usage : scripts/prod/restore-test.sh [fichier.sql.gz]
set -euo pipefail

ENV_FILE="${ENV_FILE:-backend/.env.production}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/afterlead}"

DATABASE_URL="$(grep -E '^DATABASE_URL=' "$ENV_FILE" | head -1 | cut -d= -f2-)"
if [ -z "${DATABASE_URL:-}" ]; then
  echo "ERREUR : DATABASE_URL introuvable dans $ENV_FILE" >&2
  exit 1
fi

FILE="${1:-$(ls -t "$BACKUP_DIR"/afterlead-*.sql.gz 2>/dev/null | head -1)}"
if [ -z "${FILE:-}" ] || [ ! -f "$FILE" ]; then
  echo "ERREUR : aucune sauvegarde trouvée (lancez d'abord backup-db.sh)" >&2
  exit 1
fi

# URL admin = même serveur, base "postgres" ; base jetable dédiée.
BASE_URL="${DATABASE_URL%/*}"
TEST_DB="afterlead_restore_test"
if [[ "$DATABASE_URL" == *"/afterlead_restore_test"* ]]; then
  echo "ERREUR : la cible ressemble à la base de test elle-même." >&2
  exit 1
fi

echo "== Restauration de $FILE dans $TEST_DB (jetable) =="
psql "$BASE_URL/postgres" -v ON_ERROR_STOP=1 -q \
  -c "DROP DATABASE IF EXISTS $TEST_DB" \
  -c "CREATE DATABASE $TEST_DB"
gunzip -c "$FILE" | psql "$BASE_URL/$TEST_DB" -v ON_ERROR_STOP=1 -q

echo "== Vérifications =="
psql "$BASE_URL/$TEST_DB" -At -c "SELECT 'tenants=' || count(*) FROM \"Tenant\""
psql "$BASE_URL/$TEST_DB" -At -c "SELECT 'orders=' || count(*) FROM \"Order\""
psql "$BASE_URL/$TEST_DB" -At -c "SELECT 'migrations=' || count(*) FROM \"_prisma_migrations\" WHERE finished_at IS NOT NULL"

psql "$BASE_URL/postgres" -q -c "DROP DATABASE $TEST_DB"
echo "OK : restauration testée et base jetable supprimée. La production n'a pas été touchée."
