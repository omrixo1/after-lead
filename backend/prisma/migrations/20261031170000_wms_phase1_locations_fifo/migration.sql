-- WMS Phase 1 (additif + backfill) : zones, emplacements, locationId, couches FIFO,
-- tâches P2–3, stubs P4–6. Flux : Réception → Rangement → Préparation → Colisage → Lot → Expédition.
-- Réversible : restaurer un dump. Avant prod : scripts/wms-phase1-dry-run.ts

-- ——— Enums ———
ALTER TYPE "MembershipRole" ADD VALUE IF NOT EXISTS 'PREPARATEUR';

-- Étendre l’enum mouvements (PG 16 : ADD VALUE)
ALTER TYPE "InventoryMovementType" ADD VALUE IF NOT EXISTS 'MOVE';
ALTER TYPE "InventoryMovementType" ADD VALUE IF NOT EXISTS 'PUTAWAY';
ALTER TYPE "InventoryMovementType" ADD VALUE IF NOT EXISTS 'PICK';

CREATE TYPE "WarehouseZoneType" AS ENUM ('RECEIVING', 'STORAGE', 'STAGING', 'SHIPPING', 'RETURNS_QC', 'SCRAP');
CREATE TYPE "WmsIssueRule" AS ENUM ('FIFO', 'FEFO');
CREATE TYPE "StockLayerSourceType" AS ENUM ('RECEPTION', 'PURCHASE_RECEIPT', 'RETURN_IN', 'ADJUST', 'MIGRATION');
CREATE TYPE "VariantBarcodeKind" AS ENUM ('EAN', 'INTERNAL', 'ALIAS');
CREATE TYPE "PutawayTaskStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED');
CREATE TYPE "PickWaveStatus" AS ENUM ('OPEN', 'PICKING', 'SORTING', 'DONE', 'CANCELLED');
CREATE TYPE "PickTaskStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'DONE', 'SHORT', 'CANCELLED');
CREATE TYPE "PackVerificationStatus" AS ENUM ('OPEN', 'PASSED', 'FAILED', 'CANCELLED');
CREATE TYPE "CycleCountStatus" AS ENUM ('DRAFT', 'IN_PROGRESS', 'PENDING_APPROVAL', 'APPLIED', 'CANCELLED');
CREATE TYPE "ReplenishmentTaskStatus" AS ENUM ('OPEN', 'DONE', 'CANCELLED');

-- ——— Settings WMS ———
ALTER TABLE "TenantInventorySettings"
  ADD COLUMN IF NOT EXISTS "wmsEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "wmsPackVerify" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "wmsWavePicking" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "wmsIssueRule" "WmsIssueRule" NOT NULL DEFAULT 'FIFO',
  ADD COLUMN IF NOT EXISTS "wmsFefo" BOOLEAN NOT NULL DEFAULT false;

-- ——— Zones / emplacements ———
CREATE TABLE IF NOT EXISTS "WarehouseZone" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "warehouseId" TEXT NOT NULL,
  "type" "WarehouseZoneType" NOT NULL,
  "name" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WarehouseZone_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "WarehouseZone_warehouseId_type_key" ON "WarehouseZone"("warehouseId", "type");
CREATE INDEX IF NOT EXISTS "WarehouseZone_tenantId_warehouseId_idx" ON "WarehouseZone"("tenantId", "warehouseId");
ALTER TABLE "WarehouseZone" DROP CONSTRAINT IF EXISTS "WarehouseZone_warehouseId_fkey";
ALTER TABLE "WarehouseZone"
  ADD CONSTRAINT "WarehouseZone_warehouseId_fkey"
  FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "WarehouseLocation" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "warehouseId" TEXT NOT NULL,
  "zoneId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "barcode" TEXT,
  "capacity" INTEGER,
  "pickable" BOOLEAN NOT NULL DEFAULT true,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WarehouseLocation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "WarehouseLocation_warehouseId_code_key" ON "WarehouseLocation"("warehouseId", "code");
