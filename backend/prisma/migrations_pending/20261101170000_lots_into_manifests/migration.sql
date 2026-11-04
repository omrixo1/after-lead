-- =============================================================================
-- ADDITIVE: copy ShipmentLot → ShippingManifest (keep ShipmentLot intact).
-- DO NOT APPLY until reviewed. No DROP / no RENAME of existing lot tables.
-- =============================================================================

-- 1) Extend ShippingManifestStatus (Draft = OPEN in app layer).
ALTER TYPE "ShippingManifestStatus" ADD VALUE IF NOT EXISTS 'HANDED_OVER';
ALTER TYPE "ShippingManifestStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';

-- 2) Lot-parity columns on ShippingManifest (nullable / defaults — additive).
ALTER TABLE "ShippingManifest"
  ADD COLUMN IF NOT EXISTS "capacity" INTEGER,
  ADD COLUMN IF NOT EXISTS "boxCount" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "governorate" TEXT,
  ADD COLUMN IF NOT EXISTS "createdById" TEXT,
  ADD COLUMN IF NOT EXISTS "handedOverAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "contentsVerifiedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "labelNeedsReprintAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "sourceLotId" TEXT;

-- Unique link back to source lot (one manifest copy per lot).
CREATE UNIQUE INDEX IF NOT EXISTS "ShippingManifest_sourceLotId_key"
  ON "ShippingManifest" ("sourceLotId");

CREATE INDEX IF NOT EXISTS "ShippingManifest_tenantId_sourceLotId_idx"
  ON "ShippingManifest" ("tenantId", "sourceLotId");

-- 3) Copy lots → manifests (id reused so QR / FKs stay stable if we point Order later).
--    Status map: OPEN→OPEN (Draft), CLOSED→CLOSED, HANDED_OVER→HANDED_OVER,
--                DONE→HANDED_OVER, CANCELLED→CANCELLED.
INSERT INTO "ShippingManifest" (
  "id",
  "tenantId",
  "code",
  "status",
  "warehouseId",
  "carrierAccountId",
  "note",
  "createdAt",
  "updatedAt",
  "closedAt",
  "capacity",
  "boxCount",
  "governorate",
  "createdById",
  "handedOverAt",
  "cancelledAt",
  "contentsVerifiedAt",
  "labelNeedsReprintAt",
  "sourceLotId",
  "locked"
)
SELECT
  l."id",
  l."tenantId",
  l."ref",
  CASE l."status"::text
    WHEN 'OPEN' THEN 'OPEN'::"ShippingManifestStatus"
    WHEN 'CLOSED' THEN 'CLOSED'::"ShippingManifestStatus"
    WHEN 'HANDED_OVER' THEN 'HANDED_OVER'::"ShippingManifestStatus"
    WHEN 'DONE' THEN 'HANDED_OVER'::"ShippingManifestStatus"
    WHEN 'CANCELLED' THEN 'CANCELLED'::"ShippingManifestStatus"
    ELSE 'OPEN'::"ShippingManifestStatus"
  END,
  l."warehouseId",
  l."carrierAccountId",
  l."note",
  l."createdAt",
  l."updatedAt",
  l."closedAt",
  l."capacity",
  l."boxCount",
  l."governorate",
  l."createdById",
  l."handedOverAt",
  l."cancelledAt",
  l."contentsVerifiedAt",
  l."labelNeedsReprintAt",
  l."id",
  CASE WHEN l."status"::text IN ('CLOSED', 'HANDED_OVER', 'DONE') THEN TRUE ELSE FALSE END
FROM "ShipmentLot" l
WHERE NOT EXISTS (
  SELECT 1 FROM "ShippingManifest" m WHERE m."sourceLotId" = l."id" OR m."id" = l."id"
)
ON CONFLICT ("tenantId", "code") DO NOTHING;

-- 4) Copy lot membership → ShippingManifestItem (via Order.lotId).
INSERT INTO "ShippingManifestItem" (
  "id",
  "manifestId",
  "orderId",
  "scannedAt",
  "scannedById"
)
SELECT
  md5(m."id" || ':' || o."id"),
  m."id",
  o."id",
  COALESCE(o."updatedAt", NOW()),
  NULL
FROM "Order" o
INNER JOIN "ShippingManifest" m ON m."sourceLotId" = o."lotId"
WHERE o."lotId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "ShippingManifestItem" i
    WHERE i."manifestId" = m."id" AND i."orderId" = o."id"
  );

-- 5) Settings: no schema change — app reads lots* columns as manifests* aliases.
--    ShipmentLot / ShipmentLotScanToken / Order.lotId intentionally KEPT.

-- Rollback note (manual): DELETE FROM "ShippingManifestItem" WHERE "manifestId" IN
--   (SELECT id FROM "ShippingManifest" WHERE "sourceLotId" IS NOT NULL);
--   DELETE FROM "ShippingManifest" WHERE "sourceLotId" IS NOT NULL;
--   (columns/enum values left in place — PostgreSQL cannot easily drop enum values).
