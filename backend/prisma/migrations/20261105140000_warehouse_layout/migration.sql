-- Visual warehouse designer (WMS) — ADDITIVE ONLY.
-- Do NOT apply from local against Supabase; GitHub deploy runs migrate deploy.

-- Extra operational zone types for layout + location attachment.
ALTER TYPE "WarehouseZoneType" ADD VALUE IF NOT EXISTS 'QUALITY_CHECK';
ALTER TYPE "WarehouseZoneType" ADD VALUE IF NOT EXISTS 'PICKING';
ALTER TYPE "WarehouseZoneType" ADD VALUE IF NOT EXISTS 'PACKING';
ALTER TYPE "WarehouseZoneType" ADD VALUE IF NOT EXISTS 'QUARANTINE';

DO $$ BEGIN
  CREATE TYPE "WarehouseLayoutVersionStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "WarehouseLayoutElementKind" AS ENUM (
    'WALL', 'DOOR', 'COLUMN', 'NO_GO', 'ZONE',
    'RACK', 'PALLET_RACK', 'FLOOR_BULK', 'BIN_WALL'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "WarehouseLayout" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "warehouseId" TEXT NOT NULL,
  "namingRule" TEXT NOT NULL DEFAULT '{zone}-{aisle}-{bay}-{level}-{position}',
  "widthM" DOUBLE PRECISION NOT NULL DEFAULT 20,
  "heightM" DOUBLE PRECISION NOT NULL DEFAULT 15,
  "draftVersionId" TEXT,
  "publishedVersionId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WarehouseLayout_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "WarehouseLayout_warehouseId_key" ON "WarehouseLayout"("warehouseId");
CREATE INDEX IF NOT EXISTS "WarehouseLayout_tenantId_idx" ON "WarehouseLayout"("tenantId");

ALTER TABLE "WarehouseLayout" DROP CONSTRAINT IF EXISTS "WarehouseLayout_warehouseId_fkey";
ALTER TABLE "WarehouseLayout"
  ADD CONSTRAINT "WarehouseLayout_warehouseId_fkey"
  FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "WarehouseLayoutVersion" (
  "id" TEXT NOT NULL,
  "layoutId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "status" "WarehouseLayoutVersionStatus" NOT NULL DEFAULT 'DRAFT',
  "snapshot" JSONB NOT NULL,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdByUserId" TEXT,
  "publishedAt" TIMESTAMP(3),
  "publishedByUserId" TEXT,
  CONSTRAINT "WarehouseLayoutVersion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "WarehouseLayoutVersion_layoutId_version_key"
  ON "WarehouseLayoutVersion"("layoutId", "version");
CREATE INDEX IF NOT EXISTS "WarehouseLayoutVersion_layoutId_status_idx"
  ON "WarehouseLayoutVersion"("layoutId", "status");

ALTER TABLE "WarehouseLayoutVersion" DROP CONSTRAINT IF EXISTS "WarehouseLayoutVersion_layoutId_fkey";
ALTER TABLE "WarehouseLayoutVersion"
  ADD CONSTRAINT "WarehouseLayoutVersion_layoutId_fkey"
  FOREIGN KEY ("layoutId") REFERENCES "WarehouseLayout"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "WarehouseLayoutElement" (
  "id" TEXT NOT NULL,
  "versionId" TEXT NOT NULL,
  "clientKey" TEXT NOT NULL,
  "kind" "WarehouseLayoutElementKind" NOT NULL,
  "zoneType" "WarehouseZoneType",
  "name" TEXT,
  "x" DOUBLE PRECISION NOT NULL,
  "y" DOUBLE PRECISION NOT NULL,
  "width" DOUBLE PRECISION NOT NULL,
  "height" DOUBLE PRECISION NOT NULL,
  "rotationDeg" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "zIndex" INTEGER NOT NULL DEFAULT 0,
  "config" JSONB NOT NULL DEFAULT '{}',
  "locationMap" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WarehouseLayoutElement_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "WarehouseLayoutElement_versionId_clientKey_key"
  ON "WarehouseLayoutElement"("versionId", "clientKey");
CREATE INDEX IF NOT EXISTS "WarehouseLayoutElement_versionId_idx"
  ON "WarehouseLayoutElement"("versionId");

ALTER TABLE "WarehouseLayoutElement" DROP CONSTRAINT IF EXISTS "WarehouseLayoutElement_versionId_fkey";
ALTER TABLE "WarehouseLayoutElement"
  ADD CONSTRAINT "WarehouseLayoutElement_versionId_fkey"
  FOREIGN KEY ("versionId") REFERENCES "WarehouseLayoutVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
