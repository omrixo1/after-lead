-- CreateEnum
CREATE TYPE "InventorySourceMode" AS ENUM ('ERP_MANAGED', 'CHANNEL_SYNC');

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN "inventorySourceMode" "InventorySourceMode" NOT NULL DEFAULT 'ERP_MANAGED';
ALTER TABLE "Tenant" ADD COLUMN "shopifyInitialStockImportedAt" TIMESTAMP(3);
