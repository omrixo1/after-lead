#!/usr/bin/env bash
# Contrôle de santé production (à brancher sur un moniteur externe type
# UptimeRobot / Better Stack, ou en cron avec alerte e-mail).
# Usage : scripts/prod/health-check.sh
set -uo pipefail

FAIL=0
check() {
  local name="$1" url="$2"
  local code
  code="$(curl -s -o /dev/null -w '%{http_code}' -m 15 "$url" || echo 000)"
  if [ "$code" = "200" ]; then
    echo "OK   $name ($url)"
  else
    echo "FAIL $name ($url) → HTTP $code"
    FAIL=1
  fi
}

check "API"   "https://api.afterlead.io/health"
check "App"   "https://app.afterlead.io/health"
check "Admin" "https://admin.afterlead.io/health"
check "Site"  "https://afterlead.io"

exit "$FAIL"
