# Build context = repo root (npm workspaces + package-lock.json racine)
FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/ui/package.json ./packages/ui/
COPY packages/shared/package.json ./packages/shared/
COPY merchant-app/package.json ./merchant-app/
COPY admin-dashboard/package.json ./admin-dashboard/
COPY backend/package.json ./backend/

RUN npm ci -w erp-backend --include-workspace-root

COPY packages/shared ./packages/shared
RUN npm run build -w @afterlead/shared

COPY backend ./backend
WORKDIR /app/backend
RUN npx prisma generate
# nest build → dist/** including dist/ops (not imported by main.ts; assert-ops-dist enforces)
RUN npm run build \
  && test -f dist/ops/shopify-webhooks-audit.js \
  && test -f dist/ops/shopify-webhooks-repair.js \
  && ls -la dist/ops
# Retirer les devDeps ; garder prisma (déplacé en dependencies)
WORKDIR /app
RUN npm prune --omit=dev -w erp-backend

FROM node:20-alpine AS production
WORKDIR /app
# Chromium pour HTML→PDF (étiquettes, picking, manifestes, étiquettes WMS) ; Noto Arabic pour les documents AR
RUN apk add --no-cache wget chromium nss freetype harfbuzz ca-certificates ttf-freefont font-noto-arabic \
  && rm -rf /var/cache/apk/*
# Alpine package « chromium » → /usr/bin/chromium
ENV PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium
ENV CHROMIUM_PATH=/usr/bin/chromium
# Unchanged copy of builder dist/ (must include ops/)
COPY --from=builder /app/backend/dist ./dist
COPY --from=builder /app/backend/package.json ./package.json
COPY --from=builder /app/backend/prisma ./prisma
COPY --from=builder /app/packages/shared ./packages/shared
# Root workspaces (peu de choses) puis overlay des deps backend (Nest, Prisma, …)
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/backend/node_modules ./node_modules
COPY --from=builder /app/backend/docker-entrypoint.sh ./docker-entrypoint.sh
RUN chmod +x ./docker-entrypoint.sh \
  && ln -sf /app/node_modules/.bin/prisma /usr/local/bin/prisma \
  && test -d ./node_modules/@nestjs/common \
  && test -d ./node_modules/@prisma/client \
  && test -e ./node_modules/.bin/prisma \
  && test -f ./dist/ops/shopify-webhooks-audit.js \
  && test -f ./dist/ops/shopify-webhooks-repair.js
ENV RUN_MIGRATIONS=false
EXPOSE 5001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:5001/health >/dev/null || exit 1
CMD ["./docker-entrypoint.sh"]
