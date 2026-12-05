#!/usr/bin/env bash
# Local only: keeps `npm run dev:api` (5001) alive.
#  - restarts it when it exits (crash, kill, OOM) after a short pause;
#  - health watchdog: in watch mode Nest keeps running after its child crashes, so /health failing
#    HEALTH_FAILS times in a row (after the boot grace) restarts the whole tree;
#  - every start / exit / signal is appended to backend/logs/dev-api.log with the exit code or signal.
# Stop: `touch backend/logs/dev-api.stop` (or kill the supervisor PID in backend/logs/dev-api-supervisor.pid).
set -u

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LOG_DIR="$ROOT/backend/logs"
# Dated append log (dev-api.cjs also tees here). Keep legacy path as a pointer note only.
LOG="$LOG_DIR/dev-api-$(date '+%Y%m%d').log"
STOP="$LOG_DIR/dev-api.stop"
PID_FILE="$LOG_DIR/dev-api-supervisor.pid"
PORT="${PORT:-5001}"
BOOT_GRACE_SEC="${BOOT_GRACE_SEC:-150}"
HEALTH_EVERY_SEC="${HEALTH_EVERY_SEC:-15}"
HEALTH_FAILS="${HEALTH_FAILS:-4}"
RESTART_PAUSE_SEC="${RESTART_PAUSE_SEC:-5}"

mkdir -p "$LOG_DIR"
rm -f "$STOP"
echo $$ > "$PID_FILE"

say() { echo "[supervisor $(date '+%Y-%m-%d %H:%M:%S')] $*" >> "$LOG"; }

CHILD=""
WATCHDOG=""

kill_tree() {
  local pid="$1" sig="${2:-TERM}"
  local kids
  kids="$(pgrep -P "$pid" 2>/dev/null || true)"
  for k in $kids; do kill_tree "$k" "$sig"; done
  kill -"$sig" "$pid" 2>/dev/null || true
}

# This repo's compiled API left listening on the port with no parent (launchd) = orphan of a dead watcher.
sweep_orphans() {
  local pid ppid cmd
  for pid in $(lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -t 2>/dev/null); do
    ppid="$(ps -o ppid= -p "$pid" 2>/dev/null | tr -d ' ')"
    cmd="$(ps -o command= -p "$pid" 2>/dev/null)"
    case "$cmd" in
      *"$ROOT/backend/dist/main"*)
        if [ "$ppid" = "1" ]; then
          say "killing orphaned API pid $pid (parent gone) still holding :$PORT"
          kill -TERM "$pid" 2>/dev/null; sleep 3; kill -KILL "$pid" 2>/dev/null
        fi
        ;;
    esac
  done
}

stop_all() {
  local why="$1"
  say "supervisor stopping ($why)"
  [ -n "$WATCHDOG" ] && kill "$WATCHDOG" 2>/dev/null
  [ -n "$CHILD" ] && kill_tree "$CHILD" TERM
  sleep 2
  [ -n "$CHILD" ] && kill_tree "$CHILD" KILL
  sweep_orphans
  rm -f "$PID_FILE"
  exit 0
}

# A closing terminal / agent session must not take the API down.
trap 'say "received SIGHUP (ignored)"' HUP
trap 'stop_all SIGTERM' TERM
trap 'stop_all SIGINT' INT

say "supervisor started (pid $$, port $PORT)"
sweep_orphans
while [ ! -f "$STOP" ]; do
  started=$(date +%s)
  (cd "$ROOT" && exec node backend/scripts/dev-api.cjs) >> "$LOG" 2>&1 &
  CHILD=$!
  say "dev:api started (pid $CHILD)"

  (
    sleep "$BOOT_GRACE_SEC"
    fails=0
    while kill -0 "$CHILD" 2>/dev/null; do
      if curl -s -o /dev/null --max-time 10 "http://localhost:$PORT/health"; then
        fails=0
      else
        fails=$((fails + 1))
        if [ "$fails" -ge "$HEALTH_FAILS" ]; then
          say "watchdog: /health failed $fails times in a row — restarting dev:api (pid $CHILD)"
          kill_tree "$CHILD" TERM
          sleep 5
          kill_tree "$CHILD" KILL
          exit 0
        fi
      fi
      sleep "$HEALTH_EVERY_SEC"
    done
  ) &
  WATCHDOG=$!

  wait "$CHILD"
  code=$?
  # `wait` also returns when a trapped signal (SIGHUP) arrives: keep waiting while the child lives.
  while kill -0 "$CHILD" 2>/dev/null; do
    wait "$CHILD"
    code=$?
  done
  kill "$WATCHDOG" 2>/dev/null
  wait "$WATCHDOG" 2>/dev/null
  WATCHDOG=""
  uptime=$(( $(date +%s) - started ))
  if [ "$code" -gt 128 ]; then
    sig=$((code - 128))
    say "dev:api exited: killed by signal $sig ($(kill -l "$sig" 2>/dev/null || echo '?')) after ${uptime}s"
  else
    say "dev:api exited: code $code after ${uptime}s"
  fi
  CHILD=""
  sweep_orphans
  [ -f "$STOP" ] && break
  # Crash loop at boot: back off instead of hammering the pooler.
  if [ "$uptime" -lt 30 ]; then sleep 30; else sleep "$RESTART_PAUSE_SEC"; fi
done
say "stop file found — supervisor exiting"
rm -f "$PID_FILE"
