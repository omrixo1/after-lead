#!/usr/bin/env bash
# Génère backend/.env.production avec des secrets FRAIS (jamais réutiliser
# ceux de dev). Refuse d'écraser un fichier existant.
# Usage : scripts/prod/gen-env.sh [chemin-cible]
set -euo pipefail

TARGET="${1:-backend/.env.production}"
if [ -e "$TARGET" ]; then
  echo "ERREUR : $TARGET existe déjà — je refuse d'écraser des secrets en place." >&2
  echo "Supprimez-le manuellement si vous voulez vraiment régénérer (les connexions chiffrées existantes deviendront illisibles)." >&2
  exit 1
fi

gen() { openssl rand -hex 48; }

cat > "$TARGET" <<EOF
# ── After Lead — PRODUCTION (généré le $(date -u +%Y-%m-%dT%H:%M:%SZ)) ──
# Secrets régénérés : ne jamais committer ce fichier.

# Base de données (VPS : Postgres local ou managé)
DATABASE_URL=postgresql://afterlead:CHANGE_ME@127.0.0.1:5432/afterlead
DIRECT_URL=postgresql://afterlead:CHANGE_ME@127.0.0.1:5432/afterlead
PRISMA_USE_DIRECT_URL=1

# Secrets FRAIS (générés par scripts/prod/gen-env.sh)
JWT_SECRET=$(gen)
APP_CREDENTIALS_ENCRYPTION_KEY=$(gen)
OAUTH_STATE_SECRET=$(gen)

# Domaines publics
BACKEND_URL=https://api.afterlead.io
BACKEND_PUBLIC_URL=https://api.afterlead.io
FRONTEND_PUBLIC_URL=https://app.afterlead.io
ADMIN_PUBLIC_URL=https://admin.afterlead.io
PUBLIC_APP_URL=https://app.afterlead.io
CORS_ORIGINS=https://app.afterlead.io,https://afterlead.io
ADMIN_CORS_ORIGINS=https://admin.afterlead.io

# E-mail transactionnel (à fournir)
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM=After Lead <no-reply@afterlead.io>

# Shopify (app du Partner Dashboard — à fournir)
SHOPIFY_API_VERSION=2026-10
SHOPIFY_SCOPES=read_orders,write_orders,read_products,read_inventory,write_inventory,write_merchant_managed_fulfillment_orders,unauthenticated_read_product_listings,read_themes

# S3 (catalogue vitrine + images — à fournir)
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_REGION=eu-north-1
AWS_BUCKET_NAME=
AWS_S3_PUBLIC_BASE_URL=

# Divers (à fournir si utilisés)
PEXELS_API_KEY=
FEATURE_INTERNAL_DELIVERY=false
EOF

chmod 600 "$TARGET"
echo "OK : $TARGET créé (permissions 600)."
echo "Reste à remplir : mot de passe DATABASE_URL, SMTP_*, identifiants Shopify/S3."
