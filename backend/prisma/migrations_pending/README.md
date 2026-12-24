# Migrations en attente

**Rule:** every new SQL goes here first — never directly into `prisma/migrations/`.
Only move a folder into `prisma/migrations/` after the owner reviews the SQL and confirms it is applied (or ready for `migrate deploy`). Keep matching `@@index` / columns out of `schema.prisma` until the DB has them.

`migrate deploy` must **never** apply anything still under this folder.

## Parked (do not apply yet)

### `20261031170300_wms_enforce_location_not_null`

Pose `InventoryLevel.locationId NOT NULL`.

**Do not** move or apply until dry-run on prod dump OK, additive migrate + backfill applied, counts validated, and explicit product-owner OK.

### `20261101170000_manifest_lot_parity_schema`

Manifest ↔ lot schema parity (additive). Parked until product OK.

### `20261101170001_copy_lots_into_manifests`

Data copy lots → manifests. Parked (data risk / needs review).

### `20261207220000_tenant_archive_columns`

Tenant archive columns. Parked until product OK.

### `20261221180000_bundle_component_free`

`BundleComponent.free` — kit component « gratuit » (cost only, no revenue share). Additive, default false. Parked until product OK.

### `20261222130000_disable_legacy_call_outcomes`

JSON-only: set `enabled: false` on `rejected`, `out_of_zone`, `product_unavailable`, `delivery_refuse` in `TenantConfirmationSettings.callOutcomeRules` when `enabled` is missing. No schema change. Parked until product OK. Runtime defaults already hide these four.

### `20261222190000_handout_pack_plan_mixed`

`WmsHandout.packPlanMixed` JSONB nullable. Kit assembly plan `[{ templateId, parcels }]` for Dotations. Additive. Parked until product OK. Do not add the column to `schema.prisma` until the DB has it.

### `20261224220000_order_phone_normalized_idx`

`Order.phoneNormalized` + backfill from `customerPhone` + `CREATE INDEX CONCURRENTLY` on `(tenantId, phoneNormalized, createdAt)` for the confirmation 48 h same-phone lookup. Additive column; backfill writes existing rows. Parked until product OK. Do not add the column or index to `schema.prisma` until the DB has them. Apply the concurrent index by hand (`psql` / DIRECT_URL), not inside a Prisma transaction.

## Applied on new prod (sogddoq) — folders live under `prisma/migrations/`

- HR phases 1–3
- `variant_kit_state` (A) + `variant_kit_marker_cleanup` (B)
- `calendar_event_link`, `calendar_collections`
- `inventory_movement_balance_after` (column + empty-DB backfill; **`apply_reconcile` skipped** — nothing to reconcile)
- `enable_rls_public`
- `stock_variants_indexes`, `fk_indexes` (CONCURRENTLY — applied by hand on sogddoq)

Fresh DBs cannot use bare `prisma migrate deploy` for those two (Prisma wraps each
migration in a transaction → P3018). Use `node backend/scripts/prisma-migrate-deploy.mjs`
(db-test-setup, db-local, CI, prod migrate script). SQL files stay unchanged so
prod checksums match.

## Skipped companion SQL

- `inventory_movement_balance_after/apply_reconcile.sql` (+ report scripts) — not needed on empty DB; keep out of `prisma/migrations/`.
