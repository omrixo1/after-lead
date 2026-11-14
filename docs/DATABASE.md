# Base de données

## Règle d’or (développement)

**Everything uses the Supabase DB from `backend/.env`**: `dev:api` (5001), review servers (5099 / 3005 / 3007),
reports and screenshots. Startup prints `DB host=… mode=…`. Nest refuses a remote URL unless `ALLOW_REMOTE_DB=1`.

**Automated tests** (`npm run verify`, jest, e2e) use the same Supabase database but only the Postgres
schema **`test`**, through the dedicated role **`afterlead_test`** (`backend/.env.test.local`, untracked).
The `public` schema (real app data, app.afterlead.io) is never touched by tests:

- `afterlead_test` has no privileges on `public`, `search_path=test`, `CONNECTION LIMIT 5`, `statement_timeout=30s`.
  Supavisor pools per role, so test connections never share server connections with prod.
- Guards refuse any URL whose `?schema=` is not `test`, or a remote host without the `afterlead_test` role:
  `scripts/load-env-test.cjs`, `jest.setup-env.js`, `jest.global-setup.js` (live `current_schema()` + no `public` access),
  `PrismaService` under Jest, `scripts/lib/assert-test-db.*`, `scripts/test-db.cjs`.
- Jest runs suites serially (`maxWorkers: 1`), `connection_limit=2` on the transaction pooler.

Postgres.app / Docker remain optional for `migrate dev`, `seed`, `db:skeleton` (`assert-local-db.sh`).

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

### Tests Jest → Supabase schema `test`

```bash
npm run db:test-setup -w erp-backend               # migrate deploy + status fixtures, schema "test" only
npm run db:test-setup -w erp-backend -- --reset    # empty schema "test" first (refuses "public")
npm run db:test-setup -w erp-backend -- --demo     # also seed the wms-demo tenant (review servers)
npm test                # backend/.env.test + .env.test.local (never .env); refuses schema ≠ test
npm run verify          # same via test:api
```

`backend/.env.test.local` (untracked, chmod 600) holds `DATABASE_URL` (transaction pooler :6543,
`pgbouncer=true&connection_limit=2&schema=test`) and `DIRECT_URL` (session pooler :5432,
`connection_limit=1&schema=test`) for the `afterlead_test.<project-ref>` user. Without it, local tests refuse
to run. CI (`verify.yml`) uses its own Postgres service with `?schema=test` (URLs in `backend/.env.test`).
Copy the file into each worktree (`ERP-wt/<branch>/backend/`).

`npm run verify` peut tourner pendant `npm run dev:api` : le backend est compilé dans
`backend/dist-verify` (`build:verify`, jamais `backend/dist`), et `@afterlead/shared` est compilé
dans `dist-staging/` puis synchronisé vers `dist/` fichier par fichier (atomique, seulement si le
contenu change — `dist/` n’est jamais vidé).

Jest (`jest.setup-env.js` + `PrismaService`) and the test write scripts
(`db:seed-10k`, `db:seed-status-fixtures`, `dashboard:perf`) require **`?schema=test`**
(plus the `afterlead_test` role on a remote host).

### Ports dev et serveurs de test temporaires

- **Dev normal** : `npm run dev:api` (Nest, port **5001**) + `npm run dev` (merchant-app 3003) / admin (3004).
  Le proxy Vite `/api` vise **uniquement** `DEV_API_ORIGIN` (`/dev-api-port.mjs`).
  Ne pas mettre `VITE_API_URL` / `VITE_DEV_API_PROXY` dans `merchant-app/.env` ou `admin-dashboard/.env` :
  `VITE_API_URL` n’existe que pour le build prod (build-arg Docker, `docker-compose.prod.yml`).
- **Review servers** (screenshots, UI checks, Playwright): never on 5001.

```bash
npm run build:api                          # the review API runs backend/dist/main
npm run test-server:api                    # API on TEST_API_PORT (5099), Supabase "public" from backend/.env
npm run test-server:api -- --test-schema   # same, on schema "test" (branches with unapplied migrations)
npm run test-server:app                    # merchant-app on TEST_APP_PORT (3005) → proxy 5099
npm run test-server:admin                  # admin on TEST_ADMIN_PORT (3007) → proxy 5099
# overrides: TEST_API_PORT, TEST_APP_PORT, TEST_ADMIN_PORT
```

Guards (`AFTERLEAD_TEST_SERVER=1`): each refuses to start if a target is the dev port 5001
(`scripts/test-server.mjs`, the test mode of both `vite.config.ts`, Nest boot `testServerRefusal`).
The review API prints `DB host=… schema=…`, forces `ALLOW_REMOTE_DB=1` + `DISABLE_BACKGROUND_JOBS=true`
(external webhook registration blocked) and checks read-only that every migration of the checkout is
applied in the target schema. A branch with unapplied migrations is refused on `public`: run
`npm run db:test-setup -w erp-backend -- --demo`, then `--test-schema`. Test data: `wms-demo` tenant only.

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
| **Transaction pooler** | `:6543` + `pgbouncer=true&connection_limit=8&pool_timeout=20` | Local Nest runtime (`db:use-supabase`) |

Au démarrage : `DB host=… port=… database=… mode=…` (+ project ref when Supabase).

- `DATABASE_URL` — Nest runtime when `PRISMA_USE_DIRECT_URL=0`  
- `DIRECT_URL` — Prisma `directUrl` (migrate); also Nest runtime if `PRISMA_USE_DIRECT_URL` ≠ `0`  
- `ALLOW_REMOTE_DB=1` — required for local Nest against Supabase  
- `SUPABASE_ACTIVE_TARGET` — `local` \| `prod` \| `dev` (set by switch scripts)
