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

Infra existante : `docker-compose.prod.yml` (rotation des logs Docker
`10m × 5` par service), workflow GitHub `deploy.yml` (push sur `main` →
SSH → rebuild → health checks).

## Ce que vous devez fournir (bloquant)

1. **VPS** : accès SSH (hôte, utilisateur, clé) + secrets GitHub
   `SERVER_HOST`, `SERVER_USER`, `SERVER_SSH_KEY`.
2. **DNS** : 4 enregistrements A → IP du VPS : `@`, `www`, `api`, `app`,
   `admin` (5 avec www). Caddy émet les certificats tout seul ensuite.
3. **Postgres** : soit le Postgres du VPS (créer base + utilisateur
   `afterlead`), soit une URL managée. Mot de passe fort.
4. **SMTP** : hôte/utilisateur/mot de passe (invitations, e-mails).
5. **Shopify Partner** : client id/secret de l’app + domaines autorisés
   (`https://api.afterlead.io/apps/shopify/callback`).
6. **S3** : bucket + clés (catalogue vitrine, images).
7. **Clés transporteurs** (quand prêtes) : Shipper et Intigo — voir
   `docs/CARRIER_TESTS.md` (smokes + test 1 commande).
8. **Super admin** : e-mail/mot de passe initiaux
   (`npm run admin:create-super` côté backend).

## Secrets de production (frais, jamais ceux de dev)

```bash
scripts/prod/gen-env.sh            # crée backend/.env.production (chmod 600)
```

Génère `JWT_SECRET`, `APP_CREDENTIALS_ENCRYPTION_KEY`, `OAUTH_STATE_SECRET`
(aléatoires 48 octets hex) et le squelette des domaines. Le script refuse
d’écraser un fichier existant : changer `APP_CREDENTIALS_ENCRYPTION_KEY`
rend les identifiants déjà chiffrés illisibles.

## Migrations

À chaque déploiement, **avant** de démarrer le nouveau conteneur :

```bash
cd backend
DATABASE_URL=... npx prisma migrate deploy
```

Ne jamais lancer `prisma migrate dev` en production. Une migration qui
échoue bloque le déploiement (le conteneur précédent continue de servir).

## Sauvegardes + test de restauration

```bash
# Quotidien (cron : 15 2 * * *)
scripts/prod/backup-db.sh          # pg_dump gzip, rétention 14 jours
# Test de restauration (1×/mois, cron : 0 4 1 * *)
scripts/prod/restore-test.sh       # restaure dans afterlead_restore_test,
                                   # compte tenants/orders/migrations, supprime
```

Variables : `ENV_FILE` (défaut `backend/.env.production`), `BACKUP_DIR`
(défaut `/var/backups/afterlead`), `BACKUP_KEEP_DAYS`.

## Monitoring, alertes, erreurs

- **Santé** : `GET https://api.afterlead.io/health` + `scripts/prod/health-check.sh`
  (4 domaines). Brancher sur UptimeRobot/Better Stack (alerte < 5 min).
- **Alertes métier** : le Monitoring plateforme (AppsObservability)
  remonte déjà les alertes runtime (P1/P2) dans l’admin.
- **Erreurs applicatives** : à brancher — fournir un DSN Sentry ;
  l’API loggue en JSON structuré en attendant (stdout Docker, rotation
  en place). Ne pas activer de service tiers sans DSN fourni.
- **Logs** : Docker `json-file` 10 Mo × 5 fichiers/service ; Caddy
  `/var/log/caddy/*.log` (rotation 50 Mo × 10).
- **Rate limits** : déjà actifs côté API (`ThrottlerModule`, garde par
  tenant) ; Caddy peut ajouter une limite par IP si besoin.

## Procédure de déploiement

1. `git pull` sur le VPS (branche `main`).
2. Sauvegarde : `scripts/prod/backup-db.sh`.
3. Migrations : `prisma migrate deploy`.
4. `docker compose -f docker-compose.prod.yml build` puis `up -d`.
5. `scripts/prod/health-check.sh` — tout doit être OK.
6. Rollback : `git checkout <commit précédent>` + rebuild ; ne jamais
   « dé-migrer » : corriger par une migration suivante.

Le workflow `.github/workflows/deploy.yml` automatise 1→5 sur push `main`.
