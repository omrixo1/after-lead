-- Speeds listStockVariants: awaiting-stock filter + last-movement groupBy.
CREATE INDEX IF NOT EXISTS "Order_tenantId_status_confirmedAt_idx"
  ON "Order" ("tenantId", "status", "confirmedAt");

CREATE INDEX IF NOT EXISTS "InventoryMovement_tenantId_variantId_idx"
  ON "InventoryMovement" ("tenantId", "variantId");
