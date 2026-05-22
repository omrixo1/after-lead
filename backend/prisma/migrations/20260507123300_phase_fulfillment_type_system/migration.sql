-- CreateEnum
CREATE TYPE "FulfillmentType" AS ENUM ('FULFILLMENT_CENTER', 'LIVRAISON_EXTERNE', 'LIVRAISON_INTERNE');

-- AlterTable
ALTER TABLE "ShopifyOrderArchive" ADD COLUMN     "fulfillmentType" "FulfillmentType";

-- AlterTable
ALTER TABLE "ShopifyStore" ADD COLUMN     "fulfillmentType" "FulfillmentType";

-- CreateTable
CREATE TABLE "FulfillmentConfig" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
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
CREATE UNIQUE INDEX "FulfillmentConfig_tenantId_key" ON "FulfillmentConfig"("tenantId");

-- CreateIndex
CREATE INDEX "FulfillmentConfig_type_idx" ON "FulfillmentConfig"("type");

-- AddForeignKey
ALTER TABLE "FulfillmentConfig" ADD CONSTRAINT "FulfillmentConfig_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
