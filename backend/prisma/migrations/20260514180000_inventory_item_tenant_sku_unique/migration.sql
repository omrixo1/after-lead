-- Per-tenant SKU uniqueness (same SKU allowed for different tenants).
DROP INDEX IF EXISTS "InventoryItem_sku_key";

CREATE UNIQUE INDEX IF NOT EXISTS "InventoryItem_tenantId_sku_key"
  ON "InventoryItem" ("tenantId", "sku");
