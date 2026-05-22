-- Partial unique: one row per (tenantId, sku) only when sku IS NOT NULL (Postgres allows multiple NULL sku).
DROP INDEX IF EXISTS "InventoryItem_tenantId_sku_key";

CREATE UNIQUE INDEX IF NOT EXISTS "InventoryItem_tenantId_sku_unique"
  ON "InventoryItem" ("tenantId", "sku")
  WHERE "sku" IS NOT NULL;
