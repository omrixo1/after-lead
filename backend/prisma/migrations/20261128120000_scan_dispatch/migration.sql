-- « À étiqueter » : scan → envoi transporteur → bordereau.
-- Additif : 1 enum, 2 tables, 3 colonnes nullables (métadonnée seule, sans réécriture), 1 index.

CREATE TYPE "ShipmentScanItemStatus" AS ENUM ('SCANNED', 'SENDING', 'SENT', 'FAILED');

-- Lot de scan (brouillon par utilisateur, survit à la fermeture du modal).
CREATE TABLE "ShipmentScanBatch" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "carrierAccountId" TEXT,
    "prepareJobId" TEXT,
    "manifestId" TEXT,
    "sendKey" TEXT,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShipmentScanBatch_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ShipmentScanBatchItem" (
    "batchId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "status" "ShipmentScanItemStatus" NOT NULL DEFAULT 'SCANNED',
    "lastError" TEXT,
    "trackingNumber" TEXT,
    "scannedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "scannedByUserId" TEXT,
    "sentAt" TIMESTAMP(3),
    "snapshot" TEXT,

    CONSTRAINT "ShipmentScanBatchItem_pkey" PRIMARY KEY ("batchId","orderId")
);

CREATE INDEX "ShipmentScanBatch_tenantId_userId_closedAt_idx" ON "ShipmentScanBatch"("tenantId", "userId", "closedAt");
CREATE INDEX "ShipmentScanBatchItem_orderId_idx" ON "ShipmentScanBatchItem"("orderId");

ALTER TABLE "ShipmentScanBatch" ADD CONSTRAINT "ShipmentScanBatch_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShipmentScanBatchItem" ADD CONSTRAINT "ShipmentScanBatchItem_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ShipmentScanBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShipmentScanBatchItem" ADD CONSTRAINT "ShipmentScanBatchItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Job d'envoi transporteur d'un lot scanné.
ALTER TABLE "ShipmentPrepareJob" ADD COLUMN "scanBatchId" TEXT;

-- Bordereau (BRD-AAAAMMJJ-001) : préparé par + lot scanné source.
ALTER TABLE "ShippingManifest" ADD COLUMN "createdById" TEXT;
ALTER TABLE "ShippingManifest" ADD COLUMN "scanBatchId" TEXT;
CREATE INDEX "ShippingManifest_scanBatchId_idx" ON "ShippingManifest"("scanBatchId");
