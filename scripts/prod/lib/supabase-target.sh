#!/usr/bin/env bash
# Shared helpers for prod backup / migrate — never print secrets.
# shellcheck shell=bash

# Read KEY=value from an env file: strip quotes, ignore comments/blanks.
extract_env_value() {
  local key="$1" file="$2" line raw
  line="$(grep -E "^${key}=" "$file" | head -1 || true)"
  [ -n "${line:-}" ] || return 0
  raw="${line#*=}"
  raw="${raw#"${raw%%[![:space:]]*}"}"
  raw="${raw%"${raw##*[![:space:]]}"}"
  if [[ "$raw" == \"*\" ]]; then
    raw="${raw#\"}"
    raw="${raw%\"}"
  elif [[ "$raw" == \'*\' ]]; then
    raw="${raw#\'}"
    raw="${raw%\'}"
  fi
  printf '%s' "$raw"
}

# Host only (no user/password/query). Empty if unparseable.
db_url_host() {
  local url="$1"
  local rest host
  rest="${url#*@}"
  host="${rest%%/*}"
  host="${host%%:*}"
  host="${host%%\?*}"
  printf '%s' "$host"
}

# Supabase project ref from URL (postgres.<ref> user, or db.<ref>.supabase.co).
supabase_project_ref() {
  local url="$1" user host
  # postgresql://USER:pass@host/...
  user="${url#*://}"
  user="${user%%:*}"
  user="${user%%@*}"
  if [[ "$user" == postgres.* ]]; then
    printf '%s' "${user#postgres.}"
    return 0
  fi
  host="$(db_url_host "$url")"
  if [[ "$host" == db.*.supabase.co ]]; then
    # db.<ref>.supabase.co
    local mid="${host#db.}"
    printf '%s' "${mid%.supabase.co}"
    return 0
  fi
  return 1
}

# Print host + ref (never the URL). Abort if EXPECTED_SUPABASE_REF missing or mismatch.
assert_expected_supabase_target() {
  local url="$1" label="${2:-database}"
  local host ref expected
  expected="${EXPECTED_SUPABASE_REF:-}"
  if [ -z "$expected" ]; then
    echo "ERREUR : EXPECTED_SUPABASE_REF requis (ex. sogddoqrarcddzvrmtav)" >&2
    exit 1
  fi
  host="$(db_url_host "$url")"
  if ! ref="$(supabase_project_ref "$url")"; then
    echo "ERREUR : impossible d’extraire le project ref Supabase depuis ${label}" >&2
    echo "  host=${host:-?}" >&2
    exit 1
  fi
  echo "→ ${label} target: host=${host} ref=${ref}"
  if [ "$ref" != "$expected" ]; then
    echo "ERREUR : ref Supabase « ${ref} » ≠ EXPECTED_SUPABASE_REF « ${expected} » — abort" >&2
    exit 1
  fi
}
