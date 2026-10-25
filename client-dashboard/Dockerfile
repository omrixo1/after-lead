# Build context = repo root (docker-compose.prod.yml)
FROM node:20-alpine AS builder
WORKDIR /app

ARG VITE_API_URL=https://api.afterlead.io
ENV VITE_API_URL=$VITE_API_URL

COPY package.json package-lock.json ./
COPY packages/ui/package.json ./packages/ui/
COPY frontend/package.json ./frontend/
COPY client-dashboard/package.json ./client-dashboard/
COPY backend/package.json ./backend/

RUN npm ci

COPY packages/ui ./packages/ui
COPY client-dashboard ./client-dashboard

WORKDIR /app/client-dashboard
RUN npm run build

FROM nginx:alpine AS production
COPY --from=builder /app/client-dashboard/dist /usr/share/nginx/html
COPY client-dashboard/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/health >/dev/null || exit 1
CMD ["nginx", "-g", "daemon off;"]
