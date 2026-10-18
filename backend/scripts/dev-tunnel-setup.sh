#!/usr/bin/env bash
# One-shot: crée le tunnel nommé afterlead-dev + CNAME api-dev.afterlead.io
set -euo pipefail

TUNNEL_NAME="${CLOUDFLARE_TUNNEL_NAME:-afterlead-dev}"
HOSTNAME="${CLOUDFLARE_TUNNEL_HOSTNAME:-api-dev.afterlead.io}"
CF_DIR="${HOME}/.cloudflared"

if ! command -v cloudflared >/dev/null 2>&1; then
  echo "cloudflared manquant. brew install cloudflared" >&2
  exit 1
fi

if [[ ! -f "${CF_DIR}/cert.pem" ]]; then
  echo "Pas de ${CF_DIR}/cert.pem — lancez d’abord: cloudflared tunnel login" >&2
  echo "(autoriser le domaine afterlead.io dans le navigateur)" >&2
  exit 1
fi

EXISTING="$(cloudflared tunnel list 2>/dev/null | awk -v n="$TUNNEL_NAME" '$2==n {print $1; exit}' || true)"
if [[ -n "$EXISTING" ]]; then
  echo "Tunnel « ${TUNNEL_NAME} » existe déjà: ${EXISTING}"
  TUNNEL_ID="$EXISTING"
else
  echo "→ Création tunnel ${TUNNEL_NAME}…"
  if ! cloudflared tunnel create "$TUNNEL_NAME"; then
    echo "create a échoué — tentative de réutilisation…"
  fi
  TUNNEL_ID="$(cloudflared tunnel list 2>/dev/null | awk -v n="$TUNNEL_NAME" '$2==n {print $1; exit}')"
fi

if [[ -z "${TUNNEL_ID}" ]]; then
  echo "Impossible de résoudre l’ID du tunnel ${TUNNEL_NAME}" >&2
  exit 1
fi

echo "→ Route DNS ${HOSTNAME} → ${TUNNEL_NAME}"
if cloudflared tunnel route dns "$TUNNEL_NAME" "$HOSTNAME" 2>&1 | tee /tmp/cf-route-dns.log; then
  echo "DNS OK"
else
  # Idempotent: record already exists / already routed
  if rg -qi 'already exists|CNAME|already configured|is already' /tmp/cf-route-dns.log; then
    echo "DNS déjà en place pour ${HOSTNAME} — réutilisation."
  else
    cat /tmp/cf-route-dns.log >&2
    echo "Échec route DNS (voir ci-dessus)." >&2
    exit 1
  fi
fi

echo ""
echo "OK. Tunnel ${TUNNEL_NAME} (${TUNNEL_ID}) → https://${HOSTNAME}"
echo "Ensuite: npm run dev:tunnel  (et redémarrer Nest)"
echo "Shopify Dev Dashboard:"
echo "  App URL      = https://${HOSTNAME}/apps/shopify/install"
echo "  Redirect URL = https://${HOSTNAME}/apps/shopify/callback"
