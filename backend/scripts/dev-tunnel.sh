#!/usr/bin/env bash
# Tunnel Cloudflare nommé → Nest local (URL stable Shopify Dev Dashboard).
# Usage: npm run dev:tunnel   (depuis backend/)
#
# Prérequis one-shot (compte Cloudflare du domaine afterlead.io) :
#   cloudflared tunnel login
#   # → autoriser afterlead.io dans le navigateur, cert dans ~/.cloudflared/cert.pem
#   npm run dev:tunnel:setup   # crée le tunnel + DNS api-dev.afterlead.io
#
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$ROOT/.env"
PORT="${PORT:-5001}"
TUNNEL_NAME="${CLOUDFLARE_TUNNEL_NAME:-afterlead-dev}"
HOSTNAME="${CLOUDFLARE_TUNNEL_HOSTNAME:-api-dev.afterlead.io}"
PUBLIC_URL="https://${HOSTNAME}"
CF_DIR="${HOME}/.cloudflared"
CONFIG_FILE="${CF_DIR}/config-${TUNNEL_NAME}.yml"

upsert_env() {
  local key="$1"
  local value="$2"
  touch "$ENV_FILE"
  if grep -q "^${key}=" "$ENV_FILE" 2>/dev/null; then
    sed -i '' "s|^${key}=.*|${key}=${value}|" "$ENV_FILE"
  else
    printf '\n%s=%s\n' "$key" "$value" >> "$ENV_FILE"
  fi
}

if ! command -v cloudflared >/dev/null 2>&1; then
  echo "cloudflared manquant. Installez-le: brew install cloudflared" >&2
  exit 1
fi

if [[ ! -f "${CF_DIR}/cert.pem" ]]; then
  echo "cloudflared non authentifié (pas de ${CF_DIR}/cert.pem)." >&2
  echo "" >&2
  echo "1) Lancez:  cloudflared tunnel login" >&2
  echo "2) Dans le navigateur, autorisez le domaine afterlead.io" >&2
  echo "3) Puis:    npm run dev:tunnel:setup && npm run dev:tunnel" >&2
  exit 1
fi

# Resolve tunnel UUID (must already exist — created by dev:tunnel:setup)
TUNNEL_ID="$(
  cloudflared tunnel list -o json 2>/dev/null | TUNNEL_NAME="$TUNNEL_NAME" python3 -c '
import json, os, sys
name = os.environ["TUNNEL_NAME"]
data = json.load(sys.stdin)
for t in data:
    if t.get("name") == name:
        print(t.get("id") or t.get("ID") or "")
        break
' 2>/dev/null || true
)"

if [[ -z "${TUNNEL_ID}" ]]; then
  TUNNEL_ID="$(cloudflared tunnel list 2>/dev/null | awk -v n="$TUNNEL_NAME" '$2==n {print $1; exit}')"
fi

if [[ -z "${TUNNEL_ID}" ]]; then
  echo "Tunnel « ${TUNNEL_NAME} » introuvable. Lancez d’abord: npm run dev:tunnel:setup" >&2
  exit 1
fi

CREDS="${CF_DIR}/${TUNNEL_ID}.json"
if [[ ! -f "$CREDS" ]]; then
  echo "Credentials manquantes: ${CREDS}" >&2
  echo "Relancez: npm run dev:tunnel:setup" >&2
  exit 1
fi

mkdir -p "$CF_DIR"
cat >"$CONFIG_FILE" <<EOF
tunnel: ${TUNNEL_ID}
credentials-file: ${CREDS}

ingress:
  - hostname: ${HOSTNAME}
    service: http://localhost:${PORT}
  - service: http_status:404
EOF

upsert_env "PORT" "$PORT"
upsert_env "SHOPIFY_API_VERSION" "2026-10"
upsert_env "PUBLIC_API_URL" "$PUBLIC_URL"

echo ""
echo "════════════════════════════════════════════════════"
echo "  Tunnel nommé   = ${TUNNEL_NAME} (${TUNNEL_ID})"
echo "  PUBLIC_API_URL = ${PUBLIC_URL}"
echo "  PORT           = ${PORT}"
echo "  config         = ${CONFIG_FILE}"
echo "  (écrit dans ${ENV_FILE})"
echo "════════════════════════════════════════════════════"
echo "  Redémarrez Nest pour charger PUBLIC_API_URL."
echo "  Tunnel actif — Ctrl+C pour arrêter."
echo "════════════════════════════════════════════════════"
echo ""

exec cloudflared tunnel --config "$CONFIG_FILE" run "$TUNNEL_NAME"
