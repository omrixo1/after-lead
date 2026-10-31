#!/usr/bin/env bash
# Refuse seed / migrate dev / reset / scripts destructifs si DATABASE_URL
# pointe hors localhost (ex. Supabase prod).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT/.env}"

if [[ -f "$ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  set -a && source "$ENV_FILE" && set +a
fi

URL="${DIRECT_URL:-${DATABASE_URL:-}}"
if [[ -z "$URL" ]]; then
  echo "ERREUR : DATABASE_URL / DIRECT_URL absent — impossible de vérifier la cible DB." >&2
  exit 1
fi

LOCAL="$(node -e "
const LOCAL = new Set(['localhost','127.0.0.1','::1','postgres']);
try {
  const u = new URL(process.argv[1]);
  const h = u.hostname.trim().toLowerCase();
  const ok = LOCAL.has(h) || h.endsWith('.local');
  process.stdout.write(ok ? '1' : '0');
  if (!ok) process.stderr.write(h);
} catch {
  process.stdout.write('0');
  process.stderr.write('invalid');
}
" "$URL" 2>/tmp/assert-local-db.host || true)"
HOST="$(cat /tmp/assert-local-db.host 2>/dev/null || true)"

if [[ "$LOCAL" == "1" ]]; then
  exit 0
fi

echo "" >&2
echo "╔══════════════════════════════════════════════════════════════╗" >&2
echo "║  REFUS : opération destructive sur une base NON locale       ║" >&2
echo "╠══════════════════════════════════════════════════════════════╣" >&2
echo "║  host = ${HOST:-(inconnu)}" >&2
echo "║  seed / migrate dev / reset / skeleton sont bloqués.         ║" >&2
echo "║  Repassez en local : npm run db:use-local                    ║" >&2
echo "║  Migrations distantes : npx prisma migrate deploy UNIQUEMENT ║" >&2
echo "╚══════════════════════════════════════════════════════════════╝" >&2
echo "" >&2
exit 1
