# WMS — procédure migration prod-safe

## Chaîne

| Étape | Emplacement | Contenu |
|-------|-------------|---------|
| **1a additive** | `prisma/migrations/20261031170000_wms_additive` | Tables, enums, settings, `locationId` **nullable**, pas de backfill |
| **1b backfill** | `prisma/migrations/20261031170100_wms_backfill` | Zones, `STOCK-GENERAL`, fill `locationId`, couches `MIGRATION`, drop unique warehouse → unique location |
| **1c enforce** | `prisma/migrations_pending/20261031170300_wms_enforce_location_not_null` | `locationId SET NOT NULL` — **après dry-run OK seulement** |

L’ancienne migration monolithique `20261031170000_wms_phase1_locations_fifo` a été retirée (jamais en prod).

## Sur un dump prod restauré

```bash
# 1. Restaurer le dump (exemple)
# pg_restore -d afterlead_wms_check dump.dump

# 2. Dry-run AVANT migrate (baseline)
cd backend
DATABASE_URL=... DIRECT_URL=... npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/wms-phase1-dry-run.ts \
  | tee /tmp/wms-dry-before.txt

# 3. Appliquer 1a + 1b uniquement
npx prisma migrate deploy

# 4. Dry-run / compare APRÈS
DATABASE_URL=... DIRECT_URL=... npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/wms-phase1-dry-run.ts \
  | tee /tmp/wms-dry-after.txt

# Doivent être identiques :
# - InventoryLevel rows
# - Sum onHand (all levels)
# - Totaux onHand / reserved / QC / damaged / safety / incoming par variantId
```

**Ne pas** copier `migrations_pending/…enforce…` en prod tant que le rapport n’est pas validé.

## Reset DB locale (nouvelle chaîne)

```bash
cd backend
# DB app + test
DATABASE_URL=postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead \
  npx prisma migrate reset --force
DATABASE_URL=postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead_test \
  npx prisma migrate reset --force

# Optionnel — apply enforce en local pour coller au schéma Prisma NOT NULL :
cp -R prisma/migrations_pending/20261031170300_wms_enforce_location_not_null prisma/migrations/
DATABASE_URL=... n px prisma migrate deploy
# (retirer le dossier de prisma/migrations si vous voulez rester aligné « pending »)
```

## Comportement `wmsEnabled=false`

- Stock toujours sur `STOCK-GENERAL` (un niveau / variante / WH) → maths équivalentes au pré-WMS.
- Écritures `StockLayer` best-effort (n’échouent jamais l’opération stock).
- Putaway / pick / pack / multi-casiers : gated `wmsEnabled`.
- Cron invariant : tenants `wmsEnabled` uniquement.
