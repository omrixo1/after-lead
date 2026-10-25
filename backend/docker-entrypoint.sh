#!/bin/sh
set -e
if [ "${RUN_MIGRATIONS}" = "true" ]; then
  echo "RUN_MIGRATIONS=true → prisma migrate deploy"
  npx prisma migrate deploy
fi
exec node dist/main
