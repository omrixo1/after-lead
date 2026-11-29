-- Bags put back on the shelf after a cancel still carry the old order's label.
ALTER TABLE "WmsPrepackStock" ADD COLUMN "labelsToRemove" INTEGER NOT NULL DEFAULT 0;

-- Nightly stock consistency check results (Monitoring).
CREATE TABLE "InventoryConsistencyReport" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mismatches" INTEGER NOT NULL,
    "report" JSONB NOT NULL,

    CONSTRAINT "InventoryConsistencyReport_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "InventoryConsistencyReport_tenantId_createdAt_idx" ON "InventoryConsistencyReport"("tenantId", "createdAt");

ALTER TABLE "InventoryConsistencyReport" ADD CONSTRAINT "InventoryConsistencyReport_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
