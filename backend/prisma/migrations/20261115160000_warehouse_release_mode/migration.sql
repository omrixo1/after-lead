-- Warehouse handoff (« Transmettre à l’entrepôt »): release marker + per-tenant mode.
-- Additive only. Existing tenants stay MANUAL (current UX). New rows default AUTO_ON_CONFIRM in Prisma.

DO $$ BEGIN
  CREATE TYPE "WarehouseReleaseMode" AS ENUM ('AUTO_ON_CONFIRM', 'BATCH_SCHEDULE', 'MANUAL');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "TenantInventorySettings"
  ADD COLUMN IF NOT EXISTS "warehouseReleaseMode" "WarehouseReleaseMode" NOT NULL DEFAULT 'MANUAL';

ALTER TABLE "TenantInventorySettings"
  ADD COLUMN IF NOT EXISTS "warehouseReleaseTimes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- New workspaces created after this migration: Prisma @default(AUTO_ON_CONFIRM).
-- Existing rows already got MANUAL via the column default above — leave them.

ALTER TABLE "Order"
  ADD COLUMN IF NOT EXISTS "releasedToWarehouseAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Order_tenantId_releasedToWarehouseAt_idx"
  ON "Order" ("tenantId", "releasedToWarehouseAt");