CREATE INDEX IF NOT EXISTS "WarehouseLocation_tenantId_warehouseId_sortOrder_idx" ON "WarehouseLocation"("tenantId", "warehouseId", "sortOrder");
CREATE INDEX IF NOT EXISTS "WarehouseLocation_zoneId_idx" ON "WarehouseLocation"("zoneId");
CREATE INDEX IF NOT EXISTS "WarehouseLocation_tenantId_barcode_idx" ON "WarehouseLocation"("tenantId", "barcode");
ALTER TABLE "WarehouseLocation" DROP CONSTRAINT IF EXISTS "WarehouseLocation_warehouseId_fkey";
ALTER TABLE "WarehouseLocation"
  ADD CONSTRAINT "WarehouseLocation_warehouseId_fkey"
  FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WarehouseLocation" DROP CONSTRAINT IF EXISTS "WarehouseLocation_zoneId_fkey";
ALTER TABLE "WarehouseLocation"
  ADD CONSTRAINT "WarehouseLocation_zoneId_fkey"
  FOREIGN KEY ("zoneId") REFERENCES "WarehouseZone"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "WarehouseStaff" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "warehouseId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WarehouseStaff_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "WarehouseStaff_warehouseId_userId_key" ON "WarehouseStaff"("warehouseId", "userId");
CREATE INDEX IF NOT EXISTS "WarehouseStaff_tenantId_userId_idx" ON "WarehouseStaff"("tenantId", "userId");
ALTER TABLE "WarehouseStaff" DROP CONSTRAINT IF EXISTS "WarehouseStaff_warehouseId_fkey";
ALTER TABLE "WarehouseStaff"
  ADD CONSTRAINT "WarehouseStaff_warehouseId_fkey"
  FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "VariantBarcode" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "variantId" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "kind" "VariantBarcodeKind" NOT NULL DEFAULT 'ALIAS',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VariantBarcode_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "VariantBarcode_tenantId_value_key" ON "VariantBarcode"("tenantId", "value");
CREATE INDEX IF NOT EXISTS "VariantBarcode_variantId_idx" ON "VariantBarcode"("variantId");
ALTER TABLE "VariantBarcode" DROP CONSTRAINT IF EXISTS "VariantBarcode_variantId_fkey";
ALTER TABLE "VariantBarcode"
  ADD CONSTRAINT "VariantBarcode_variantId_fkey"
  FOREIGN KEY ("variantId") REFERENCES "Variant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "Variant_tenantId_barcode_idx" ON "Variant"("tenantId", "barcode");

-- ——— Backfill zones + STOCK-GENERAL (entrepôts INTERNAL non archivés) ———
INSERT INTO "WarehouseZone" ("id", "tenantId", "warehouseId", "type", "name", "sortOrder", "active", "createdAt", "updatedAt")
SELECT
  'wz_' || substr(md5(w.id || z.type::text), 1, 20),
  w."tenantId",
  w.id,
  z.type::"WarehouseZoneType",
  z.name,
  z.sort_order,
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Warehouse" w
CROSS JOIN (VALUES
  ('RECEIVING', 'Réception', 10),
  ('STORAGE', 'Stockage', 20),
  ('STAGING', 'Préparation', 30),
  ('SHIPPING', 'Expédition', 40),
  ('RETURNS_QC', 'Retours / QC', 50),
  ('SCRAP', 'Rebut', 60)
) AS z(type, name, sort_order)
WHERE w."archivedAt" IS NULL
  AND w.kind = 'INTERNAL'
ON CONFLICT ("warehouseId", "type") DO NOTHING;

INSERT INTO "WarehouseLocation" (
  "id", "tenantId", "warehouseId", "zoneId", "code", "barcode", "pickable", "active", "sortOrder", "isDefault", "createdAt", "updatedAt"
)
SELECT
  'wl_' || substr(md5(w.id || 'STOCK-GENERAL'), 1, 20),
  w."tenantId",
  w.id,
  z.id,
  'STOCK-GENERAL',
  'LOC-' || upper(substr(md5(w.id), 1, 10)),
  true,
  true,
  0,
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Warehouse" w
JOIN "WarehouseZone" z ON z."warehouseId" = w.id AND z.type = 'STORAGE'
WHERE w."archivedAt" IS NULL
  AND w.kind = 'INTERNAL'
