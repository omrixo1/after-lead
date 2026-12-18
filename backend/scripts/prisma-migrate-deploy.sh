#!/usr/bin/env bash
# Thin shell entry → node wrapper (see prisma-migrate-deploy.mjs).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
exec node scripts/prisma-migrate-deploy.mjs
