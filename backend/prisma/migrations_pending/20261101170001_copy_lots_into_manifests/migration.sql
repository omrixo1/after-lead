-- =============================================================================
-- DATA COPY ONLY: ShipmentLot → ShippingManifest (+ items via Order.lotId).
-- Requires 20261101170000_manifest_lot_parity_schema already applied.
-- DO NOT APPLY until reviewed. Keeps ShipmentLot / Order.lotId intact.
-- =============================================================================

-- Pre-checks: fail loudly on collisions / unknown statuses (no silent skip).
DO $$
DECLARE
  unknown_statuses text;
  code_collisions  integer;
  dual_membership  integer;
  sample           text;
BEGIN
  SELECT string_agg(DISTINCT l."status"::text, ', ' ORDER BY l."status"::text)
  INTO unknown_statuses
  FROM "ShipmentLot" l
  WHERE l."status"::text NOT IN ('OPEN', 'CLOSED', 'HANDED_OVER', 'DONE', 'CANCELLED');

  IF unknown_statuses IS NOT NULL THEN
    RAISE EXCEPTION
      'copy_lots_into_manifests: unknown ShipmentLot.status value(s): %',
      unknown_statuses;
  END IF;

  -- Lot ref would collide with an existing manifest code for the same tenant
  -- (and that manifest is not already the copy of this lot).
  SELECT COUNT(*)::integer, string_agg(l."tenantId" || '/' || l."ref", ', ')
  INTO code_collisions, sample
  FROM "ShipmentLot" l
  INNER JOIN "ShippingManifest" m
    ON m."tenantId" = l."tenantId" AND m."code" = l."ref"
  WHERE m."id" IS DISTINCT FROM l."id"
    AND (m."sourceLotId" IS DISTINCT FROM l."id");

  IF code_collisions > 0 THEN
    RAISE EXCEPTION
      'copy_lots_into_manifests: % lot ref(s) collide with existing ShippingManifest.code for the same tenant (examples: %)',
      code_collisions,
      LEFT(COALESCE(sample, ''), 500);
  END IF;

  -- Order already on a lot AND already an item of another non-cancelled manifest
  -- (not the manifest that will be created/identified by this lot).
  SELECT COUNT(*)::integer, string_agg(o."id", ', ')
  INTO dual_membership, sample
  FROM "Order" o
  INNER JOIN "ShippingManifestItem" i ON i."orderId" = o."id"
  INNER JOIN "ShippingManifest" m ON m."id" = i."manifestId"
  WHERE o."lotId" IS NOT NULL
    AND m."status"::text IS DISTINCT FROM 'CANCELLED'
    AND m."id" IS DISTINCT FROM o."lotId"
    AND (m."sourceLotId" IS DISTINCT FROM o."lotId");

  IF dual_membership > 0 THEN
    RAISE EXCEPTION
      'copy_lots_into_manifests: % order(s) with lotId already belong to another non-cancelled manifest (examples: %)',
      dual_membership,
      LEFT(COALESCE(sample, ''), 500);
  END IF;
END $$;

-- Copy lots → manifests (id reused so QR / FKs stay stable if we point Order later).
-- Status map: OPEN→OPEN, CLOSED→CLOSED, HANDED_OVER→HANDED_OVER,
--             DONE→HANDED_OVER, CANCELLED→CANCELLED.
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
    ELSE (
      -- Unreachable if pre-check passed; keep as hard fail.
      CASE
        WHEN false THEN NULL
        ELSE (
          SELECT NULL::"ShippingManifestStatus"
          FROM (
            SELECT 1 / 0
          ) AS _force_error
        )
      END
    )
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
);

-- Copy lot membership → ShippingManifestItem (via Order.lotId).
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

-- Settings: no schema change — app reads lots* columns as manifests* aliases.
-- ShipmentLot / ShipmentLotScanToken / Order.lotId intentionally KEPT.

-- Rollback note (manual): DELETE FROM "ShippingManifestItem" WHERE "manifestId" IN
--   (SELECT id FROM "ShippingManifest" WHERE "sourceLotId" IS NOT NULL);
--   DELETE FROM "ShippingManifest" WHERE "sourceLotId" IS NOT NULL;
--   (columns/enum values left in place — PostgreSQL cannot easily drop enum values).
