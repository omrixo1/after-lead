# Migrations WMS en attente

`20261031170300_wms_enforce_location_not_null` pose `InventoryLevel.locationId NOT NULL`
(renommé depuis `…170200…` pour éviter collision avec `wms_pack_missing_reason`).

**Ne pas** la déplacer dans `prisma/migrations/` ni l’appliquer en prod tant que :

1. dry-run sur dump prod OK (`scripts/wms-phase1-dry-run.ts`)
2. migrate additive + backfill appliqués
3. comparaison counts / sum(onHand) / reserved / buckets validée
4. confirmation explicite du propriétaire produit

Procédure locale après OK :

```bash
cp -R prisma/migrations_pending/20261031170200_wms_enforce_location_not_null prisma/migrations/
npx prisma migrate deploy
```
