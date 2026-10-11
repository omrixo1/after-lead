# After Lead — Owner Console

Console React interne pour le **propriétaire d’After Lead** (super admin plateforme).

## Stack

- React 19 + Vite 8
- TypeScript
- **Même UI que `frontend/`** — shadcn/radix, Nunito, tokens After Lead (`academy-ui`, thème clair/sombre)
- React Router · TanStack Query

## Démarrage

```bash
cd admin-dashboard
cp .env.example .env
# Renseigner VITE_API_KEY et VITE_TURNSTILE_SITE_KEY (mêmes valeurs que frontend/)
npm install
npm run dev
```

App disponible sur **http://localhost:3005**

## Configuration

| Variable | Description |
|----------|-------------|
| `PORT` | Port Vite dev/preview (défaut `3005`) |
| `VITE_API_KEY` | Clé API backend (`x-api-key`) |
| `VITE_TURNSTILE_SITE_KEY` | Cloudflare Turnstile (login) |
| `VITE_API_URL` | URL API (optionnel) |
| `VITE_DEV_API_PROXY` | Cible proxy dev (défaut `http://localhost:5002`) |

En dev, les appels passent par `/api` → proxy Vite vers le backend.

## Accès

Réservé aux comptes **`isSuperAdmin: true`**. Connexion via `/auth/login` du backend ERP.

## Pages

- **Vue d’ensemble** — KPIs tenants, wallet, activité récente
- **Tenants** — liste des marchands
- **Wallet plateforme** — solde + transactions (`GET /wallet/overview`)
- **Intégrations** — sync webhooks Shopify (`POST /admin/shopify/register-webhooks`)

## Build

```bash
npm run build
npm run preview
```
