# Build context = repo root (docker-compose.prod.yml)
FROM node:20-alpine AS builder
WORKDIR /app

# Public Vite vars — injectées au build (jamais via COPY .env)
ARG VITE_API_URL=https://api.afterlead.io
ARG VITE_TURNSTILE_SITE_KEY
ARG VITE_LANDING_URL=https://afterlead.io
ARG VITE_ADMIN_PUBLIC_URL=https://admin.afterlead.io
ARG VITE_API_FETCH_PREFIX=
ENV VITE_API_URL=$VITE_API_URL \
    VITE_TURNSTILE_SITE_KEY=$VITE_TURNSTILE_SITE_KEY \
    VITE_LANDING_URL=$VITE_LANDING_URL \
    VITE_ADMIN_PUBLIC_URL=$VITE_ADMIN_PUBLIC_URL \
    VITE_API_FETCH_PREFIX=$VITE_API_FETCH_PREFIX

RUN if [ -z "$VITE_TURNSTILE_SITE_KEY" ]; then \
      echo "ERROR: VITE_TURNSTILE_SITE_KEY is required for frontend Docker build (set in root .env / compose build.args)." >&2; \
      exit 1; \
    fi \
 && if [ -z "$VITE_API_URL" ]; then \
      echo "ERROR: VITE_API_URL is required for frontend Docker build." >&2; \
      exit 1; \
    fi

COPY package.json package-lock.json ./
COPY packages/ui/package.json ./packages/ui/
COPY packages/shared/package.json ./packages/shared/
COPY frontend/package.json ./frontend/
COPY client-dashboard/package.json ./client-dashboard/
COPY backend/package.json ./backend/

RUN npm ci

COPY packages/ui ./packages/ui
COPY packages/shared ./packages/shared
RUN npm run build -w @afterlead/shared

COPY frontend ./frontend
COPY dev-api-port.mjs ./dev-api-port.mjs
COPY dev-api-port.d.mts ./dev-api-port.d.mts

WORKDIR /app/frontend
RUN npm run build

FROM nginx:alpine AS production
COPY --from=builder /app/frontend/dist /usr/share/nginx/html
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/health >/dev/null || exit 1
CMD ["nginx", "-g", "daemon off;"]
