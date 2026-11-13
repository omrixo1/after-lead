# Base de données

## Règle d’or (développement)

**Everything uses the Supabase DB from `backend/.env`**: `dev:api` (5001), the review servers
(5099 / 3005 / 3007), reports and screenshots. Schema **`public`** = real app data (app.afterlead.io).
`ALLOW_REMOTE_DB=1` and `DISABLE_BACKGROUND_JOBS=true` are set in `backend/.env`; each process prints
`DB host=… schema=… role=…` at startup.

**Automated tests** (`npm run verify`, Jest, e2e) use the same Supabase database but only the
Postgres schema **`test`** (see “Tests” below). `public` is never touched by tests.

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

`seed` / `migrate dev` / `db push` / `db:skeleton` / `seed:wms-demo` are **refused** unless the target
schema is `test` (`scripts/assert-test-schema.sh`; `backend/.env` targets `public`, so always refused).
Migrations on `public`: only the GitHub deploy (`prisma migrate deploy`).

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

### Tests (Jest / e2e / verify) → schema `test` on Supabase

`backend/.env.test` (gitignored, template `backend/.env.test.example`):

- `DATABASE_URL` = transaction pooler `:6543` `?pgbouncer=true&connection_limit=2&schema=test`
- `DIRECT_URL` = session pooler `:5432` `?schema=test&connection_limit=1` (migrations of the test schema,
  interactive transactions)
- Not the session pooler for queries: there every client connection holds a Postgres connection, Jest
  suites that don't disconnect pile up past the role cap, and Supabase then bans the machine's IP on
  :5432 after the failed connections (happened once). From a dev machine the transaction pooler costs
  ~390 ms per query, hence the remote-only timeouts below; expect ~35 min per verify.
- Role **`afterlead_test`** (never `postgres`): owns schema `test`, has no access to `public`, and its
  `search_path` is `test`. Required because Prisma applies `?schema=` as a session `SET search_path`,
  and through the transaction pooler that setting leaks to other clients of the same role — with the
  prod role, prod's unqualified raw SQL could land in `test`. Supavisor pools per role, so a separate
  role isolates it.

```bash
npm run db:test-setup -w erp-backend   # migrate deploy on schema test + status fixtures
npm run db:test-prepare -w erp-backend # + empty every table first (verify runs this)
npm run db:test-reset -w erp-backend   # DROP/CREATE schema test, then migrate (after migration drift)
npm test                               # loads backend/.env.test (never .env)
npm run verify                         # db:test-prepare, then test:api
```

The schema is shared by every worktree: run one verify at a time. On a remote test DB, Jest runs
suites serially with longer timeouts (Jest 60 s, Prisma interactive transactions 30 s), and the
millisecond budgets of latency tests are only asserted on CI / a local Postgres.

Guards (`backend/scripts/lib/assert-test-db.cjs`, mirrored in `src/prisma/db-url.ts`), applied by
`load-env-test.cjs`, `jest.setup-env.js`, `jest.global-setup.js` (live check: `current_schema()=test`,
`current_user=afterlead_test`, no USAGE on `public`), `PrismaService` under Jest, the reset/seed/cleanup
scripts:

- target schema must be `test` — any reset / cleanup / truncate on `public` is refused;
- remote: role `afterlead_test`, `connection_limit` ≤ 2 on `:6543` (plus `pgbouncer=true`) and
  ≤ 1 on the session pooler `:5432` (one server connection per client; the role is capped at 5);
- Jest runs serially on a remote DB (`maxWorkers: 1`, `maxConcurrency: 1`);
- `jest.environment.js` disconnects every PrismaClient a test file created (tracked through
  `jest.prisma-client.js`), even when the file's own `afterAll` never ran, so connections never
  pile up across suites;
- remote circuit breaker: after the first connection rejection (P1001, too many connections,
  auth failure…), every following suite fails without connecting. Supabase bans an IP after
  repeated rejected connections (Database settings → Network Bans to lift it).

CI (`verify.yml`) uses a throwaway Postgres container with `?schema=test` (same guard, no prod secrets).

`npm run verify` peut tourner pendant `npm run dev:api` : le backend est compilé dans
`backend/dist-verify` (`build:verify`, jamais `backend/dist`), et `@afterlead/shared` est compilé
dans `dist-staging/` puis synchronisé vers `dist/` fichier par fichier (atomique, seulement si le
contenu change — `dist/` n’est jamais vidé).

### Ports dev et serveurs de test temporaires

- **Dev normal** : `npm run dev:api` (Nest, port **5001**) + `npm run dev` (merchant-app 3003) / admin (3004).
  Le proxy Vite `/api` vise **uniquement** `DEV_API_ORIGIN` (`/dev-api-port.mjs`).
  Ne pas mettre `VITE_API_URL` / `VITE_DEV_API_PROXY` dans `merchant-app/.env` ou `admin-dashboard/.env` :
  `VITE_API_URL` n’existe que pour le build prod (build-arg Docker, `docker-compose.prod.yml`).
- **Review servers** (screenshots, UI checks, Playwright): never on 5001; same DB as `dev:api`
  (`backend/.env`, Supabase `public`) with background jobs off.

```bash
npm run build:api              # the review API runs backend/dist/main
npm run test-server:api        # API on TEST_API_PORT (5099), prints DB host/schema/role
npm run test-server:app        # merchant-app on TEST_APP_PORT (3005) → proxy 5099
npm run test-server:admin      # admin on TEST_ADMIN_PORT (3007) → proxy 5099
# overrides: TEST_API_PORT, TEST_APP_PORT, TEST_ADMIN_PORT
```

Guards (`AFTERLEAD_TEST_SERVER=1`) refuse to start on the dev port 5001, and the Nest boot also
refuses unless `DISABLE_BACKGROUND_JOBS=true`: `scripts/test-server.mjs`, the test mode of the
`vite.config.ts` files (merchant + admin) and `backend/src/common/dev-api-port.ts` → `testServerRefusal`.
Since this is live data: manual tests and screenshots on the demo tenant only.

Test pollution on `public` (read-only inventory; `--execute` is refused unless the schema is `test` —
deleting prod data needs a reviewed, explicitly approved one-off):

```bash
npm run db:cleanup-test-pollution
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
