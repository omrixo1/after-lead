# ERP — API NestJS

API Nest — dev **5001**, UI dev **3003** ; prod Docker mappe hôte **5002→5001** (API) et **3003→80** (UI).

**Dev = Postgres local (Postgres.app, optionally Docker)** (voir `docs/DATABASE.md`). Nest refuse une DB distante hors `production` sauf `ALLOW_REMOTE_DB=1`. Prefer `npm run db:use-local` so day-to-day work never burns Supabase egress.

## Sécurité

1. **`x-api-key`** : obligatoire sur **toutes** les routes ; valeur = variable `API_KEY`.
2. **JWT** : après `POST /auth/login`, envoyer `Authorization: Bearer <token>` pour les routes protégées.
3. Ne commitez pas `.env` / `.env.supabase`. Les identifiants partagés dans un chat doivent être **regénérés**.

## Configuration (développement)

```bash
docker compose --profile dev up -d postgres
cd backend
cp .env.local.example .env   # DATABASE_URL → 127.0.0.1:5432/afterlead
npm run db:local
npm run start:dev
```

Variables minimales : `DATABASE_URL`, `DIRECT_URL` (local), `JWT_SECRET`, `APP_CREDENTIALS_ENCRYPTION_KEY`, `OAUTH_STATE_SECRET`.

URLs Supabase (prod/copie manuelle) → `backend/.env.supabase` uniquement (gitignored).

## Tests (Jest / e2e) — never production Supabase

Tests **must** use a separate local Postgres database whose name ends with `_test`
(default `afterlead_test` on `127.0.0.1`). They refuse to start if `DATABASE_URL` /
`DIRECT_URL` points at a Supabase / pooler host.

```bash
# One-time: create afterlead_test and apply migrations
npm run db:test-setup

# backend/.env.test (gitignored) — example:
# DATABASE_URL=postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead_test
# DIRECT_URL=postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead_test

npm test                 # loads .env.test via scripts/load-env-test.cjs
npm run verify           # same guard via jest.setup-env.js
```

Guard: `scripts/lib/assert-test-db.cjs` (called from `jest.setup-env.js` and
`load-env-test.cjs`). Do **not** point tests at the prod Supabase project, and do
not drop the leftover `test` schema on Supabase until tests are fully moved off it.

Le **compte super admin** est en base (`User.isSuperAdmin`) :

```bash
npm run create-super-admin -- admin@example.com 'votreMotDePasse'
```

## Tunnel Cloudflare (dev Shopify)

URL stable : **`https://api-dev.afterlead.io`** → `localhost:5001` (tunnel nommé `afterlead-dev`).

Les quick tunnels `*.trycloudflare.com` sont **deprecated** — ne plus utiliser `cloudflared tunnel --url`.

```bash
# One-shot (après cloudflared tunnel login sur afterlead.io)
npm run dev:tunnel:setup

# À chaque session de dev (garder ce process ouvert)
npm run dev:tunnel

# Puis redémarrer Nest SANS variable PUBLIC_API_URL déjà exportée dans le shell
# (sinon elle écrase backend/.env)
unset PUBLIC_API_URL
npm run start:dev
```

`dev:tunnel` écrit `PUBLIC_API_URL=https://api-dev.afterlead.io` dans `.env`.  
Shopify Dev Dashboard : App URL / Redirect / compliance = ce host (voir `docs/SHOPIFY_INTEGRATION.md`).

### Première fois — schéma local

```bash
npm install
npx prisma generate
npm run db:local          # migrate deploy + seed
npm run db:test-setup     # afterlead_test pour Jest
npm run start:dev
```

`db:ping` vérifie la connexion. Si `P1001` : `docker compose --profile dev up -d postgres`.

Prod / staging : secrets injectés sur le VPS (`NODE_ENV=production`). Détails : `docs/DATABASE.md`.


## Endpoints principaux

| Méthode | Route | Headers | Description |
|--------|-------|---------|-------------|
| POST | `/auth/login` | `x-api-key`, body `{ email, password }` | JWT |
| GET | `/auth/me` | `x-api-key`, `Authorization: Bearer …` | Profil |
| GET | `/roles` | idem | Liste des rôles « modules » |
| GET | `/users` | idem | Liste utilisateurs — **super admin** |
| POST | `/users/admins` | idem | Créer un admin — **super admin** |
| PATCH | `/users/:id/roles` | idem, body `{ roleIds: string[] }` | Rôles d’un admin — **super admin** |
| GET | `/companies` | idem | Sociétés dont le super admin connecté est **propriétaire** |
| GET | `/companies/:id` | idem | Détail — même périmètre |
| POST | `/companies` | idem, body `{ name, description?, logo?, phone? }` | Créer une société |
| PATCH | `/companies/:id` | idem | Mettre à jour |
| DELETE | `/companies/:id` | idem | Supprimer |

Les **admins** (`isSuperAdmin: false`) reçoivent des **rôles** liés aux futurs modules ERP. Le super admin ne peut pas recevoir de rôles modifiés via l’API (flag `isSuperAdmin`). Un super admin peut posséder **plusieurs sociétés** (`Company`).
