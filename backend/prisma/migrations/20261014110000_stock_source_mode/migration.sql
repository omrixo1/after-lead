-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "StockSourceMode" AS ENUM ('AFTER_LEAD', 'CHANNEL');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AlterTable TenantInventorySettings
ALTER TABLE "TenantInventorySettings" ADD COLUMN IF NOT EXISTS "stockSourceMode" "StockSourceMode" NOT NULL DEFAULT 'AFTER_LEAD';
ALTER TABLE "TenantInventorySettings" ADD COLUMN IF NOT EXISTS "masterConnectionId" TEXT;
ALTER TABLE "TenantInventorySettings" ADD COLUMN IF NOT EXISTS "shopifyInventoryLocationId" TEXT;
ALTER TABLE "TenantInventorySettings" ADD COLUMN IF NOT EXISTS "defaultReorderPoint" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "TenantInventorySettings" ADD COLUMN IF NOT EXISTS "lowStockNotify" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "TenantInventorySettings" ADD COLUMN IF NOT EXISTS "lastSourceSwitchAt" TIMESTAMP(3);
ALTER TABLE "TenantInventorySettings" ADD COLUMN IF NOT EXISTS "lastSourceSwitchByUserId" TEXT;
ALTER TABLE "TenantInventorySettings" ADD COLUMN IF NOT EXISTS "lastSourceSwitchFrom" TEXT;
ALTER TABLE "TenantInventorySettings" ADD COLUMN IF NOT EXISTS "lastSourceSwitchTo" TEXT;

CREATE INDEX IF NOT EXISTS "TenantInventorySettings_masterConnectionId_idx"
  ON "TenantInventorySettings"("masterConnectionId");

CREATE INDEX IF NOT EXISTS "ProductMapping_connectionId_inventoryItemId_idx"
  ON "ProductMapping"("connectionId", "inventoryItemId");

-- InventorySnapshot
CREATE TABLE IF NOT EXISTS "InventorySnapshot" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "actorUserId" TEXT,
  "reason" TEXT NOT NULL,
  "fromMode" TEXT NOT NULL,
  "toMode" TEXT NOT NULL,
  "connectionId" TEXT,
  "levels" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InventorySnapshot_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "InventorySnapshot_tenantId_createdAt_idx"
  ON "InventorySnapshot"("tenantId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "InventorySnapshot"
    ADD CONSTRAINT "InventorySnapshot_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
