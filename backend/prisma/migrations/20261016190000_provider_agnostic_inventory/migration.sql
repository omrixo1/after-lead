-- Provider-agnostic inventory field renames (Shopify → generic external/channel).

ALTER TABLE "Warehouse" RENAME COLUMN "shopifyLocationId" TO "externalLocationId";
ALTER TABLE "Warehouse" RENAME COLUMN "shopifyLocationMissing" TO "externalLocationMissing";

ALTER TABLE "TenantInventorySettings" RENAME COLUMN "shopifyInventoryLocationId" TO "channelInventoryLocationId";
ALTER TABLE "TenantInventorySettings" RENAME COLUMN "pushStockToShopify" TO "pushStockToChannel";

DROP INDEX IF EXISTS "Warehouse_tenantId_shopifyLocationId_idx";
DROP INDEX IF EXISTS "Warehouse_tenantId_shopifyLocationMissing_idx";

CREATE INDEX IF NOT EXISTS "Warehouse_tenantId_externalLocationId_idx" ON "Warehouse"("tenantId", "externalLocationId");
CREATE INDEX IF NOT EXISTS "Warehouse_tenantId_externalLocationMissing_idx" ON "Warehouse"("tenantId", "externalLocationMissing");
