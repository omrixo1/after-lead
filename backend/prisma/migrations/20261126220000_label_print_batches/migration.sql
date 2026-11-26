-- Vérification des étiquettes par scan (« À étiqueter » → « Prêt à expédier »).
-- Additif : 2 nouvelles tables + 1 colonne avec valeur par défaut constante (métadonnée seule, sans réécriture).

-- Lot d'impression : une impression = un lot (« Lot #12 »).
CREATE TABLE "LabelPrintBatch" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "orderCount" INTEGER NOT NULL,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LabelPrintBatch_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LabelPrintBatchOrder" (
    "batchId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "scannedAt" TIMESTAMP(3),
    "scannedByUserId" TEXT,

    CONSTRAINT "LabelPrintBatchOrder_pkey" PRIMARY KEY ("batchId","orderId")
);

CREATE UNIQUE INDEX "LabelPrintBatch_tenantId_number_key" ON "LabelPrintBatch"("tenantId", "number");
CREATE INDEX "LabelPrintBatch_tenantId_createdAt_idx" ON "LabelPrintBatch"("tenantId", "createdAt");
CREATE INDEX "LabelPrintBatchOrder_orderId_idx" ON "LabelPrintBatchOrder"("orderId");

ALTER TABLE "LabelPrintBatch" ADD CONSTRAINT "LabelPrintBatch_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LabelPrintBatchOrder" ADD CONSTRAINT "LabelPrintBatchOrder_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "LabelPrintBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LabelPrintBatchOrder" ADD CONSTRAINT "LabelPrintBatchOrder_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Réglage « Vérifier par scan avant Prêt à expédier » : activé par défaut.
ALTER TABLE "TenantShippingSettings" ADD COLUMN "verifyLabelsByScan" BOOLEAN NOT NULL DEFAULT true;
