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

## `20261215180000_inventory_movement_balance_after`

Adds `InventoryMovement.balanceAfter` (warehouse-available after the row) and forward-backfills it.

Scope = locations with `heldByUserId IS NULL` and code not in `COLIS-PRETS` / `STAGING-OUT`. Internal moves between in-scope locations are ⇄ (delta 0).

```bash
psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -f prisma/migrations_pending/20261215180000_inventory_movement_balance_after/migration.sql
```

Then run `report_negatives.sql` and `report_reconcile.sql` (final balanceAfter vs in-scope onHand). Review the reconcile report; only then run `apply_reconcile.sql` (opening ADJUST offsets). Move folder → `migrations/`, `prisma migrate resolve --applied`, then add `balanceAfter Int?` to `schema.prisma` and wire write-path. Until applied the UI hides « Disponible après ».

## `20261219100000_enable_rls_public`

Enables RLS on every `public` table (no FORCE, no policies) and
`REVOKE ALL` + `ALTER DEFAULT PRIVILEGES … REVOKE` for `anon` / `authenticated`.
Table owner (Prisma) is unaffected. Review before apply; not CONCURRENTLY.

```bash
psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -f prisma/migrations_pending/20261219100000_enable_rls_public/migration.sql
```

## `20261219100100_fk_indexes`

`CREATE INDEX CONCURRENTLY IF NOT EXISTS` for missing FK leading columns
(`Order.stageId`, `StockLayer` variant/location/warehouse, `ShipmentPrepareJobItem.orderId`,
`WmsHandoutLine.variantId`, `UpsellPointLedger.ruleSetId`, `FinanceExpense`/`FinancePurchase.supplierId`).
Skips `Order(tenantId, stageId)` (already present). Keep out of `schema.prisma` until applied.

```bash
psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -f prisma/migrations_pending/20261219100100_fk_indexes/migration.sql
```

## `20261216190000_calendar_collections`

Adds `CalendarCollection`, `CalendarUserPref`, and nullable `CalendarEvent.calendarId` (legacy `calendar` string kept). `ownerUserId` is nullable with `ON DELETE SET NULL` (never CASCADE) so deleting a user does not delete « Équipe ». Seeds « Mes événements » per user and one « Équipe » per tenant; backfills `calendarId` from personal/team.

```bash
psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -f prisma/migrations_pending/20261216190000_calendar_collections/migration.sql
```

Until applied: UI behind `VITE_CALENDAR_COLLECTIONS_ENABLED` + mock adapter (`VITE_CALENDAR_COLLECTIONS_API_LIVE≠true`). Do not add models to `schema.prisma` or Nest write-path until applied.

## WMS `20261031170300_wms_enforce_location_not_null`

Pose `InventoryLevel.locationId NOT NULL` (renamed from `…170200…` to avoid collision with `wms_pack_missing_reason`).

**Do not** move or apply until:

1. dry-run on prod dump OK (`scripts/wms-phase1-dry-run.ts`)
2. additive migrate + backfill applied
3. counts / sum(onHand) / reserved / buckets validated
4. explicit product-owner OK
