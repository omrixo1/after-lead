-- Phase 1 shipping: carrier accounts, settings, order shipment fields, manifest extensions

CREATE TYPE "ShippingMode" AS ENUM ('SIMPLE', 'WAREHOUSE');
CREATE TYPE "LabelFormat" AS ENUM ('A6_THERMAL', 'A4_1', 'A4_4');

CREATE TABLE "CarrierAccount" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "carrierKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "credentialsEnc" TEXT NOT NULL DEFAULT '',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "warehouseId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CarrierAccount_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CarrierAccount_tenantId_idx" ON "CarrierAccount"("tenantId");
CREATE INDEX "CarrierAccount_tenantId_carrierKey_idx" ON "CarrierAccount"("tenantId", "carrierKey");
CREATE INDEX "CarrierAccount_tenantId_isDefault_idx" ON "CarrierAccount"("tenantId", "isDefault");
CREATE INDEX "CarrierAccount_warehouseId_idx" ON "CarrierAccount"("warehouseId");

ALTER TABLE "CarrierAccount" ADD CONSTRAINT "CarrierAccount_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CarrierAccount" ADD CONSTRAINT "CarrierAccount_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "TenantShippingSettings" (
    "tenantId" TEXT NOT NULL,
    "mode" "ShippingMode" NOT NULL DEFAULT 'SIMPLE',
    "dailyCutoffTime" TEXT NOT NULL DEFAULT '16:00',
    "labelFormat" "LabelFormat" NOT NULL DEFAULT 'A6_THERMAL',
    "defaultCarrierAccountId" TEXT,
    "senderName" TEXT,
    "senderPhone" TEXT,
    "senderAddress" TEXT,
    "senderCity" TEXT,
    "senderGov" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantShippingSettings_pkey" PRIMARY KEY ("tenantId")
);

ALTER TABLE "TenantShippingSettings" ADD CONSTRAINT "TenantShippingSettings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TenantShippingSettings" ADD CONSTRAINT "TenantShippingSettings_defaultCarrierAccountId_fkey" FOREIGN KEY ("defaultCarrierAccountId") REFERENCES "CarrierAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "carrierRef" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "carrierAccountId" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "shipmentSyncedAt" TIMESTAMP(3);
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "labelUrl" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "labelPdf" BYTEA;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "labelPrintedAt" TIMESTAMP(3);
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "printCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "pickupDate" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Order_tenantId_shipmentSyncedAt_idx" ON "Order"("tenantId", "shipmentSyncedAt");
CREATE INDEX IF NOT EXISTS "Order_carrierAccountId_idx" ON "Order"("carrierAccountId");
CREATE INDEX IF NOT EXISTS "Order_tenantId_trackingNumber_idx" ON "Order"("tenantId", "trackingNumber");

ALTER TABLE "Order" ADD CONSTRAINT "Order_carrierAccountId_fkey" FOREIGN KEY ("carrierAccountId") REFERENCES "CarrierAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ShippingManifest" ADD COLUMN IF NOT EXISTS "warehouseId" TEXT;
ALTER TABLE "ShippingManifest" ADD COLUMN IF NOT EXISTS "carrierAccountId" TEXT;
ALTER TABLE "ShippingManifest" ADD COLUMN IF NOT EXISTS "pickupDate" TIMESTAMP(3);
ALTER TABLE "ShippingManifest" ADD COLUMN IF NOT EXISTS "validatedAt" TIMESTAMP(3);
ALTER TABLE "ShippingManifest" ADD COLUMN IF NOT EXISTS "validatedById" TEXT;
ALTER TABLE "ShippingManifest" ADD COLUMN IF NOT EXISTS "locked" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "ShippingManifest_warehouseId_idx" ON "ShippingManifest"("warehouseId");
CREATE INDEX IF NOT EXISTS "ShippingManifest_carrierAccountId_idx" ON "ShippingManifest"("carrierAccountId");

ALTER TABLE "ShippingManifest" ADD CONSTRAINT "ShippingManifest_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ShippingManifest" ADD CONSTRAINT "ShippingManifest_carrierAccountId_fkey" FOREIGN KEY ("carrierAccountId") REFERENCES "CarrierAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
