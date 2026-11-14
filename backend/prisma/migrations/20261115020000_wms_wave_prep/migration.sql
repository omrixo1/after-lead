-- Vagues de préparation volume (étiquette seule / mono / multi).
-- Additif uniquement.

-- Caps tenant
ALTER TABLE "TenantInventorySettings"
  ADD COLUMN IF NOT EXISTS "wmsWaveMonoCap" INTEGER NOT NULL DEFAULT 500,
  ADD COLUMN IF NOT EXISTS "wmsWaveMultiCap" INTEGER NOT NULL DEFAULT 50,
  ADD COLUMN IF NOT EXISTS "wmsWaveLabelOnlyCap" INTEGER NOT NULL DEFAULT 1000;

-- Enums
DO $$ BEGIN
  CREATE TYPE "PickWaveKind" AS ENUM ('LABEL_ONLY', 'MONO', 'MULTI');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "PickWavePriorityMode" AS ENUM ('OLDEST', 'SLA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- PickWave: colonnes nouvelles (code backfillé pour les lignes existantes)
ALTER TABLE "PickWave" ADD COLUMN IF NOT EXISTS "kind" "PickWaveKind" NOT NULL DEFAULT 'MULTI';
ALTER TABLE "PickWave" ADD COLUMN IF NOT EXISTS "code" TEXT;
ALTER TABLE "PickWave" ADD COLUMN IF NOT EXISTS "assignedUserId" TEXT;
ALTER TABLE "PickWave" ADD COLUMN IF NOT EXISTS "boutiqueId" TEXT;
ALTER TABLE "PickWave" ADD COLUMN IF NOT EXISTS "priorityMode" "PickWavePriorityMode" NOT NULL DEFAULT 'OLDEST';
ALTER TABLE "PickWave" ADD COLUMN IF NOT EXISTS "maxOrders" INTEGER;
ALTER TABLE "PickWave" ADD COLUMN IF NOT EXISTS "maxUnits" INTEGER;
ALTER TABLE "PickWave" ADD COLUMN IF NOT EXISTS "orderCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "PickWave" ADD COLUMN IF NOT EXISTS "unitCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "PickWave" ADD COLUMN IF NOT EXISTS "pickedUnits" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "PickWave" ADD COLUMN IF NOT EXISTS "packedOrders" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "PickWave" ADD COLUMN IF NOT EXISTS "blockedOrders" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "PickWave" ADD COLUMN IF NOT EXISTS "suggestionKey" TEXT;

UPDATE "PickWave"
SET "code" = 'V-LEGACY-' || substr(replace("id", '-', ''), 1, 12)
WHERE "code" IS NULL;

ALTER TABLE "PickWave" ALTER COLUMN "code" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "PickWave_tenantId_code_key"
  ON "PickWave"("tenantId", "code");
CREATE INDEX IF NOT EXISTS "PickWave_tenantId_warehouseId_status_createdAt_idx"
  ON "PickWave"("tenantId", "warehouseId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "PickWave_tenantId_assignedUserId_status_idx"
  ON "PickWave"("tenantId", "assignedUserId", "status");
CREATE INDEX IF NOT EXISTS "PickWave_tenantId_warehouseId_kind_status_idx"
  ON "PickWave"("tenantId", "warehouseId", "kind", "status");

-- PickWaveLine
CREATE TABLE IF NOT EXISTS "PickWaveLine" (
  "id"               TEXT NOT NULL,
  "waveId"           TEXT NOT NULL,
  "variantId"        TEXT NOT NULL,
  "locationId"       TEXT NOT NULL,
  "qtyExpected"      INTEGER NOT NULL,
  "qtyPicked"        INTEGER NOT NULL DEFAULT 0,
  "sortOrder"        INTEGER NOT NULL DEFAULT 0,
  "oldestReceivedAt" TIMESTAMP(3),
  "createdAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PickWaveLine_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "PickWaveLine_waveId_variantId_locationId_key"
  ON "PickWaveLine"("waveId", "variantId", "locationId");
CREATE INDEX IF NOT EXISTS "PickWaveLine_waveId_sortOrder_idx"
  ON "PickWaveLine"("waveId", "sortOrder");
CREATE INDEX IF NOT EXISTS "PickWaveLine_locationId_idx"
  ON "PickWaveLine"("locationId");
DO $$ BEGIN
  ALTER TABLE "PickWaveLine"
    ADD CONSTRAINT "PickWaveLine_waveId_fkey"
    FOREIGN KEY ("waveId") REFERENCES "PickWave"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- PickTask: tote + bucket + block reason
ALTER TABLE "PickTask" ADD COLUMN IF NOT EXISTS "toteNumber" INTEGER;
ALTER TABLE "PickTask" ADD COLUMN IF NOT EXISTS "bucketSnapshot" TEXT;
ALTER TABLE "PickTask" ADD COLUMN IF NOT EXISTS "blockReason" TEXT;
DROP INDEX IF EXISTS "PickTask_waveId_idx";
CREATE INDEX IF NOT EXISTS "PickTask_waveId_status_toteNumber_idx"
  ON "PickTask"("waveId", "status", "toteNumber");
