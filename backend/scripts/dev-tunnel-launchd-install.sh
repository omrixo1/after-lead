#!/usr/bin/env bash
# Installe cloudflared (tunnel afterlead-dev) en LaunchAgent macOS :
# démarrage à la connexion, KeepAlive (crash / sleep / réseau).
set -euo pipefail

LABEL="io.afterlead.cloudflared-dev"
PLIST="${HOME}/Library/LaunchAgents/${LABEL}.plist"
CF_DIR="${HOME}/.cloudflared"
TUNNEL_NAME="${CLOUDFLARE_TUNNEL_NAME:-afterlead-dev}"
CONFIG_FILE="${CF_DIR}/config-${TUNNEL_NAME}.yml"
CLOUDFLARED_BIN="$(command -v cloudflared || true)"
LOG_DIR="${HOME}/Library/Logs/afterlead"
LOG_OUT="${LOG_DIR}/cloudflared-dev.out.log"
LOG_ERR="${LOG_DIR}/cloudflared-dev.err.log"

if [[ -z "$CLOUDFLARED_BIN" ]]; then
  echo "FAIL: cloudflared introuvable (brew install cloudflared)" >&2
  exit 1
fi
if [[ ! -f "$CONFIG_FILE" ]]; then
  echo "FAIL: config manquante: $CONFIG_FILE — lancez npm run dev:tunnel:setup" >&2
  exit 1
fi

mkdir -p "${HOME}/Library/LaunchAgents" "$LOG_DIR"

cat >"$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${CLOUDFLARED_BIN}</string>
    <string>tunnel</string>
    <string>--config</string>
    <string>${CONFIG_FILE}</string>
    <string>run</string>
    <string>${TUNNEL_NAME}</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>ThrottleInterval</key>
  <integer>5</integer>
  <key>ProcessType</key>
  <string>Background</string>
  <key>StandardOutPath</key>
  <string>${LOG_OUT}</string>
  <key>StandardErrorPath</key>
  <string>${LOG_ERR}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin</string>
  </dict>
</dict>
</plist>
EOF

# Unload if already present (idempotent)
launchctl bootout "gui/$(id -u)/${LABEL}" 2>/dev/null || true
launchctl unload "$PLIST" 2>/dev/null || true

launchctl bootstrap "gui/$(id -u)" "$PLIST"
launchctl enable "gui/$(id -u)/${LABEL}" 2>/dev/null || true
launchctl kickstart -k "gui/$(id -u)/${LABEL}" 2>/dev/null || launchctl load "$PLIST"

echo "OK: LaunchAgent ${LABEL}"
echo "  plist  = ${PLIST}"
echo "  config = ${CONFIG_FILE}"
echo "  logs   = ${LOG_OUT}"
echo ""
echo "launchctl list | grep cloudflared:"
launchctl list | grep -i cloudflared || echo "(pas encore listé — attendre 1–2s)"
echo ""
echo "--- plist ---"
cat "$PLIST"
