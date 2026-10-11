-- Inventory lifecycle support: reserved stock, movement ledger, and order warning flag.

-- 1) Movement type enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'InventoryMovementType') THEN
    CREATE TYPE "InventoryMovementType" AS ENUM (
      'RESERVE',
      'OUTBOUND',
      'RELEASE',
      'RETURN',
      'INBOUND',
      'ADJUSTMENT'
    );
  END IF;
END $$;

-- 2) Inventory item reserved quantity
ALTER TABLE "InventoryItem"
ADD COLUMN IF NOT EXISTS "quantityReserved" INTEGER NOT NULL DEFAULT 0;

-- 3) Order stock warning flag
ALTER TABLE "ShopifyOrderArchive"
ADD COLUMN IF NOT EXISTS "stockWarning" BOOLEAN NOT NULL DEFAULT false;

-- 4) Inventory movement ledger
CREATE TABLE IF NOT EXISTS "InventoryMovement" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT,
  "inventoryItemId" TEXT,
  "shopifyOrderArchiveId" TEXT,
  "movementType" "InventoryMovementType" NOT NULL,
  "trigger" TEXT NOT NULL,
  "sku" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL,
  "warehouseId" TEXT,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InventoryMovement_pkey" PRIMARY KEY ("id")
);

-- 5) FKs (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'InventoryMovement_tenantId_fkey'
  ) THEN
    ALTER TABLE "InventoryMovement"
      ADD CONSTRAINT "InventoryMovement_tenantId_fkey"
      FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'InventoryMovement_inventoryItemId_fkey'
  ) THEN
    ALTER TABLE "InventoryMovement"
      ADD CONSTRAINT "InventoryMovement_inventoryItemId_fkey"
      FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'InventoryMovement_shopifyOrderArchiveId_fkey'
  ) THEN
    ALTER TABLE "InventoryMovement"
      ADD CONSTRAINT "InventoryMovement_shopifyOrderArchiveId_fkey"
      FOREIGN KEY ("shopifyOrderArchiveId") REFERENCES "ShopifyOrderArchive"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 6) Indexes
CREATE INDEX IF NOT EXISTS "InventoryMovement_tenantId_idx" ON "InventoryMovement"("tenantId");
CREATE INDEX IF NOT EXISTS "InventoryMovement_inventoryItemId_createdAt_idx" ON "InventoryMovement"("inventoryItemId", "createdAt");
CREATE INDEX IF NOT EXISTS "InventoryMovement_shopifyOrderArchiveId_idx" ON "InventoryMovement"("shopifyOrderArchiveId");
CREATE INDEX IF NOT EXISTS "InventoryMovement_movementType_createdAt_idx" ON "InventoryMovement"("movementType", "createdAt");
