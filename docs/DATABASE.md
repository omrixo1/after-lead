# Base de données

## Règle d’or (développement)

**Par défaut : Postgres local via Postgres.app** (`127.0.0.1:5432`, user/db `afterlead`).  
Docker `postgres` profile remains optional. Nest refuses a remote `DATABASE_URL` / `DIRECT_URL` outside `localhost` / `127.0.0.1` (unless `ALLOW_REMOTE_DB=1`).

**Prefer Postgres.app for day-to-day work** when possible (egress). When you need live merchant data, switch to Supabase with guards below.

### Bascule locale ↔ Supabase

```bash
# Prod Supabase (fallback URLs: backend/.env.supabase)
# Runtime DATABASE_URL = transaction pooler :6543 ?pgbouncer=true&connection_limit=8&pool_timeout=20
# DIRECT_URL           = session pooler :5432 (migrations only)
# Sets ALLOW_REMOTE_DB=1, DISABLE_BACKGROUND_JOBS=true, PRISMA_USE_DIRECT_URL=0
npm run db:use-supabase

# Future separate dev project (URLs in backend/.env.local — gitignored):
#   SUPABASE_DEV_DATABASE_URL / SUPABASE_DEV_DIRECT_URL
npm run db:use-supabase-dev

npm run db:use-local      # Postgres.app local (no Docker)
```

With `DISABLE_BACKGROUND_JOBS=true`, the local API does **not** run crons/workers. External Shopify / carrier / Woo webhook registration is blocked locally (`external-webhook-guard`). Every `@Cron` / `@Interval` also goes through `runScheduledJob()`.

Startup logs: `DB host=… mode=supabase_transaction` and `Supabase project=<ref> target=prod|dev`.

`seed` / `migrate dev` / `db:skeleton` / `seed:wms-demo` sont **refusés** si le host DB n’est pas local. Sur Supabase : `npx prisma migrate deploy` uniquement.

## Migrations (baseline)

Une seule migration `prisma/migrations/20261014020000_init` rejoue le schéma actuel sur une DB **vide** (`prisma migrate deploy`).

Sur une DB déjà peuplée après squash :

```bash
npx prisma migrate resolve --applied 20261014020000_init
```

CI : `.github/workflows/migrate-check.yml` (Postgres frais → `migrate deploy` + seed).

## Développement

```bash
# Postgres.app on :5432 (DB afterlead). Optional: docker compose --profile dev up -d postgres
npm run db:use-local
cd backend
cp .env.local.example .env   # si besoin
npm run db:local             # migrate + seed sur afterlead
npm run start:dev
```

Compte seed : `owner@local.test` / `LocalDev!2026Aa`.

### Tests Jest → `afterlead_test`

```bash
npm run db:test-setup   # crée afterlead_test + migrate
npm test                # charge backend/.env.test (jamais .env) + refuse host non local / nom ≠ *_test
npm run verify          # idem via test:api
```

`npm run verify` peut tourner pendant `npm run dev:api` : le backend est compilé dans
`backend/dist-verify` (`build:verify`, jamais `backend/dist`), et `@afterlead/shared` est compilé
dans `dist-staging/` puis synchronisé vers `dist/` fichier par fichier (atomique, seulement si le
contenu change — `dist/` n’est jamais vidé).

Jest (`jest.setup-env.js` + `PrismaService`) et les scripts d’écriture test
(`db:seed-10k`, `db:seed-status-fixtures`, `dashboard:perf`) exigent **localhost**
et un nom de base se terminant par **`_test`**.

### Ports dev et serveurs de test temporaires

- **Dev normal** : `npm run dev:api` (Nest, port **5001**) + `npm run dev` (merchant-app 3003) / admin (3004).
  Le proxy Vite `/api` vise **uniquement** `DEV_API_ORIGIN` (`/dev-api-port.mjs`).
  Ne pas mettre `VITE_API_URL` / `VITE_DEV_API_PROXY` dans `merchant-app/.env` ou `admin-dashboard/.env` :
  `VITE_API_URL` n’existe que pour le build prod (build-arg Docker, `docker-compose.prod.yml`).
