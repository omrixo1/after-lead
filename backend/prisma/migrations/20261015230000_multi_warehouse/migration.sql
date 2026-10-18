-- Multi-warehouse: warehouse fields, selection mode, order.warehouseId, transfer types

CREATE TYPE "WarehouseSelectionMode" AS ENUM ('DEFAULT', 'PRIORITY', 'PROXIMITY');

ALTER TYPE "InventoryMovementType" ADD VALUE IF NOT EXISTS 'TRANSFER_OUT';
ALTER TYPE "InventoryMovementType" ADD VALUE IF NOT EXISTS 'TRANSFER_IN';

ALTER TABLE "Warehouse"
  ADD COLUMN IF NOT EXISTS "code" TEXT,
  ADD COLUMN IF NOT EXISTS "governorate" TEXT,
  ADD COLUMN IF NOT EXISTS "city" TEXT,
  ADD COLUMN IF NOT EXISTS "address" TEXT,
  ADD COLUMN IF NOT EXISTS "phone" TEXT,
  ADD COLUMN IF NOT EXISTS "active" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "priority" INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS "archivedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "shopifyLocationId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "Warehouse_tenantId_code_key"
  ON "Warehouse"("tenantId", "code")
  WHERE "code" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "Warehouse_tenantId_active_priority_idx"
  ON "Warehouse"("tenantId", "active", "priority");

CREATE INDEX IF NOT EXISTS "Warehouse_tenantId_shopifyLocationId_idx"
  ON "Warehouse"("tenantId", "shopifyLocationId");

ALTER TABLE "TenantInventorySettings"
  ADD COLUMN IF NOT EXISTS "warehouseSelectionMode" "WarehouseSelectionMode" NOT NULL DEFAULT 'DEFAULT',
  ADD COLUMN IF NOT EXISTS "allowSplitShipment" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Order"
  ADD COLUMN IF NOT EXISTS "warehouseId" TEXT;

CREATE INDEX IF NOT EXISTS "Order_warehouseId_idx" ON "Order"("warehouseId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Order_warehouseId_fkey'
  ) THEN
    ALTER TABLE "Order"
      ADD CONSTRAINT "Order_warehouseId_fkey"
      FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Backfill default warehouse codes
UPDATE "Warehouse"
SET "code" = 'MAIN', "priority" = 0, "active" = true
WHERE "isDefault" = true AND ("code" IS NULL OR "code" = '');
