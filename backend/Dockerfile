# Build context = repo root (npm workspaces + package-lock.json racine)
FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/ui/package.json ./packages/ui/
COPY frontend/package.json ./frontend/
COPY client-dashboard/package.json ./client-dashboard/
COPY backend/package.json ./backend/

RUN npm ci -w erp-backend --include-workspace-root

COPY backend ./backend
WORKDIR /app/backend
RUN npx prisma generate
RUN npm run build
# Matérialiser le client Prisma (souvent sous backend/node_modules en workspaces)
RUN mkdir -p /opt/prisma-client \
  && if [ -d node_modules/@prisma/client ]; then cp -a node_modules/@prisma /opt/prisma-client/; fi \
  && if [ -d node_modules/.prisma ]; then cp -a node_modules/.prisma /opt/prisma-client/; fi \
  && if [ -d /app/node_modules/@prisma/client ]; then cp -a /app/node_modules/@prisma /opt/prisma-client/; fi \
  && if [ -d /app/node_modules/.prisma ]; then cp -a /app/node_modules/.prisma /opt/prisma-client/; fi \
  && test -d /opt/prisma-client/@prisma/client

FROM node:20-alpine AS production
WORKDIR /app
RUN apk add --no-cache wget
COPY --from=builder /app/backend/dist ./dist
COPY --from=builder /app/backend/package.json ./package.json
COPY --from=builder /app/backend/prisma ./prisma
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /opt/prisma-client/@prisma ./node_modules/@prisma
COPY --from=builder /opt/prisma-client/.prisma ./node_modules/.prisma
COPY --from=builder /app/backend/docker-entrypoint.sh ./docker-entrypoint.sh
RUN chmod +x ./docker-entrypoint.sh \
  && ln -sf /app/node_modules/.bin/prisma /usr/local/bin/prisma || true \
  && test -d ./node_modules/@prisma/client
ENV RUN_MIGRATIONS=false
EXPOSE 5001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:5001/health >/dev/null || exit 1
CMD ["./docker-entrypoint.sh"]
