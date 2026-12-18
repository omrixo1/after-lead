#!/bin/sh
set -e
if [ "${RUN_MIGRATIONS}" = "true" ]; then
  echo "RUN_MIGRATIONS=true → prisma-migrate-deploy (CONCURRENTLY-safe)"
  node scripts/prisma-migrate-deploy.mjs
fi
exec node dist/main
