# Déploiement After Lead — production

## Vue d’ensemble

| Service | Domaine | Service Compose | Conteneur (projet `after-lead`) | Port hôte (127.0.0.1) |
|---------|---------|-----------------|----------------------------------|------------------------|
| API Nest | `api.afterlead.io` | `after-lead-backend` | `after-lead-after-lead-backend-1` | 5002 → 5001 |
| App marchand | `app.afterlead.io` | `after-lead-frontend` | `after-lead-after-lead-frontend-1` | 3003 → 80 |
| Admin plateforme | `admin.afterlead.io` | `after-lead-admin` | `after-lead-after-lead-admin-1` | 3006 → 80 |
| Landing | `afterlead.io` | `after-lead-landing` | `after-lead-after-lead-landing-1` | 3004 → 3000 |

`docker compose … build|up` takes the **service** name (`after-lead-backend`).
`docker stats`, `docker exec`, `docker logs` take the **container** name
(`after-lead-after-lead-backend-1`).

Reverse proxy **Caddy** (`deploy/Caddyfile`) : HTTPS automatique
(Let’s Encrypt), gzip, journaux par domaine. Les conteneurs n’écoutent
que sur `127.0.0.1` ; Caddy est la seule porte d’entrée.

Infra : `docker-compose.prod.yml` (logs Docker `10m × 5`), workflow
GitHub `deploy.yml` (Verify → build images on Actions → GHCR → SSH
`docker compose pull` + recreate → health checks). Le CPU du VPS ne
build plus jamais.

Les images **backend**, **frontend** et **admin** se construisent avec le
**contexte racine** du repo (`package-lock.json` workspaces + `packages/ui`
pour les UIs). Les valeurs `VITE_*` passent uniquement en **build-args**
(pas de `COPY .env` dans les Dockerfiles) — voir `.env.production.example`
à la racine (`VITE_TURNSTILE_SITE_KEY` obligatoire ; secret Turnstile =
`TURNSTILE_SECRET_KEY` dans `backend/.env`).

## Ce que vous devez fournir (bloquant)

1. **VPS** : accès SSH + secrets GitHub `SERVER_HOST`, `SERVER_USER`,
   `SERVER_SSH_KEY`, `DEPLOY_NOTICE_TOKEN` (même valeur que
   `DEPLOY_NOTICE_TOKEN` dans `backend/.env` sur le VPS).
2. **DNS** : A → IP du VPS pour `@`, `www`, `api`, `app`, `admin`.
3. **Postgres** : URL de prod (mot de passe fort).
4. **SMTP**, **Shopify Partner**, **S3**, clés transporteurs (voir
   `docs/CARRIER_TESTS.md`).
5. **Super admin** : `npm run admin:create-super` côté backend.

## Secrets de production (frais, jamais ceux de dev)

```bash
scripts/prod/gen-env.sh            # crée backend/.env.production (chmod 600)
# Sur le VPS, le compose lit backend/.env (copier / linker le fichier prod).

# Vite (build frontend + admin) — fichier lu par docker compose pour ${…}
cp .env.production.example .env   # puis renseigner VITE_TURNSTILE_SITE_KEY
# ou : docker compose --env-file .env.production -f docker-compose.prod.yml build
```

Génère `JWT_SECRET`, `APP_CREDENTIALS_ENCRYPTION_KEY`, `OAUTH_STATE_SECRET`.
Le script refuse d’écraser un fichier existant.
## Postgres / Supabase poolers (prod)

Sur le VPS, `backend/.env` doit séparer **runtime Nest** et **migrate/backup** :

| Variable | Port / mode | Usage |
|----------|-------------|--------|
| `DATABASE_URL` | Transaction pooler `:6543` + `pgbouncer=true&connection_limit=10` (prod runtime floor **20**, cap 30) | Nest runtime (long-lived) |
| `DIRECT_URL` | Session pooler `:5432` | Migrations + backup/restore only |
| `PRISMA_USE_DIRECT_URL` | `0` | Nest must **not** prefer `DIRECT_URL` at runtime |

Exemple (mots de passe / project ref à substituer) :

```bash
# Runtime — transaction pooler (pgbouncer)
DATABASE_URL="postgresql://postgres.<ref>:<pwd>@aws-0-<region>.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=10"
# Migrations / backup — session pooler
DIRECT_URL="postgresql://postgres.<ref>:<pwd>@aws-0-<region>.pooler.supabase.com:5432/postgres"
PRISMA_USE_DIRECT_URL=0
```

**Pourquoi :** le session pooler (`:5432`) plafonne ~15 clients (`EMAXCONNSESSION`).
Si Nest tourne dessus, `migrate deploy` (et le backup) n’obtiennent plus de
slot. Le transaction pooler `:6543` est fait pour beaucoup de connexions
courtes ; Prisma migrate / `pg_dump` restent sur `DIRECT_URL` (session).

Au démarrage, si `NODE_ENV=production` et que l’URL runtime utilise le port
`5432`, l’API log un **warning** (mauvaise config).

Les **transactions interactives** Prisma (ex. publish layout WMS) ne marchent
pas sur le transaction pooler : Nest les exécute via `DIRECT_URL` (session)
tout en gardant le reste du trafic sur `:6543`.

`scripts/prod/migrate-db.sh` et `backup-db.sh` lisent `backend/.env` (Prisma
`directUrl` / extraction URL) — pas `docker --env-file`.

