# Déploiement After Lead — production

## Vue d’ensemble

| Service | Domaine | Conteneur | Port hôte (127.0.0.1) |
|---------|---------|-----------|------------------------|
| API Nest | `api.afterlead.io` | after-lead-backend | 5002 → 5001 |
| App marchand | `app.afterlead.io` | after-lead-frontend | 3003 → 80 |
| Admin plateforme | `admin.afterlead.io` | after-lead-admin | 3006 → 80 |
| Landing | `afterlead.io` | after-lead-landing | 3004 → 3000 |

Reverse proxy **Caddy** (`deploy/Caddyfile`) : HTTPS automatique
(Let’s Encrypt), gzip, journaux par domaine. Les conteneurs n’écoutent
que sur `127.0.0.1` ; Caddy est la seule porte d’entrée.

Infra : `docker-compose.prod.yml` (logs Docker `10m × 5`), workflow
GitHub `deploy.yml` (push `main` → SSH → rebuild → health checks).

Les images **backend**, **frontend** et **admin** se construisent avec le
**contexte racine** du repo (`package-lock.json` workspaces + `packages/ui`
pour les UIs). Les valeurs `VITE_*` passent uniquement en **build-args**
(pas de `COPY .env` dans les Dockerfiles) — voir `.env.production.example`
à la racine (`VITE_TURNSTILE_SITE_KEY` obligatoire ; secret Turnstile =
`TURNSTILE_SECRET_KEY` dans `backend/.env`).

## Ce que vous devez fournir (bloquant)

1. **VPS** : accès SSH + secrets GitHub `SERVER_HOST`, `SERVER_USER`,
   `SERVER_SSH_KEY`.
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
## Migrations (manuelles en prod)

Par défaut le conteneur backend **ne** lance **pas** `prisma migrate deploy`
(`RUN_MIGRATIONS=false`). Après un backup :

```bash
cd /var/www/after-lead
# Option A — hors Docker (recommandé)
set -a && source backend/.env && set +a
cd backend && npx prisma migrate deploy && cd ..

# Option B — one-shot dans l’image déjà buildée
docker compose -f docker-compose.prod.yml run --rm --entrypoint sh \
  after-lead-backend -c 'npx prisma migrate deploy'
```

Pour forcer les migrations au démarrage du service (déconseillé sans
backup) : `RUN_MIGRATIONS=true` dans `backend/.env` ou l’environnement
hôte avant `up`.

Ne jamais lancer `prisma migrate dev` en production.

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

# 2) Migrations manuelles (après backup)
set -a && source backend/.env && set +a
( cd backend && npx prisma migrate deploy )

# 3) Build toutes les images prod
docker compose -f docker-compose.prod.yml build

# 4) Recreate (downtime minimal)
docker compose -f docker-compose.prod.yml up -d --remove-orphans

# 5) Santé
sleep 10
curl -fsS http://127.0.0.1:5002/health
curl -fsS http://127.0.0.1:3003/health
curl -fsS http://127.0.0.1:3006/health
scripts/prod/health-check.sh

# 6) Nettoyage images dangling
docker image prune -f
```

Build ciblé (ex. seulement app + admin + API) :

```bash
docker compose -f docker-compose.prod.yml build \
  after-lead-backend after-lead-frontend after-lead-admin
docker compose -f docker-compose.prod.yml up -d \
  after-lead-backend after-lead-frontend after-lead-admin
```

Vérification locale des builds (même commandes) :

```bash
docker compose -f docker-compose.prod.yml build \
  after-lead-frontend after-lead-admin after-lead-backend
```

Rollback : `git checkout <commit précédent>` + `build` + `up -d`.
Ne jamais « dé-migrer » : corriger par une migration suivante.

Le workflow `.github/workflows/deploy.yml` automatise pull → backup
conseillé hors CI → build → up → curls santé sur push `main`.
