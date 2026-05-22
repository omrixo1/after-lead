-- Phase 4/5 additive schema updates:
-- - CRM customers table for tenant-scoped phone upsert
-- - InventoryMovement relation to UniversalOrder

CREATE TABLE IF NOT EXISTS "CrmCustomer" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "name" TEXT,
  "email" TEXT,
  "firstOrderAt" TIMESTAMP(3),
  "lastOrderAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CrmCustomer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "CrmCustomer_tenantId_phone_key"
ON "CrmCustomer"("tenantId", "phone");
CREATE INDEX IF NOT EXISTS "CrmCustomer_tenantId_idx"
ON "CrmCustomer"("tenantId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'CrmCustomer_tenantId_fkey'
  ) THEN
    ALTER TABLE "CrmCustomer"
      ADD CONSTRAINT "CrmCustomer_tenantId_fkey"
      FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "InventoryMovement"
ADD COLUMN IF NOT EXISTS "universalOrderId" TEXT;

CREATE INDEX IF NOT EXISTS "InventoryMovement_universalOrderId_idx"
ON "InventoryMovement"("universalOrderId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'InventoryMovement_universalOrderId_fkey'
  ) THEN
    ALTER TABLE "InventoryMovement"
      ADD CONSTRAINT "InventoryMovement_universalOrderId_fkey"
      FOREIGN KEY ("universalOrderId") REFERENCES "UniversalOrder"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
