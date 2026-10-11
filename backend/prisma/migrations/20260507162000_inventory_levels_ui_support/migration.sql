-- Inventory Levels UI support: incoming qty, cost, warehouse, reorder rules.

ALTER TABLE "InventoryItem"
ADD COLUMN IF NOT EXISTS "quantityIncoming" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "InventoryItem"
ADD COLUMN IF NOT EXISTS "costPrice" DECIMAL(12,3) NOT NULL DEFAULT 0;

ALTER TABLE "InventoryItem"
ADD COLUMN IF NOT EXISTS "warehouseId" TEXT;

CREATE TABLE IF NOT EXISTS "Warehouse" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT,
  "name" TEXT NOT NULL,
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Warehouse_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ReorderRule" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT,
  "inventoryItemId" TEXT NOT NULL,
  "minQuantity" INTEGER NOT NULL,
  "autoCreatePO" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ReorderRule_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ReorderRule_inventoryItemId_key" ON "ReorderRule"("inventoryItemId");
CREATE INDEX IF NOT EXISTS "Warehouse_tenantId_idx" ON "Warehouse"("tenantId");
CREATE INDEX IF NOT EXISTS "Warehouse_tenantId_isDefault_idx" ON "Warehouse"("tenantId", "isDefault");
CREATE INDEX IF NOT EXISTS "ReorderRule_tenantId_idx" ON "ReorderRule"("tenantId");
CREATE INDEX IF NOT EXISTS "InventoryItem_warehouseId_idx" ON "InventoryItem"("warehouseId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'InventoryItem_warehouseId_fkey') THEN
    ALTER TABLE "InventoryItem"
      ADD CONSTRAINT "InventoryItem_warehouseId_fkey"
      FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Warehouse_tenantId_fkey') THEN
    ALTER TABLE "Warehouse"
      ADD CONSTRAINT "Warehouse_tenantId_fkey"
      FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ReorderRule_tenantId_fkey') THEN
    ALTER TABLE "ReorderRule"
      ADD CONSTRAINT "ReorderRule_tenantId_fkey"
      FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ReorderRule_inventoryItemId_fkey') THEN
    ALTER TABLE "ReorderRule"
      ADD CONSTRAINT "ReorderRule_inventoryItemId_fkey"
      FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
