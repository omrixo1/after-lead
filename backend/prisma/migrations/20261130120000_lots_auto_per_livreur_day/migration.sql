-- Lots are now automatic: one lot per livreur and per day (= the bordereau de remise).
-- Data only, no schema change. Parcels already « Prêt à expédier » (sent to a carrier) without a lot are put in the
-- lot of their livreur for the day they were sent (Africa/Tunis calendar day). Re-runnable: it only touches parcels
-- that still have no lot.

DROP TABLE IF EXISTS _lot_groups;
CREATE TEMP TABLE _lot_groups AS
WITH groups AS (
  SELECT
    o."tenantId",
    COALESCE(o."carrierAccountId", o."assignedCarrierAccountId") AS "carrierAccountId",
    to_char(((COALESCE(o."shipmentSyncedAt", o."updatedAt") AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Tunis')::date, 'YYMMDD') AS "dayKey",
    min(COALESCE(o."shipmentSyncedAt", o."updatedAt")) AS "firstSentAt"
  FROM "Order" o
  WHERE o."status" = 'READY_TO_SHIP'
    AND o."cancelled" = false
    AND o."lotId" IS NULL
    AND o."trackingNumber" IS NOT NULL
    AND COALESCE(o."carrierAccountId", o."assignedCarrierAccountId") IS NOT NULL
  GROUP BY 1, 2, 3
)
SELECT
  g.*,
  'lot' || md5(g."tenantId" || g."carrierAccountId" || g."dayKey" || clock_timestamp()::text) AS "lotId",
  'LOT-' || g."dayKey" || '-' || lpad(
    (
      row_number() OVER (PARTITION BY g."tenantId", g."dayKey" ORDER BY g."firstSentAt", g."carrierAccountId")
      + COALESCE((
        SELECT count(*) FROM "ShipmentLot" l
        WHERE l."tenantId" = g."tenantId" AND l."ref" LIKE 'LOT-' || g."dayKey" || '-%'
      ), 0)
    )::text, 2, '0') AS "ref"
FROM groups g;

INSERT INTO "ShipmentLot" ("id", "tenantId", "ref", "status", "carrierAccountId", "boxCount", "createdAt", "updatedAt")
SELECT "lotId", "tenantId", "ref", 'OPEN', "carrierAccountId", 1, "firstSentAt", now()
FROM _lot_groups;

UPDATE "Order" o
SET "lotId" = g."lotId", "lotBoxIndex" = 1
FROM _lot_groups g
WHERE o."status" = 'READY_TO_SHIP'
  AND o."cancelled" = false
  AND o."lotId" IS NULL
  AND o."trackingNumber" IS NOT NULL
  AND o."tenantId" = g."tenantId"
  AND COALESCE(o."carrierAccountId", o."assignedCarrierAccountId") = g."carrierAccountId"
  AND to_char(((COALESCE(o."shipmentSyncedAt", o."updatedAt") AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Tunis')::date, 'YYMMDD') = g."dayKey";

DROP TABLE _lot_groups;
