-- Phone-only lead import batches. Additive only.

CREATE TABLE IF NOT EXISTS "LeadImportBatch" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "boutiqueId" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "createdBy" TEXT NOT NULL,
  "counts" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LeadImportBatch_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "LeadImportBatch_tenantId_createdAt_idx"
  ON "LeadImportBatch" ("tenantId", "createdAt");
CREATE INDEX IF NOT EXISTS "LeadImportBatch_boutiqueId_idx"
  ON "LeadImportBatch" ("boutiqueId");

ALTER TABLE "LeadImportBatch"
  DROP CONSTRAINT IF EXISTS "LeadImportBatch_tenantId_fkey";
ALTER TABLE "LeadImportBatch"
  ADD CONSTRAINT "LeadImportBatch_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LeadImportBatch"
  DROP CONSTRAINT IF EXISTS "LeadImportBatch_boutiqueId_fkey";
ALTER TABLE "LeadImportBatch"
  ADD CONSTRAINT "LeadImportBatch_boutiqueId_fkey"
  FOREIGN KEY ("boutiqueId") REFERENCES "Boutique"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "leadImportBatchId" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "isLead" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "Order_leadImportBatchId_idx"
  ON "Order" ("leadImportBatchId");
CREATE INDEX IF NOT EXISTS "Order_tenantId_isLead_idx"
  ON "Order" ("tenantId", "isLead");

-- Idempotent per (tenant, phone, import batch). Partial: only imported leads.
CREATE UNIQUE INDEX IF NOT EXISTS "Order_leadImportBatchId_phoneNormalized_key"
  ON "Order" ("leadImportBatchId", "phoneNormalized")
  WHERE "leadImportBatchId" IS NOT NULL AND "phoneNormalized" IS NOT NULL;

ALTER TABLE "Order"
  DROP CONSTRAINT IF EXISTS "Order_leadImportBatchId_fkey";
ALTER TABLE "Order"
  ADD CONSTRAINT "Order_leadImportBatchId_fkey"
  FOREIGN KEY ("leadImportBatchId") REFERENCES "LeadImportBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