- **Serveurs de test** (captures, vérifs UI, scripts Playwright) : jamais sur 5001, jamais sur Supabase.

```bash
npm run build:api              # le serveur de test lance backend/dist/main
npm run test-server:api        # API sur TEST_API_PORT (5099), DB locale `afterlead` (dérivée de backend/.env.test)
npm run test-server:app        # merchant-app sur TEST_APP_PORT (3005) → proxy 5099
npm run test-server:admin      # admin sur TEST_ADMIN_PORT (3007) → proxy 5099
# surcharges : TEST_API_PORT, TEST_APP_PORT, TEST_ADMIN_PORT, TEST_DATABASE_URL (Postgres local uniquement)
```

Garde-fous (`AFTERLEAD_TEST_SERVER=1`) — chacun refuse de démarrer si la cible est le port dev 5001
ou si `DATABASE_URL` / `DIRECT_URL` n’est pas un Postgres local (Supabase refusé) :
`scripts/test-server.mjs`, le mode test des `vite.config.ts` (merchant + admin) et le boot Nest
(`backend/src/common/dev-api-port.ts` → `testServerRefusal`). Données de test : tenant `wms-demo` uniquement.

Pollution e2e sur une DB distante (inventaire dry-run, puis suppression manuelle) :

```bash
# lit DIRECT_URL de backend/.env (ex. Supabase) — dry-run par défaut
npm run db:cleanup-test-pollution
CONFIRM_CLEANUP_TEST_POLLUTION=YES npm run db:cleanup-test-pollution -- --execute
```

Comptes protégés (jamais touchés) : `omrixo@erp.com`, `omri@erp.com`,
`omrixo.dali97@gmail.com`, `walid@erp.com`, `test@afterlead.io`, `test@gmail.com`.

Reset mot de passe (bcrypt 12 + tokenVersion + audit) :

```bash
npm run user:set-password -- --email omrixo@erp.com
```

### Copier un tenant depuis Supabase (manuel)

```bash
# 1. Remplir backend/.env.supabase (voir .env.supabase.example)
# 2. Passer SOURCE_DATABASE_URL explicitement + confirmer YES :
SOURCE_DATABASE_URL="$(grep '^DIRECT_URL=' .env.supabase | cut -d= -f2- | tr -d '"')" \
  npm run db:copy-from-supabase
# filtres : COPY_SHOP=… COPY_TENANT_SLUG=vea  COPY_YES=1 (CI)
```

## Production (déploiement)

Sur le VPS / CI de prod, les secrets injectent `DATABASE_URL` / `DIRECT_URL` (souvent Supabase).  
`NODE_ENV=production` → le garde-fou localhost ne s’applique pas.

| Mode | URL | Quand |
|---|---|---|
| **Session pooler** | `…pooler.supabase.com:5432` sans `pgbouncer=true` | `DIRECT_URL` / migrations |
| **Direct** | `db.…supabase.com:5432` | IPv6 / IP allow-list |
| **Transaction pooler** | `:6543` + `pgbouncer=true&connection_limit=8&pool_timeout=20` | Production runtime |

`npm run dev:api` (`backend/scripts/dev-api.cjs`) : with a remote DB, the local API runs on the session pooler (`DIRECT_URL` :5432, `connection_limit=3`) with `PRISMA_TX_TIMEOUT_MS=30000`, for this process only. Production keeps :6543 and 5 s.

Au démarrage : `DB host=… port=… database=… mode=…` (+ project ref when Supabase).

- `DATABASE_URL` — Nest runtime when `PRISMA_USE_DIRECT_URL=0`  
- `DIRECT_URL` — Prisma `directUrl` (migrate); also Nest runtime if `PRISMA_USE_DIRECT_URL` ≠ `0`  
- `ALLOW_REMOTE_DB=1` — required for local Nest against Supabase  
- `PRISMA_TX_TIMEOUT_MS` — dev only: default interactive-transaction timeout for a local API on a remote DB (ignored when `NODE_ENV=production`, which keeps Prisma's 5 s)  
- `SUPABASE_ACTIVE_TARGET` — `local` \| `prod` \| `dev` (set by switch scripts)
