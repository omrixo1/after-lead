#!/usr/bin/env bash
# Vérifie que nginx /api/* strippe correctement le préfixe (pas de "Cannot POST /").
# Usage (depuis la racine du repo, Docker up) :
#   VITE_TURNSTILE_SITE_KEY=… scripts/prod/test-api-proxy.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

COMPOSE=(docker compose -f docker-compose.prod.yml)
FRONT_URL="${FRONT_URL:-http://127.0.0.1:3003}"
ADMIN_URL="${ADMIN_URL:-http://127.0.0.1:3006}"

assert_login_proxy() {
  local name="$1" url="$2"
  local body code
  body="$(mktemp)"
  code="$(curl -sS -o "$body" -w '%{http_code}' -X POST "$url/api/auth/login" \
    -H 'Content-Type: application/json' \
    -d '{"email":"proxy-test@example.com","password":"x"}' || echo 000)"
  local text
  text="$(cat "$body")"
  rm -f "$body"

  if echo "$text" | grep -qi 'Cannot POST /'; then
    echo "FAIL $name: backend a reçu « / » (proxy_pass URI bug). HTTP $code — $text" >&2
    return 1
  fi
  # Nest sur /auth/login sans corps valide → 400/401/429 JSON, jamais HTML Cannot POST /
  case "$code" in
    400|401|403|422|429) ;;
    *)
      echo "FAIL $name: HTTP $code inattendu (attendu 400/401/…). Body: $text" >&2
      return 1
      ;;
  esac
  if ! echo "$text" | grep -q '{'; then
    echo "FAIL $name: réponse non-JSON. Body: $text" >&2
    return 1
  fi
  echo "OK   $name POST /api/auth/login → HTTP $code (chemin Nest OK)"
}

echo "=== Rebuild frontend + admin (nginx) + backend ==="
"${COMPOSE[@]}" build after-lead-backend after-lead-frontend after-lead-admin

echo "=== Up backend + frontend + admin ==="
"${COMPOSE[@]}" up -d --force-recreate after-lead-backend after-lead-frontend after-lead-admin

echo "=== Wait health ==="
for i in $(seq 1 40); do
  if curl -fsS "$FRONT_URL/health" >/dev/null 2>&1 \
    && curl -fsS "$ADMIN_URL/health" >/dev/null 2>&1 \
    && curl -fsS http://127.0.0.1:5002/health >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

assert_login_proxy "frontend:3003" "$FRONT_URL"
assert_login_proxy "admin:3006" "$ADMIN_URL"
echo "=== test-api-proxy OK ==="