ON CONFLICT ("warehouseId", "code") DO NOTHING;

-- Entrepôts externes / archivés : emplacement miroir non pickable (pour FK levels).
INSERT INTO "WarehouseZone" ("id", "tenantId", "warehouseId", "type", "name", "sortOrder", "active", "createdAt", "updatedAt")
SELECT
  'wz_' || substr(md5(w.id || 'STORAGE'), 1, 20),
  w."tenantId",
  w.id,
  'STORAGE'::"WarehouseZoneType",
  'Stockage',
  20,
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Warehouse" w
WHERE NOT EXISTS (
  SELECT 1 FROM "WarehouseZone" z WHERE z."warehouseId" = w.id AND z.type = 'STORAGE'
)
ON CONFLICT ("warehouseId", "type") DO NOTHING;

INSERT INTO "WarehouseLocation" (
  "id", "tenantId", "warehouseId", "zoneId", "code", "barcode", "pickable", "active", "sortOrder", "isDefault", "createdAt", "updatedAt"
)
SELECT
  'wl_' || substr(md5(w.id || 'STOCK-GENERAL'), 1, 20),
  w."tenantId",
  w.id,
  z.id,
  'STOCK-GENERAL',
  'LOC-' || upper(substr(md5(w.id), 1, 10)),
  false,
  true,
  0,
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Warehouse" w
JOIN "WarehouseZone" z ON z."warehouseId" = w.id AND z.type = 'STORAGE'
WHERE NOT EXISTS (
  SELECT 1 FROM "WarehouseLocation" l WHERE l."warehouseId" = w.id AND l.code = 'STOCK-GENERAL'
)
ON CONFLICT ("warehouseId", "code") DO NOTHING;

-- ——— InventoryLevel.locationId (nullable → backfill → NOT NULL) ———
ALTER TABLE "InventoryLevel" ADD COLUMN IF NOT EXISTS "locationId" TEXT;

UPDATE "InventoryLevel" il
SET "locationId" = l.id
FROM "WarehouseLocation" l
WHERE l."warehouseId" = il."warehouseId"
  AND l.code = 'STOCK-GENERAL'
  AND il."locationId" IS NULL;

-- Sécurité : aucun level orphelin
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "InventoryLevel" WHERE "locationId" IS NULL) THEN
    RAISE EXCEPTION 'WMS backfill failed: InventoryLevel.locationId still null';
  END IF;
END $$;

-- Remplacer unique warehouse → unique location
ALTER TABLE "InventoryLevel" DROP CONSTRAINT IF EXISTS "InventoryLevel_variantId_warehouseId_key";
DROP INDEX IF EXISTS "InventoryLevel_variantId_warehouseId_key";

ALTER TABLE "InventoryLevel" ALTER COLUMN "locationId" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "InventoryLevel_variantId_locationId_key"
  ON "InventoryLevel"("variantId", "locationId");
CREATE INDEX IF NOT EXISTS "InventoryLevel_locationId_idx" ON "InventoryLevel"("locationId");
CREATE INDEX IF NOT EXISTS "InventoryLevel_variantId_warehouseId_idx" ON "InventoryLevel"("variantId", "warehouseId");

ALTER TABLE "InventoryLevel" DROP CONSTRAINT IF EXISTS "InventoryLevel_locationId_fkey";
ALTER TABLE "InventoryLevel"
  ADD CONSTRAINT "InventoryLevel_locationId_fkey"
  FOREIGN KEY ("locationId") REFERENCES "WarehouseLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ——— Movements locationFrom / locationTo ———
