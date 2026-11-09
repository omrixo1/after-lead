-- Additive: new storage types for the "Add shelves" wizard.
ALTER TYPE "WarehouseRackType" ADD VALUE IF NOT EXISTS 'CLOTHING_RAIL';
ALTER TYPE "WarehouseRackType" ADD VALUE IF NOT EXISTS 'DRAWER_CABINET';
ALTER TYPE "WarehouseRackType" ADD VALUE IF NOT EXISTS 'COLD_STORAGE';
ALTER TYPE "WarehouseRackType" ADD VALUE IF NOT EXISTS 'SECURE_CAGE';
ALTER TYPE "WarehouseRackType" ADD VALUE IF NOT EXISTS 'RETURNS_AREA';
ALTER TYPE "WarehouseRackType" ADD VALUE IF NOT EXISTS 'CUSTOM';

-- Additive: optional area flags (default false, no backfill needed).
ALTER TABLE "WarehouseArea" ADD COLUMN IF NOT EXISTS "temperatureControlled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "WarehouseArea" ADD COLUMN IF NOT EXISTS "secure" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "WarehouseArea" ADD COLUMN IF NOT EXISTS "returnsArea" BOOLEAN NOT NULL DEFAULT false;
