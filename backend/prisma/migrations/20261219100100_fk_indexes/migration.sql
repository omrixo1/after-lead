-- Missing FK leading-column indexes (from db-health report 2026-12-18).
-- Apply outside a transaction (psql / DIRECT_URL session :5432):
--   psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -f this file
-- Prisma migrate deploy cannot run CONCURRENTLY inside a transaction.
-- Keep these out of schema.prisma until applied (same pattern as stock indexes).
--
-- Skipped (already covered by a composite with that column first):
--   Order (tenantId, stageId) — @@index([tenantId, stageId]) already exists.

CREATE INDEX CONCURRENTLY IF NOT EXISTS "Order_stageId_idx"
  ON "Order" ("stageId");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "StockLayer_variantId_idx"
  ON "StockLayer" ("variantId");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "StockLayer_locationId_idx"
  ON "StockLayer" ("locationId");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "StockLayer_warehouseId_idx"
  ON "StockLayer" ("warehouseId");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "ShipmentPrepareJobItem_orderId_idx"
  ON "ShipmentPrepareJobItem" ("orderId");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "WmsHandoutLine_variantId_idx"
  ON "WmsHandoutLine" ("variantId");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "UpsellPointLedger_ruleSetId_idx"
  ON "UpsellPointLedger" ("ruleSetId");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "FinanceExpense_supplierId_idx"
  ON "FinanceExpense" ("supplierId");

CREATE INDEX CONCURRENTLY IF NOT EXISTS "FinancePurchase_supplierId_idx"
  ON "FinancePurchase" ("supplierId");
