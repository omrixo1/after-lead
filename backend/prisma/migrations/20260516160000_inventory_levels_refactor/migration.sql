-- Inventory refactor phase 1: InventoryLevel, movement enum extensions, PackPick warehouse.

-- 1) Extend InventoryMovementType (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'InventoryMovementType' AND e.enumlabel = 'TRANSFER_OUT'
  ) THEN
    ALTER TYPE "InventoryMovementType" ADD VALUE 'TRANSFER_OUT';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'InventoryMovementType' AND e.enumlabel = 'TRANSFER_IN'
  ) THEN
    ALTER TYPE "InventoryMovementType" ADD VALUE 'TRANSFER_IN';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'InventoryMovementType' AND e.enumlabel = 'IMPORT'
  ) THEN
    ALTER TYPE "InventoryMovementType" ADD VALUE 'IMPORT';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'InventoryMovementType' AND e.enumlabel = 'SYNC_ADJUSTMENT'
  ) THEN
    ALTER TYPE "InventoryMovementType" ADD VALUE 'SYNC_ADJUSTMENT';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'InventoryMovementType' AND e.enumlabel = 'PO_RESERVED'
  ) THEN
    ALTER TYPE "InventoryMovementType" ADD VALUE 'PO_RESERVED';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'InventoryMovementType' AND e.enumlabel = 'PO_RECEIVED'
  ) THEN
    ALTER TYPE "InventoryMovementType" ADD VALUE 'PO_RECEIVED';
  END IF;
END $$;

-- 2) PackPickOrder warehouse context
ALTER TABLE "PackPickOrder"
ADD COLUMN IF NOT EXISTS "warehouseId" TEXT;

CREATE INDEX IF NOT EXISTS "PackPickOrder_warehouseId_idx" ON "PackPickOrder"("warehouseId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PackPickOrder_warehouseId_fkey') THEN
    ALTER TABLE "PackPickOrder"
      ADD CONSTRAINT "PackPickOrder_warehouseId_fkey"
      FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 3) InventoryLevel table
CREATE TABLE IF NOT EXISTS "InventoryLevel" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "inventoryItemId" TEXT NOT NULL,
  "warehouseId" TEXT NOT NULL,
  "quantityInternal" INTEGER NOT NULL DEFAULT 0,
  "quantityReserved" INTEGER NOT NULL DEFAULT 0,
  "quantityIncoming" INTEGER NOT NULL DEFAULT 0,
  "quantityFulfillment" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "InventoryLevel_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "InventoryLevel_inventoryItemId_warehouseId_key"
  ON "InventoryLevel"("inventoryItemId", "warehouseId");
CREATE INDEX IF NOT EXISTS "InventoryLevel_tenantId_idx" ON "InventoryLevel"("tenantId");
CREATE INDEX IF NOT EXISTS "InventoryLevel_warehouseId_idx" ON "InventoryLevel"("warehouseId");
CREATE INDEX IF NOT EXISTS "InventoryLevel_tenantId_warehouseId_idx"
  ON "InventoryLevel"("tenantId", "warehouseId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'InventoryLevel_tenantId_fkey') THEN
    ALTER TABLE "InventoryLevel"
      ADD CONSTRAINT "InventoryLevel_tenantId_fkey"
      FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'InventoryLevel_inventoryItemId_fkey') THEN
    ALTER TABLE "InventoryLevel"
      ADD CONSTRAINT "InventoryLevel_inventoryItemId_fkey"
      FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'InventoryLevel_warehouseId_fkey') THEN
    ALTER TABLE "InventoryLevel"
      ADD CONSTRAINT "InventoryLevel_warehouseId_fkey"
      FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 4) Default warehouse per tenant (for backfill)
INSERT INTO "Warehouse" ("id", "tenantId", "name", "isDefault", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  t."id",
  'Entrepôt principal',
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Tenant" t
WHERE NOT EXISTS (
  SELECT 1 FROM "Warehouse" w WHERE w."tenantId" = t."id"
);

-- 5) Backfill InventoryLevel from InventoryItem (idempotent)
INSERT INTO "InventoryLevel" (
  "id",
  "tenantId",
  "inventoryItemId",
  "warehouseId",
  "quantityInternal",
  "quantityReserved",
  "quantityIncoming",
  "quantityFulfillment",
  "createdAt",
  "updatedAt"
)
SELECT
  gen_random_uuid()::text,
  i."tenantId",
  i."id",
  COALESCE(
    i."warehouseId",
    (
      SELECT w."id"
      FROM "Warehouse" w
      WHERE w."tenantId" = i."tenantId"
      ORDER BY w."isDefault" DESC, w."createdAt" ASC
      LIMIT 1
    )
  ),
  i."quantityInternal",
  i."quantityReserved",
  COALESCE(i."quantityIncoming", 0),
  i."quantityFulfillment",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "InventoryItem" i
WHERE i."tenantId" IS NOT NULL
  AND COALESCE(
    i."warehouseId",
    (
      SELECT w."id"
      FROM "Warehouse" w
      WHERE w."tenantId" = i."tenantId"
      ORDER BY w."isDefault" DESC, w."createdAt" ASC
      LIMIT 1
    )
  ) IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM "InventoryLevel" il
    WHERE il."inventoryItemId" = i."id"
      AND il."warehouseId" = COALESCE(
        i."warehouseId",
        (
          SELECT w."id"
          FROM "Warehouse" w
          WHERE w."tenantId" = i."tenantId"
          ORDER BY w."isDefault" DESC, w."createdAt" ASC
          LIMIT 1
        )
      )
  );

-- 6) Align legacy warehouseId on items that have stock but no warehouse set
UPDATE "InventoryItem" i
SET "warehouseId" = il."warehouseId"
FROM "InventoryLevel" il
WHERE il."inventoryItemId" = i."id"
  AND i."warehouseId" IS NULL
  AND (
    i."quantityInternal" <> 0
    OR i."quantityReserved" <> 0
    OR COALESCE(i."quantityIncoming", 0) <> 0
    OR i."quantityFulfillment" <> 0
  );
