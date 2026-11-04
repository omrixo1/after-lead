# Base de données

## Règle d’or (développement)

**Par défaut : Postgres local via Postgres.app** (`127.0.0.1:5432`, user/db `afterlead`).  
Docker `postgres` profile remains optional. Nest refuses a remote `DATABASE_URL` / `DIRECT_URL` outside `localhost` / `127.0.0.1` (unless `ALLOW_REMOTE_DB=1`).

**Never point local API at Supabase for day-to-day work** — that burns egress quota. Keep Supabase for production only.

### Bascule locale ↔ Supabase (même DB que la prod, sans marchands tiers)

```bash
# 1. Remplir dans backend/.env :
#    SUPABASE_DATABASE_URL, SUPABASE_DIRECT_URL
#    APP_CREDENTIALS_ENCRYPTION_KEY, OAUTH_STATE_SECRET  (identiques au serveur)
#    (fallback URLs : backend/.env.supabase)
npm run db:use-supabase   # backup .env, ALLOW_REMOTE_DB=1, DISABLE_BACKGROUND_JOBS=true
# Redémarrer l’API

npm run db:use-local      # Postgres.app local (no Docker)
```

Avec `DISABLE_BACKGROUND_JOBS=true`, l’API locale ne lance **pas** les crons/workers (log : `Background jobs disabled`). Seul le serveur prod exécute les jobs. Every `@Cron` / `@Interval` also goes through `runScheduledJob()` as a second guard.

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

Jest (`jest.setup-env.js` + `PrismaService`) et les scripts d’écriture test
(`db:seed-10k`, `db:seed-status-fixtures`, `dashboard:perf`) exigent **localhost**
et un nom de base se terminant par **`_test`**.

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
| **Session pooler** | `…pooler.supabase.com:5432` sans `pgbouncer=true` | Nest long-lived |
| **Direct** | `db.…supabase.com:5432` | IPv6 / IP autorisée |
| **Transaction pooler** | `:6543` + `pgbouncer=true` | À éviter pour Nest |

Au démarrage : `DB host=… port=… database=… mode=…`.

- `DATABASE_URL` — URL Prisma  
- `DIRECT_URL` — préférée au runtime si `PRISMA_USE_DIRECT_URL` ≠ `0`  
- `ALLOW_REMOTE_DB=1` — override du garde-fou localhost (dev uniquement, déconseillé)