ALTER TABLE "InventoryMovement" ADD COLUMN IF NOT EXISTS "locationFromId" TEXT;
ALTER TABLE "InventoryMovement" ADD COLUMN IF NOT EXISTS "locationToId" TEXT;
CREATE INDEX IF NOT EXISTS "InventoryMovement_locationFromId_idx" ON "InventoryMovement"("locationFromId");
CREATE INDEX IF NOT EXISTS "InventoryMovement_locationToId_idx" ON "InventoryMovement"("locationToId");
ALTER TABLE "InventoryMovement" DROP CONSTRAINT IF EXISTS "InventoryMovement_locationFromId_fkey";
ALTER TABLE "InventoryMovement"
  ADD CONSTRAINT "InventoryMovement_locationFromId_fkey"
  FOREIGN KEY ("locationFromId") REFERENCES "WarehouseLocation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "InventoryMovement" DROP CONSTRAINT IF EXISTS "InventoryMovement_locationToId_fkey";
ALTER TABLE "InventoryMovement"
  ADD CONSTRAINT "InventoryMovement_locationToId_fkey"
  FOREIGN KEY ("locationToId") REFERENCES "WarehouseLocation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ——— StockLayer (FIFO) ———
CREATE TABLE IF NOT EXISTS "StockLayer" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "variantId" TEXT NOT NULL,
  "warehouseId" TEXT NOT NULL,
  "locationId" TEXT NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL,
  "sourceType" "StockLayerSourceType" NOT NULL,
  "sourceRef" TEXT,
  "qtyReceived" INTEGER NOT NULL,
  "qtyRemaining" INTEGER NOT NULL,
  "unitCost" DECIMAL(12,3),
  "batchNumber" TEXT,
  "expiryDate" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StockLayer_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "StockLayer_tenantId_variantId_locationId_receivedAt_idx"
  ON "StockLayer"("tenantId", "variantId", "locationId", "receivedAt");
CREATE INDEX IF NOT EXISTS "StockLayer_tenantId_locationId_receivedAt_idx"
  ON "StockLayer"("tenantId", "locationId", "receivedAt");
CREATE INDEX IF NOT EXISTS "StockLayer_tenantId_variantId_expiryDate_idx"
  ON "StockLayer"("tenantId", "variantId", "expiryDate");
ALTER TABLE "StockLayer" DROP CONSTRAINT IF EXISTS "StockLayer_variantId_fkey";
ALTER TABLE "StockLayer"
  ADD CONSTRAINT "StockLayer_variantId_fkey"
  FOREIGN KEY ("variantId") REFERENCES "Variant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StockLayer" DROP CONSTRAINT IF EXISTS "StockLayer_warehouseId_fkey";
ALTER TABLE "StockLayer"
  ADD CONSTRAINT "StockLayer_warehouseId_fkey"
  FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StockLayer" DROP CONSTRAINT IF EXISTS "StockLayer_locationId_fkey";
ALTER TABLE "StockLayer"
  ADD CONSTRAINT "StockLayer_locationId_fkey"
  FOREIGN KEY ("locationId") REFERENCES "WarehouseLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Une couche MIGRATION par (variant, location) avec onHand > 0
INSERT INTO "StockLayer" (
  "id", "tenantId", "variantId", "warehouseId", "locationId",
  "receivedAt", "sourceType", "sourceRef", "qtyReceived", "qtyRemaining",
  "unitCost", "createdAt", "updatedAt"
)
SELECT
  'sl_' || substr(md5(il.id || 'MIGRATION'), 1, 22),
  v."tenantId",
  il."variantId",
  il."warehouseId",
  il."locationId",
  COALESCE(
    (
      SELECT MAX(m."createdAt")
      FROM "InventoryMovement" m
      WHERE m."variantId" = il."variantId"
        AND m."warehouseId" = il."warehouseId"
        AND m.type = 'RECEIVE'
    ),
    CURRENT_TIMESTAMP
  ),
  'MIGRATION'::"StockLayerSourceType",
  'wms-phase1:' || il.id,
  GREATEST(il."onHand", 0),
  GREATEST(il."onHand", 0),
  v."costPrice",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "InventoryLevel" il
