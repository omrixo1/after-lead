#!/usr/bin/env bash
# prisma migrate deploy en prod — one-shot node:20-alpine + prisma@6.19.3.
#
# IMPORTANT : ne jamais passer backend/.env avec `docker --env-file` —
# Docker conserve les guillemets → DATABASE_URL="…" → Prisma P1013.
# On monte backend/ et Prisma charge .env via dotenv (guillemets retirés).
# Même principe que scripts/prod/backup-db.sh (pas d’--env-file).
#
# Uniquement `migrate deploy`. Jamais migrate dev / reset / db push.
# Ne lit jamais migrations_pending/.
#
# Usage (depuis la racine du repo) :
#   scripts/prod/migrate-db.sh
# Variables : ENV_FILE (défaut backend/.env), PRISMA_VERSION (défaut 6.19.3)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BACKEND_DIR="$ROOT/backend"
ENV_FILE="${ENV_FILE:-$BACKEND_DIR/.env}"
PRISMA_VERSION="${PRISMA_VERSION:-6.19.3}"
NODE_IMAGE="${MIGRATE_NODE_IMAGE:-node:20-alpine}"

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
echo "  mount: $BACKEND_DIR → /backend (Prisma lit ${ENV_IN_MOUNT} lui-même)"

# network host : accès pooler Supabase depuis le VPS (souvent nécessaire).
# Volume anonyme sur /backend/node_modules : masque le node_modules hôte
# (sinon c12/jiti cassés dans le conteneur alpine).
#
# NEVER `npm install` inside /backend: package.json depends on workspace
# `@afterlead/shared@*` which is not on the public registry → E404.
# Install prisma + pg in an isolated /tmp tree instead.
docker run --rm --network host \
  -v "$BACKEND_DIR:/backend" \
  -v /backend/node_modules \
  -w /backend \
  -e "PRISMA_VERSION=$PRISMA_VERSION" \
  "$NODE_IMAGE" \
  sh -c '
    set -euo pipefail
    if [ "'"$ENV_IN_MOUNT"'" != ".env" ]; then
      cp "'"$ENV_IN_MOUNT"'" .env
    fi
    TOOLS=/tmp/afterlead-migrate-tools
    mkdir -p "$TOOLS"
    cd "$TOOLS"
    npm init -y >/dev/null 2>&1
    npm install --no-fund --no-audit --no-package-lock \
      "pg@8.13.1" "prisma@${PRISMA_VERSION}"
    export PATH="$TOOLS/node_modules/.bin:$PATH"
    # ESM ignores NODE_PATH — prisma-migrate-deploy.mjs loads pg via createRequire(MIGRATE_TOOLS).
    export MIGRATE_TOOLS="$TOOLS"
    # Prefer the prisma binary we just installed (not npx → workspace package.json).
    export PRISMA_BIN="$TOOLS/node_modules/.bin/prisma"
    cd /backend
    # Ne jamais toucher migrations_pending/ — migrate deploy ne les lit pas.
    # Wrapper applies CREATE INDEX CONCURRENTLY outside Prisma'\''s transaction
    # (needed on a fresh project; no-op when those migrations are already applied).
    node scripts/prisma-migrate-deploy.mjs
  '

echo "OK : migrate deploy terminé (no-op si rien de pending)"
