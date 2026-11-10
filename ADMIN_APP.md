# After Lead Admin (Super Admin)

## Structure

| Path | Rôle |
|------|------|
| `admin-dashboard/` | SPA Super Admin (Vite :3004, prod `admin.afterlead.io`) |
| `merchant-app/` | App marchand uniquement (`afterlead.io` / `app.afterlead.io`) |
| `packages/ui/` | `@afterlead/ui` — Button, Input, Badge, Dialog/Modal, DataTable, tokens |
| `backend/` | Nest — JWT `aud`, `/auth/platform/login`, `/platform/*` |

## Scripts (racine)

```bash
npm run dev:app      # merchant-app :3003
npm run dev:admin    # admin-dashboard :3004
npm run dev:api      # Nest
npm run dev          # les trois (concurrently)
npm run build:admin
npm run test:no-platform-in-merchant
```

## Env

**Backend**
- `FRONTEND_PUBLIC_URL` — CORS / redirects marchand
- `ADMIN_PUBLIC_URL` — CORS admin (ex. `http://localhost:3004` / `https://admin.afterlead.io`)
- `ADMIN_CORS_ORIGINS` — origines admin additionnelles
- `CORS_ORIGINS` — origines marchand additionnelles

**admin-dashboard**
- `VITE_API_URL` — build prod uniquement (build-arg Docker). En dev, le proxy Vite vise toujours `DEV_API_ORIGIN` (`/dev-api-port.mjs`) ; ne pas le mettre dans `.env`.
- `VITE_TURNSTILE_SITE_KEY`
- `VITE_ADMIN_PUBLIC_URL`

**merchant-app**
- `VITE_ADMIN_PUBLIC_URL` — lien « Utilisez admin.afterlead.io »

## Auth

| App | Login | Storage | JWT `aud` |
|-----|-------|---------|-----------|
| Merchant | `POST /auth/login` | `erp_access_token` | `app` |
| Admin | `POST /auth/platform/login` | `erp_admin_access_token` | `admin` |

- `/platform/*` refuse `aud=app` (403).
- Login admin refuse les comptes marchand (403) + rate-limit + audit.
- TOTP préparé : `POST /auth/admin/totp/setup|enable|verify` (pas encore obligatoire).

## Deploy

- `docker-compose.prod.yml` → service `after-lead-admin` (hôte **3006** → conteneur 80)
- `nginx-afterlead.conf` → `admin.afterlead.io` → `127.0.0.1:3006`