JOIN "Variant" v ON v.id = il."variantId"
WHERE il."onHand" > 0
  AND NOT EXISTS (
    SELECT 1 FROM "StockLayer" s
    WHERE s."variantId" = il."variantId" AND s."locationId" = il."locationId" AND s."sourceType" = 'MIGRATION'
  );

-- ——— Tâches P2–3 + stubs P4–6 ———
CREATE TABLE IF NOT EXISTS "PutawayTask" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "warehouseId" TEXT NOT NULL,
  "status" "PutawayTaskStatus" NOT NULL DEFAULT 'OPEN',
  "sourceType" TEXT,
  "sourceRef" TEXT,
  "assignedUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "PutawayTask_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PutawayTask_tenantId_warehouseId_status_idx" ON "PutawayTask"("tenantId", "warehouseId", "status");

CREATE TABLE IF NOT EXISTS "PutawayTaskLine" (
  "id" TEXT NOT NULL,
  "taskId" TEXT NOT NULL,
  "variantId" TEXT NOT NULL,
  "qtyExpected" INTEGER NOT NULL,
  "qtyPutaway" INTEGER NOT NULL DEFAULT 0,
  "fromLocationId" TEXT,
  "suggestedLocationId" TEXT,
  "toLocationId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PutawayTaskLine_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PutawayTaskLine_taskId_idx" ON "PutawayTaskLine"("taskId");
CREATE INDEX IF NOT EXISTS "PutawayTaskLine_variantId_idx" ON "PutawayTaskLine"("variantId");
ALTER TABLE "PutawayTaskLine" DROP CONSTRAINT IF EXISTS "PutawayTaskLine_taskId_fkey";
ALTER TABLE "PutawayTaskLine"
  ADD CONSTRAINT "PutawayTaskLine_taskId_fkey"
  FOREIGN KEY ("taskId") REFERENCES "PutawayTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "PickWave" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "warehouseId" TEXT NOT NULL,
  "status" "PickWaveStatus" NOT NULL DEFAULT 'OPEN',
  "carrierAccountId" TEXT,
  "cutoffAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "PickWave_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PickWave_tenantId_warehouseId_status_idx" ON "PickWave"("tenantId", "warehouseId", "status");

CREATE TABLE IF NOT EXISTS "PickTask" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "warehouseId" TEXT NOT NULL,
  "waveId" TEXT,
  "orderId" TEXT,
  "status" "PickTaskStatus" NOT NULL DEFAULT 'OPEN',
  "assignedUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "PickTask_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PickTask_tenantId_warehouseId_status_idx" ON "PickTask"("tenantId", "warehouseId", "status");
CREATE INDEX IF NOT EXISTS "PickTask_waveId_idx" ON "PickTask"("waveId");
CREATE INDEX IF NOT EXISTS "PickTask_orderId_idx" ON "PickTask"("orderId");
ALTER TABLE "PickTask" DROP CONSTRAINT IF EXISTS "PickTask_waveId_fkey";
ALTER TABLE "PickTask"
  ADD CONSTRAINT "PickTask_waveId_fkey"
  FOREIGN KEY ("waveId") REFERENCES "PickWave"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "PickTaskLine" (
  "id" TEXT NOT NULL,
  "taskId" TEXT NOT NULL,
  "variantId" TEXT NOT NULL,
  "locationId" TEXT NOT NULL,
  "qtyExpected" INTEGER NOT NULL,
  "qtyPicked" INTEGER NOT NULL DEFAULT 0,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "shortReason" TEXT,
  "oldestReceivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PickTaskLine_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PickTaskLine_taskId_sortOrder_idx" ON "PickTaskLine"("taskId", "sortOrder");
CREATE INDEX IF NOT EXISTS "PickTaskLine_locationId_idx" ON "PickTaskLine"("locationId");
ALTER TABLE "PickTaskLine" DROP CONSTRAINT IF EXISTS "PickTaskLine_taskId_fkey";
ALTER TABLE "PickTaskLine"
  ADD CONSTRAINT "PickTaskLine_taskId_fkey"
  FOREIGN KEY ("taskId") REFERENCES "PickTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "PackVerification" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "status" "PackVerificationStatus" NOT NULL DEFAULT 'OPEN',
  "actorUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "PackVerification_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "PackVerification_tenantId_orderId_key" ON "PackVerification"("tenantId", "orderId");
CREATE INDEX IF NOT EXISTS "PackVerification_tenantId_status_idx" ON "PackVerification"("tenantId", "status");

CREATE TABLE IF NOT EXISTS "PackVerificationLine" (
  "id" TEXT NOT NULL,
  "verificationId" TEXT NOT NULL,
  "variantId" TEXT NOT NULL,
  "qtyExpected" INTEGER NOT NULL,
  "qtyScanned" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PackVerificationLine_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "PackVerificationLine_verificationId_variantId_key"
  ON "PackVerificationLine"("verificationId", "variantId");
ALTER TABLE "PackVerificationLine" DROP CONSTRAINT IF EXISTS "PackVerificationLine_verificationId_fkey";
ALTER TABLE "PackVerificationLine"
  ADD CONSTRAINT "PackVerificationLine_verificationId_fkey"
  FOREIGN KEY ("verificationId") REFERENCES "PackVerification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "CycleCount" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "warehouseId" TEXT NOT NULL,
  "status" "CycleCountStatus" NOT NULL DEFAULT 'DRAFT',
  "scope" JSONB NOT NULL DEFAULT '{}',
  "blind" BOOLEAN NOT NULL DEFAULT true,
  "scheduledAt" TIMESTAMP(3),
  "abcClass" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CycleCount_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "CycleCount_tenantId_warehouseId_status_idx" ON "CycleCount"("tenantId", "warehouseId", "status");

CREATE TABLE IF NOT EXISTS "CycleCountLine" (
  "id" TEXT NOT NULL,
  "countId" TEXT NOT NULL,
  "locationId" TEXT NOT NULL,
  "variantId" TEXT NOT NULL,
  "qtySystem" INTEGER NOT NULL,
  "qtyCounted" INTEGER,
  "variance" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CycleCountLine_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "CycleCountLine_countId_idx" ON "CycleCountLine"("countId");
ALTER TABLE "CycleCountLine" DROP CONSTRAINT IF EXISTS "CycleCountLine_countId_fkey";
ALTER TABLE "CycleCountLine"
  ADD CONSTRAINT "CycleCountLine_countId_fkey"
  FOREIGN KEY ("countId") REFERENCES "CycleCount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "ReplenishmentTask" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "warehouseId" TEXT NOT NULL,
  "variantId" TEXT NOT NULL,
  "fromLocationId" TEXT NOT NULL,
  "toLocationId" TEXT NOT NULL,
  "qty" INTEGER NOT NULL,
  "status" "ReplenishmentTaskStatus" NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "ReplenishmentTask_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ReplenishmentTask_tenantId_warehouseId_status_idx"
  ON "ReplenishmentTask"("tenantId", "warehouseId", "status");

CREATE TABLE IF NOT EXISTS "WmsKpiDaily" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "warehouseId" TEXT NOT NULL,
  "day" DATE NOT NULL,
  "pickerUserId" TEXT,
  "linesPicked" INTEGER NOT NULL DEFAULT 0,
  "linesShort" INTEGER NOT NULL DEFAULT 0,
  "putawayMinutes" DOUBLE PRECISION,
  "dockToStockMinutes" DOUBLE PRECISION,
  "countAccuracy" DOUBLE PRECISION,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WmsKpiDaily_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "WmsKpiDaily_tenantId_warehouseId_day_pickerUserId_key"
  ON "WmsKpiDaily"("tenantId", "warehouseId", "day", "pickerUserId");
CREATE INDEX IF NOT EXISTS "WmsKpiDaily_tenantId_day_idx" ON "WmsKpiDaily"("tenantId", "day");
