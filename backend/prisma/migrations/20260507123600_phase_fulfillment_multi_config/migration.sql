-- CreateEnum
CREATE TYPE "FulfillmentType" AS ENUM ('FULFILLMENT_CENTER', 'LIVRAISON_EXTERNE', 'LIVRAISON_INTERNE');

-- AlterTable
ALTER TABLE "InventoryItem" ADD COLUMN     "fulfillmentConfigId" TEXT;

-- AlterTable
ALTER TABLE "ShopifyOrderArchive" ADD COLUMN     "fulfillmentConfigId" TEXT,
ADD COLUMN     "fulfillmentType" "FulfillmentType";

-- AlterTable
ALTER TABLE "ShopifyStore" ADD COLUMN     "fulfillmentType" "FulfillmentType";

-- CreateTable
CREATE TABLE "FulfillmentConfig" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "type" "FulfillmentType",
    "fcName" TEXT,
    "fcApiUrl" TEXT,
    "fcApiKey" TEXT,
    "carrierName" TEXT,
    "carrierApiKey" TEXT,
    "driverCount" INTEGER,

    CONSTRAINT "FulfillmentConfig_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FulfillmentConfig_tenantId_idx" ON "FulfillmentConfig"("tenantId");

-- CreateIndex
CREATE INDEX "FulfillmentConfig_tenantId_isDefault_idx" ON "FulfillmentConfig"("tenantId", "isDefault");

-- CreateIndex
CREATE INDEX "FulfillmentConfig_type_idx" ON "FulfillmentConfig"("type");

-- CreateIndex
CREATE INDEX "InventoryItem_fulfillmentConfigId_idx" ON "InventoryItem"("fulfillmentConfigId");

-- CreateIndex
CREATE INDEX "ShopifyOrderArchive_fulfillmentConfigId_idx" ON "ShopifyOrderArchive"("fulfillmentConfigId");

-- AddForeignKey
ALTER TABLE "ShopifyOrderArchive" ADD CONSTRAINT "ShopifyOrderArchive_fulfillmentConfigId_fkey" FOREIGN KEY ("fulfillmentConfigId") REFERENCES "FulfillmentConfig"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FulfillmentConfig" ADD CONSTRAINT "FulfillmentConfig_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_fulfillmentConfigId_fkey" FOREIGN KEY ("fulfillmentConfigId") REFERENCES "FulfillmentConfig"("id") ON DELETE SET NULL ON UPDATE CASCADE;
