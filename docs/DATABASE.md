# Base de données

## Règle d’or (développement)

**Postgres local Docker est la seule DB de developpement.**  
Nest refuse de démarrer si `DATABASE_URL` / `DIRECT_URL` pointe hors `localhost` / `127.0.0.1` (sauf `ALLOW_REMOTE_DB=1`).

Les URLs Supabase vivent uniquement dans `backend/.env.supabase` (gitignored) — **jamais** chargées automatiquement.

## Migrations (baseline)

Une seule migration `prisma/migrations/20261014020000_init` rejoue le schéma actuel sur une DB **vide** (`prisma migrate deploy`).

Sur une DB déjà peuplée après squash :

```bash
npx prisma migrate resolve --applied 20261014020000_init
```

CI : `.github/workflows/migrate-check.yml` (Postgres frais → `migrate deploy` + seed).

## Développement

```bash
docker compose --profile dev up -d postgres
cd backend
cp .env.local.example .env   # si besoin
npm run db:local             # migrate + seed sur afterlead
npm run start:dev
```

Compte seed : `owner@local.test` / `LocalDev!2026Aa`.

### Tests Jest → `afterlead_test`

```bash
npm run db:test-setup   # crée afterlead_test + migrate
npm test                # refuse toute autre DB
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
