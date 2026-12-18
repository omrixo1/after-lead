#!/usr/bin/env bash
# prisma migrate deploy en prod — one-shot node:20-alpine + prisma@6.19.3.
#
# IMPORTANT : ne jamais passer backend/.env avec `docker --env-file` —
# Docker conserve les guillemets → DATABASE_URL="…" → Prisma P1013.
# On monte backend/ et Prisma charge .env via dotenv (guillemets retirés).
# Le wrapper prisma-migrate-deploy.mjs charge aussi DIRECT_URL/DATABASE_URL
# depuis backend/.env pour son client `pg` (sans les imprimer).
#
# Uniquement `migrate deploy`. Jamais migrate dev / reset / db push.
# Ne lit jamais migrations_pending/.
#
# Usage (depuis la racine du repo) :
#   EXPECTED_SUPABASE_REF=sogddoqrarcddzvrmtav scripts/prod/migrate-db.sh
# Variables : ENV_FILE (défaut backend/.env), PRISMA_VERSION (défaut 6.19.3),
#             EXPECTED_SUPABASE_REF (obligatoire)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
# shellcheck source=lib/supabase-target.sh
source "$ROOT/scripts/prod/lib/supabase-target.sh"

BACKEND_DIR="$ROOT/backend"
ENV_FILE="${ENV_FILE:-$BACKEND_DIR/.env}"
PRISMA_VERSION="${PRISMA_VERSION:-6.19.3}"
NODE_IMAGE="${MIGRATE_NODE_IMAGE:-node:20-alpine}"
TOOLS_VOLUME="${MIGRATE_TOOLS_VOLUME:-afterlead-migrate-tools}"

if [ ! -f "$ENV_FILE" ]; then
  echo "ERREUR : fichier env introuvable : $ENV_FILE" >&2
  exit 1
fi
if [ ! -d "$BACKEND_DIR/prisma/migrations" ]; then
  echo "ERREUR : migrations Prisma introuvables sous $BACKEND_DIR/prisma/migrations" >&2
  exit 1
fi
if ! command -v docker >/dev/null 2>&1; then
  echo "ERREUR : docker requis" >&2
  exit 1
fi

# Guard before any Docker / migrate work (host + ref only — never the URL).
TARGET_URL="$(extract_env_value DIRECT_URL "$ENV_FILE")"
if [ -z "${TARGET_URL:-}" ]; then
  TARGET_URL="$(extract_env_value DATABASE_URL "$ENV_FILE")"
fi
if [ -z "${TARGET_URL:-}" ]; then
  echo "ERREUR : DIRECT_URL / DATABASE_URL introuvable dans $ENV_FILE" >&2
  exit 1
fi
assert_expected_supabase_target "$TARGET_URL" "migrate"

# Si ENV_FILE ≠ backend/.env, copie temporaire pour que Prisma le trouve en cwd.
cleanup() {
  rm -f "$BACKEND_DIR/.env.migrate-tmp"
}
trap cleanup EXIT

ENV_IN_MOUNT=".env"
if [ "$(cd "$(dirname "$ENV_FILE")" && pwd)/$(basename "$ENV_FILE")" != "$(cd "$BACKEND_DIR" && pwd)/.env" ]; then
  echo "Note : $ENV_FILE ≠ backend/.env — copie temporaire pour Prisma"
  cp "$ENV_FILE" "$BACKEND_DIR/.env.migrate-tmp"
  ENV_IN_MOUNT=".env.migrate-tmp"
fi

echo "→ prisma migrate deploy (image=${NODE_IMAGE}, prisma@${PRISMA_VERSION})"
echo "  mount: $BACKEND_DIR → /backend (Prisma + wrapper lisent ${ENV_IN_MOUNT})"
echo "  tools volume: ${TOOLS_VOLUME}"

# Persist prisma+pg across deploys so we do not hit npm registry every time
# (ECONNRESET on Contabo is common). Fresh volume → install once with retries.
docker volume create "$TOOLS_VOLUME" >/dev/null

# network host : accès pooler Supabase depuis le VPS (souvent nécessaire).
# Volume anonyme sur /backend/node_modules : masque le node_modules hôte
# (sinon c12/jiti cassés dans le conteneur alpine).
#
# NEVER `npm install` inside /backend: package.json depends on workspace
# `@afterlead/shared@*` which is not on the public registry → E404.
docker run --rm --network host \
  -v "$BACKEND_DIR:/backend" \
  -v /backend/node_modules \
  -v "${TOOLS_VOLUME}:/tools" \
  -w /backend \
  -e "PRISMA_VERSION=$PRISMA_VERSION" \
  -e "EXPECTED_SUPABASE_REF=${EXPECTED_SUPABASE_REF}" \
  "$NODE_IMAGE" \
  sh -c '
    set -euo pipefail
    if [ "'"$ENV_IN_MOUNT"'" != ".env" ]; then
      cp "'"$ENV_IN_MOUNT"'" .env
    fi

    TOOLS=/tools
    mkdir -p "$TOOLS"
    cd "$TOOLS"

    need_install=0
    if [ ! -x "$TOOLS/node_modules/.bin/prisma" ] || [ ! -d "$TOOLS/node_modules/pg" ]; then
      need_install=1
    else
      cur="$("$TOOLS/node_modules/.bin/prisma" -v 2>/dev/null | head -1 || true)"
      case "$cur" in
        *"${PRISMA_VERSION}"*) ;;
        *) need_install=1 ;;
      esac
    fi

    if [ "$need_install" -eq 1 ]; then
      [ -f package.json ] || npm init -y >/dev/null 2>&1
      attempt=1
      max_attempts=4
      while [ "$attempt" -le "$max_attempts" ]; do
        echo "→ npm install pg + prisma@${PRISMA_VERSION} (attempt ${attempt}/${max_attempts})"
        set +e
        npm install --no-fund --no-audit --no-package-lock \
          "pg@8.13.1" "prisma@${PRISMA_VERSION}"
        npm_rc=$?
        set -e
        if [ "$npm_rc" -eq 0 ]; then
          break
        fi
        if [ "$attempt" -ge "$max_attempts" ]; then
          echo "ERREUR : npm install prisma/pg a échoué après ${max_attempts} tentatives (réseau)" >&2
          exit 1
        fi
        sleep $((attempt * 15))
        attempt=$((attempt + 1))
      done
    else
      echo "→ réutilise cache tools (prisma@${PRISMA_VERSION})"
    fi

    export MIGRATE_TOOLS="$TOOLS"
    export PRISMA_BIN="$TOOLS/node_modules/.bin/prisma"
    export PATH="$TOOLS/node_modules/.bin:$PATH"

    cd /backend
    # Ne jamais toucher migrations_pending/ — migrate deploy ne les lit pas.
    # Wrapper applies CREATE INDEX CONCURRENTLY outside Prisma'\''s transaction
    # (needed on a fresh project; no-op when those migrations are already applied).
    node scripts/prisma-migrate-deploy.mjs
  '

echo "OK : migrate deploy terminé (no-op si rien de pending)"
