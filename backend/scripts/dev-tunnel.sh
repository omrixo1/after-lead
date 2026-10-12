#!/usr/bin/env bash
# Tunnel Cloudflare → Nest local (Shopify Dev Dashboard).
# Usage: npm run dev:tunnel   (depuis backend/)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$ROOT/.env"
PORT="${PORT:-5001}"
LOG_FILE="${TMPDIR:-/tmp}/erp-cloudflared-$$.log"
CF_PID=""

cleanup() {
  if [[ -n "${CF_PID}" ]] && kill -0 "$CF_PID" 2>/dev/null; then
    kill "$CF_PID" 2>/dev/null || true
    wait "$CF_PID" 2>/dev/null || true
  fi
  rm -f "$LOG_FILE"
}
trap cleanup EXIT INT TERM

if ! command -v cloudflared >/dev/null 2>&1; then
  echo "cloudflared manquant. Installez-le: brew install cloudflared" >&2
  exit 1
fi

touch "$ENV_FILE"

upsert_env() {
  local key="$1"
  local value="$2"
  if grep -q "^${key}=" "$ENV_FILE" 2>/dev/null; then
    # macOS sed
    sed -i '' "s|^${key}=.*|${key}=${value}|" "$ENV_FILE"
  else
    printf '\n%s=%s\n' "$key" "$value" >> "$ENV_FILE"
  fi
}

upsert_env "PORT" "$PORT"
upsert_env "SHOPIFY_API_VERSION" "2026-10"

echo "→ Démarrage cloudflared → http://localhost:${PORT}"
cloudflared tunnel --url "http://localhost:${PORT}" >"$LOG_FILE" 2>&1 &
CF_PID=$!

URL=""
for _ in $(seq 1 60); do
  if ! kill -0 "$CF_PID" 2>/dev/null; then
    echo "cloudflared s’est arrêté. Log:" >&2
    cat "$LOG_FILE" >&2 || true
    exit 1
  fi
  URL="$(grep -Eo 'https://[a-zA-Z0-9.-]+\.trycloudflare\.com' "$LOG_FILE" | head -n1 || true)"
  if [[ -n "$URL" ]]; then
    break
  fi
  sleep 0.5
done

if [[ -z "$URL" ]]; then
  echo "Impossible d’extraire l’URL trycloudflare.com. Log:" >&2
  cat "$LOG_FILE" >&2 || true
  exit 1
fi

# Pas de slash final
URL="${URL%/}"
upsert_env "PUBLIC_API_URL" "$URL"

echo ""
echo "════════════════════════════════════════════════════"
echo "  PUBLIC_API_URL = ${URL}"
echo "  PORT           = ${PORT}"
echo "  SHOPIFY_API_VERSION = 2026-10"
echo "  (écrit dans ${ENV_FILE})"
echo "════════════════════════════════════════════════════"
echo "  Redémarrez Nest pour charger PUBLIC_API_URL."
echo "  Tunnel actif — Ctrl+C pour arrêter."
echo "════════════════════════════════════════════════════"
echo ""

# Garde le tunnel jusqu’à Ctrl+C
wait "$CF_PID"
