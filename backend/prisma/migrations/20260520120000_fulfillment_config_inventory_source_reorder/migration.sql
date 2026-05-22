-- Zero-downtime data move: add FC columns + backfill from Tenant before dropping Tenant columns.

-- AlterTable
ALTER TABLE "FulfillmentConfig" ADD COLUMN "inventorySourceMode" "InventorySourceMode" NOT NULL DEFAULT 'ERP_MANAGED';
ALTER TABLE "FulfillmentConfig" ADD COLUMN "shopifyInitialStockImportedAt" TIMESTAMP(3);

-- Backfill per-tenant settings onto each fulfillment config row
UPDATE "FulfillmentConfig" AS fc
SET
  "inventorySourceMode" = t."inventorySourceMode",
  "shopifyInitialStockImportedAt" = t."shopifyInitialStockImportedAt"
FROM "Tenant" AS t
WHERE fc."tenantId" = t."id";

-- FulfillmentConfig.type required + default
UPDATE "FulfillmentConfig" SET "type" = 'LIVRAISON_INTERNE' WHERE "type" IS NULL;
ALTER TABLE "FulfillmentConfig" ALTER COLUMN "type" SET DEFAULT 'LIVRAISON_INTERNE';
ALTER TABLE "FulfillmentConfig" ALTER COLUMN "type" SET NOT NULL;

-- AlterTable
ALTER TABLE "ReorderRule" ADD COLUMN "reorderQuantity" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ReorderRule" ADD COLUMN "supplierId" TEXT;

-- AlterTable (Tenant columns obsolete after backfill)
ALTER TABLE "Tenant" DROP COLUMN "inventorySourceMode";
ALTER TABLE "Tenant" DROP COLUMN "shopifyInitialStockImportedAt";
