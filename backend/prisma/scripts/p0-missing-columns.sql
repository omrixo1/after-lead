-- P0: colonnes attendues par le schéma actuel (idempotent)
ALTER TABLE "UniversalOrder"
  ADD COLUMN IF NOT EXISTS "returnReceiptCondition" TEXT;

ALTER TABLE "UniversalOrder"
  ADD COLUMN IF NOT EXISTS "returnStockApplied" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "InventoryLevel"
  ADD COLUMN IF NOT EXISTS "quantityDamaged" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "CrmCustomer"
  ADD COLUMN IF NOT EXISTS "returnCount" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "CrmCustomer"
  ADD COLUMN IF NOT EXISTS "cancelCount" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "CrmCustomer"
  ADD COLUMN IF NOT EXISTS "tags" TEXT[] NOT NULL DEFAULT '{}';