## Migrations (automatiques dans le deploy)

Le workflow `.github/workflows/deploy.yml` applique les migrations **après
le backup et avant tout restart** :

1. `scripts/prod/backup-db.sh` (obligatoire si le commit touche
   `backend/prisma/migrations/`).
2. `scripts/prod/migrate-db.sh` → one-shot `node:20-alpine` +
   `prisma@6.19.3`, **`migrate deploy` uniquement**.
   En cas d’`EMAXCONNSESSION`, le workflow **retente 3 fois** avec 20 s
   d’attente avant d’abandonner.
3. Pull GHCR images tagged with the verified SHA → recreate → health (rollback to `afterlead/<svc>:previous`).

**Pas de `docker --env-file`** : Docker garde les guillemets du `.env` et
casse `DATABASE_URL` (Prisma P1013). Le script **monte `backend/`** et
laisse Prisma charger `.env` via dotenv (même idée que
`backup-db.sh`, qui extrait l’URL en retirant les guillemets — il n’utilise
pas non plus `--env-file`).

Si `migrate deploy` échoue (hors retries `EMAXCONNSESSION` épuisés) : le job
s’arrête, **aucun service n’est redémarré**, les conteneurs courants restent
en ligne. Si rien n’est pending (ex. migration déjà appliquée), l’étape est
un **no-op** réussi.

Interdit en prod : `migrate dev`, `migrate reset`, `db push`, et tout
contenu de `migrations_pending/`.

CI : `scripts/check-destructive-migrations.mjs` (via
`migrate-check.yml`) refuse `DROP TABLE` / `DROP COLUMN` /
`ALTER COLUMN … TYPE` / `RENAME` sauf si le dossier de migration contient
un fichier `DESTRUCTIVE_APPROVED`.

Manuel (urgence) :

```bash
cd /var/www/after-lead
scripts/prod/backup-db.sh
scripts/prod/migrate-db.sh
```

`RUN_MIGRATIONS=true` au démarrage du conteneur reste déconseillé (pas de
backup gate).

## Sauvegardes + test de restauration

```bash
# Quotidien (cron : 15 2 * * *)
scripts/prod/backup-db.sh
# Test de restauration (1×/mois, cron : 0 4 1 * *)
scripts/prod/restore-test.sh
```

Variables : `ENV_FILE` (défaut `backend/.env.production`), `BACKUP_DIR`
(défaut `/var/backups/afterlead`), `BACKUP_KEEP_DAYS`.

## Monitoring

- Santé API : `GET https://api.afterlead.io/health`
- Santé UI : `GET https://app.afterlead.io/health`,
  `GET https://admin.afterlead.io/health`
- Script : `scripts/prod/health-check.sh`
- Logs Docker `json-file` 10 Mo × 5 ; Caddy `/var/log/caddy/*.log`

## Procédure de déploiement (exacte)

Sur le VPS, depuis la racine du repo (`/var/www/after-lead`) :

```bash
set -euo pipefail
cd /var/www/after-lead

git pull origin main

# 1) Backup DB
scripts/prod/backup-db.sh

# 2) Migrations (mount backend/ — Prisma lit .env ; pas --env-file)
scripts/prod/migrate-db.sh

# 3) Pull the GHCR images for this SHA (never build on the VPS)
export AFTERLEAD_IMAGE_TAG="$(git rev-parse HEAD)"
docker compose -f docker-compose.prod.yml pull

# 4) Recreate (downtime minimal)
docker compose -f docker-compose.prod.yml up -d --no-build --remove-orphans

# 5) Santé (API : requête réelle AuthSession)
sleep 10
curl -fsS http://127.0.0.1:5002/health
curl -fsS http://127.0.0.1:3003/health
curl -fsS http://127.0.0.1:3006/health
scripts/prod/health-check.sh

# 6) Nettoyage images dangling
docker image prune -f
```

From 08:00 to 19:00 Africa/Tunis, Verify still builds and pushes GHCR
images, but the SSH deploy waits until 19:00. Hotfix: Actions →
**Deploy AfterLead to Production** → Run workflow → **deploy now**.

Rollback : recreate from `afterlead/<svc>:previous` (tagged by the
deploy script before pull). Ne jamais « dé-migrer » : corriger par une
migration suivante.

Mémoire API (Chromium PDF) et bascule d’urgence :

```bash
# Watch RSS / limit (1g hard cap on after-lead-backend)
docker stats after-lead-after-lead-backend-1

# PDF renderer: PDF_RENDERER=html (default) | legacy (PDFKit, no Chromium)
# Set in backend/.env on the VPS, then recreate only this service:
docker compose -f docker-compose.prod.yml up -d --no-deps --force-recreate after-lead-backend
```

Le workflow `.github/workflows/deploy.yml` déploie le SHA vérifié
(`git checkout --detach`) s’il descend du commit en prod, même si `main`
a avancé. Il écrit `/var/www/after-lead/DEPLOYED_SHA` ; `GET /health`
l’expose dans `version`.

Au début du SSH, le workflow appelle `POST /internal/deploy-notice`
(`deploy_started`) avec `DEPLOY_NOTICE_TOKEN`. Les onglets connectés
voient la bannière de mise à jour (SSE `/deploy-notice/stream`). À la
fin (succès ou rollback) il envoie `deploy_finished`. Filet de sécurité :
la bannière disparaît après 10 minutes.
