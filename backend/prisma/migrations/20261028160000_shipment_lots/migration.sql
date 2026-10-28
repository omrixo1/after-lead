-- CreateEnum
CREATE TYPE "ShipmentLotStatus" AS ENUM ('OPEN', 'CLOSED', 'HANDED_OVER', 'DONE', 'CANCELLED');

-- AlterTable TenantShippingSettings
ALTER TABLE "TenantShippingSettings" ADD COLUMN IF NOT EXISTS "lotsEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TenantShippingSettings" ADD COLUMN IF NOT EXISTS "lotsDefaultCapacity" INTEGER NOT NULL DEFAULT 30;
ALTER TABLE "TenantShippingSettings" ADD COLUMN IF NOT EXISTS "lotsGroupByGovernorate" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TenantShippingSettings" ADD COLUMN IF NOT EXISTS "lotsAutoPrintOnClose" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable Order
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "lotId" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "lotBoxIndex" INTEGER;

-- CreateTable ShipmentLot
CREATE TABLE IF NOT EXISTS "ShipmentLot" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "status" "ShipmentLotStatus" NOT NULL DEFAULT 'OPEN',
    "carrierAccountId" TEXT,
    "warehouseId" TEXT,
    "capacity" INTEGER NOT NULL DEFAULT 30,
    "boxCount" INTEGER NOT NULL DEFAULT 1,
    "governorate" TEXT,
    "createdById" TEXT,
    "closedAt" TIMESTAMP(3),
    "handedOverAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "doneAt" TIMESTAMP(3),
    "manifestId" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ShipmentLot_pkey" PRIMARY KEY ("id")
);

-- CreateTable ShipmentLotScanToken
CREATE TABLE IF NOT EXISTS "ShipmentLotScanToken" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenPrefix" TEXT NOT NULL,
    "rawToken" TEXT,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "replacedById" TEXT,
    CONSTRAINT "ShipmentLotScanToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ShipmentLot_tenantId_ref_key" ON "ShipmentLot"("tenantId", "ref");
CREATE INDEX IF NOT EXISTS "ShipmentLot_tenantId_status_idx" ON "ShipmentLot"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "ShipmentLot_tenantId_createdAt_idx" ON "ShipmentLot"("tenantId", "createdAt");
CREATE INDEX IF NOT EXISTS "ShipmentLot_carrierAccountId_idx" ON "ShipmentLot"("carrierAccountId");
CREATE INDEX IF NOT EXISTS "ShipmentLot_warehouseId_idx" ON "ShipmentLot"("warehouseId");
CREATE INDEX IF NOT EXISTS "ShipmentLot_manifestId_idx" ON "ShipmentLot"("manifestId");

CREATE UNIQUE INDEX IF NOT EXISTS "ShipmentLotScanToken_tokenHash_key" ON "ShipmentLotScanToken"("tokenHash");
CREATE INDEX IF NOT EXISTS "ShipmentLotScanToken_tenantId_lotId_idx" ON "ShipmentLotScanToken"("tenantId", "lotId");
CREATE INDEX IF NOT EXISTS "ShipmentLotScanToken_lotId_revokedAt_idx" ON "ShipmentLotScanToken"("lotId", "revokedAt");

CREATE INDEX IF NOT EXISTS "Order_lotId_idx" ON "Order"("lotId");

ALTER TABLE "ShipmentLot" DROP CONSTRAINT IF EXISTS "ShipmentLot_tenantId_fkey";
ALTER TABLE "ShipmentLot" ADD CONSTRAINT "ShipmentLot_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShipmentLot" DROP CONSTRAINT IF EXISTS "ShipmentLot_carrierAccountId_fkey";
ALTER TABLE "ShipmentLot" ADD CONSTRAINT "ShipmentLot_carrierAccountId_fkey" FOREIGN KEY ("carrierAccountId") REFERENCES "CarrierAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ShipmentLot" DROP CONSTRAINT IF EXISTS "ShipmentLot_warehouseId_fkey";
ALTER TABLE "ShipmentLot" ADD CONSTRAINT "ShipmentLot_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ShipmentLotScanToken" DROP CONSTRAINT IF EXISTS "ShipmentLotScanToken_tenantId_fkey";
ALTER TABLE "ShipmentLotScanToken" ADD CONSTRAINT "ShipmentLotScanToken_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShipmentLotScanToken" DROP CONSTRAINT IF EXISTS "ShipmentLotScanToken_lotId_fkey";
ALTER TABLE "ShipmentLotScanToken" ADD CONSTRAINT "ShipmentLotScanToken_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "ShipmentLot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Order" DROP CONSTRAINT IF EXISTS "Order_lotId_fkey";
ALTER TABLE "Order" ADD CONSTRAINT "Order_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "ShipmentLot"("id") ON DELETE SET NULL ON UPDATE CASCADE;
