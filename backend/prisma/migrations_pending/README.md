# Migrations en attente

**Rule:** every new SQL goes here first — never directly into `prisma/migrations/`.
Only move a folder into `prisma/migrations/` after the owner reviews the SQL and confirms it is applied (or ready for `migrate deploy`). Keep matching `@@index` / columns out of `schema.prisma` until the DB has them.

`migrate deploy` must **never** apply anything still under this folder.

## `20261215150000_stock_variants_indexes`

`CREATE INDEX CONCURRENTLY` for:

- `"Order"("tenantId", "status", "confirmedAt")`
- `"InventoryMovement"("tenantId", "variantId")`

Apply **by hand** on the session pooler (`DIRECT_URL`), one statement at a time (no wrapping transaction):

```bash
psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -f prisma/migrations_pending/20261215150000_stock_variants_indexes/migration.sql
```

Then `prisma migrate resolve --applied 20261215150000_stock_variants_indexes` after moving the folder into `migrations/`, and add the `@@index` lines back to `schema.prisma`.

## WMS `20261031170300_wms_enforce_location_not_null`

Pose `InventoryLevel.locationId NOT NULL` (renamed from `…170200…` to avoid collision with `wms_pack_missing_reason`).

**Do not** move or apply until:

1. dry-run on prod dump OK (`scripts/wms-phase1-dry-run.ts`)
2. additive migrate + backfill applied
3. counts / sum(onHand) / reserved / buckets validated
4. explicit product-owner OK
