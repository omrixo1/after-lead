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

### `20261228220000_upsell_points_aov_tiers`

Adds `UpsellPointsMethod.AOV_TIERS` and `UpsellPointsRuleSet.aovTiers` (JSONB, default `[]`). `AMOUNT` stays in the enum. Parked until product OK. No app code uses the new column until this SQL is applied.

### `20261229140000_variant_sellable_alone`

Adds `Variant.sellableAlone` (`BOOLEAN NOT NULL DEFAULT true`). Parked until product OK. No app code reads the column until this SQL is applied.

### `20261229150000_work_team_permission_keys`

Rewrites `WorkTeam.permissions` JSON from the old catalogue keys to the new page keys. Runtime also maps on read. Parked until product OK.


## Applied on new prod (sogddoq) — folders live under `prisma/migrations/`

- HR phases 1–3
- `variant_kit_state` (A) + `variant_kit_marker_cleanup` (B)
- `calendar_event_link`, `calendar_collections`
- `inventory_movement_balance_after` (column + empty-DB backfill; **`apply_reconcile` skipped** — nothing to reconcile)
- `enable_rls_public`
- `stock_variants_indexes`, `fk_indexes` (CONCURRENTLY — applied by hand on sogddoq)
- `bundle_component_free`, `disable_legacy_call_outcomes`, `handout_pack_plan_mixed`,
  `order_phone_normalized_idx` (CONCURRENTLY via prisma-migrate-deploy.mjs),
  `order_free_special_options`,
  `internal_release`

Fresh DBs cannot use bare `prisma migrate deploy` for CONCURRENTLY migrations (Prisma wraps each
migration in a transaction → P3018). Use `node backend/scripts/prisma-migrate-deploy.mjs`
(db-test-setup, db-local, CI, prod migrate script). SQL files stay unchanged so
prod checksums match.

## Skipped companion SQL

- `inventory_movement_balance_after/apply_reconcile.sql` (+ report scripts) — not needed on empty DB; keep out of `prisma/migrations/`.
