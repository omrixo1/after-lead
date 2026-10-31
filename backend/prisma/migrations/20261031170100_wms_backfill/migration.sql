-- WMS Phase 1b — BACKFILL idempotent (zones, STOCK-GENERAL, locationId, couches MIGRATION).
-- Prérequis : 20261031170000_wms_additive.
-- Ne pose PAS encore NOT NULL sur locationId (voir migrations_pending/…enforce…).
-- Pour multi-emplacements (RECV-IN, casiers) : drop de l’ancienne unique warehouse.

-- Zones défaut (INTERNAL actifs)
INSERT INTO "WarehouseZone" ("id", "tenantId", "warehouseId", "type", "name", "sortOrder", "active", "createdAt", "updatedAt")
SELECT
  'wz_' || substr(md5(w.id || z.type::text), 1, 20),
  w."tenantId", w.id, z.type::"WarehouseZoneType", z.name, z.sort_order, true,
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Warehouse" w
CROSS JOIN (VALUES
  ('RECEIVING', 'Réception', 10),
  ('STORAGE', 'Stockage', 20),
  ('STAGING', 'Préparation', 30),
  ('SHIPPING', 'Expédition', 40),
  ('RETURNS_QC', 'Retours / QC', 50),
  ('SCRAP', 'Rebut', 60)
) AS z(type, name, sort_order)
WHERE w."archivedAt" IS NULL AND w.kind = 'INTERNAL'
ON CONFLICT ("warehouseId", "type") DO NOTHING;

INSERT INTO "WarehouseLocation" (
  "id", "tenantId", "warehouseId", "zoneId", "code", "barcode", "pickable", "active", "sortOrder", "isDefault", "createdAt", "updatedAt"
)
SELECT
  'wl_' || substr(md5(w.id || 'STOCK-GENERAL'), 1, 20),
  w."tenantId", w.id, z.id, 'STOCK-GENERAL',
  'LOC-' || upper(substr(md5(w.id), 1, 10)),
  true, true, 0, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Warehouse" w
JOIN "WarehouseZone" z ON z."warehouseId" = w.id AND z.type = 'STORAGE'
WHERE w."archivedAt" IS NULL AND w.kind = 'INTERNAL'
ON CONFLICT ("warehouseId", "code") DO NOTHING;

-- Miroir pour WH externes / archivés (FK levels)
INSERT INTO "WarehouseZone" ("id", "tenantId", "warehouseId", "type", "name", "sortOrder", "active", "createdAt", "updatedAt")
SELECT
  'wz_' || substr(md5(w.id || 'STORAGE'), 1, 20),
  w."tenantId", w.id, 'STORAGE'::"WarehouseZoneType", 'Stockage', 20, true,
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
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
  w."tenantId", w.id, z.id, 'STOCK-GENERAL',
  'LOC-' || upper(substr(md5(w.id), 1, 10)),
  false, true, 0, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Warehouse" w
JOIN "WarehouseZone" z ON z."warehouseId" = w.id AND z.type = 'STORAGE'
WHERE NOT EXISTS (
  SELECT 1 FROM "WarehouseLocation" l WHERE l."warehouseId" = w.id AND l.code = 'STOCK-GENERAL'
)
ON CONFLICT ("warehouseId", "code") DO NOTHING;

UPDATE "InventoryLevel" il
SET "locationId" = l.id
FROM "WarehouseLocation" l
WHERE l."warehouseId" = il."warehouseId"
  AND l.code = 'STOCK-GENERAL'
  AND il."locationId" IS NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "InventoryLevel" WHERE "locationId" IS NULL) THEN
    RAISE EXCEPTION 'WMS backfill failed: InventoryLevel.locationId still null';
  END IF;
END $$;

-- Permet plusieurs emplacements / variante (WMS) tout en gardant locationId nullable en DDL
ALTER TABLE "InventoryLevel" DROP CONSTRAINT IF EXISTS "InventoryLevel_variantId_warehouseId_key";
DROP INDEX IF EXISTS "InventoryLevel_variantId_warehouseId_key";
CREATE UNIQUE INDEX IF NOT EXISTS "InventoryLevel_variantId_locationId_key"
  ON "InventoryLevel"("variantId", "locationId");

INSERT INTO "StockLayer" (
  "id", "tenantId", "variantId", "warehouseId", "locationId",
  "receivedAt", "sourceType", "sourceRef", "qtyReceived", "qtyRemaining",
  "unitCost", "createdAt", "updatedAt"
)
SELECT
  'sl_' || substr(md5(il.id || 'MIGRATION'), 1, 22),
  v."tenantId", il."variantId", il."warehouseId", il."locationId",
  COALESCE(
    (SELECT MAX(m."createdAt") FROM "InventoryMovement" m
     WHERE m."variantId" = il."variantId" AND m."warehouseId" = il."warehouseId" AND m.type = 'RECEIVE'),
    CURRENT_TIMESTAMP
  ),
  'MIGRATION'::"StockLayerSourceType",
  'wms-phase1:' || il.id,
  GREATEST(il."onHand", 0),
  GREATEST(il."onHand", 0),
  v."costPrice",
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "InventoryLevel" il
JOIN "Variant" v ON v.id = il."variantId"
WHERE il."onHand" > 0
  AND il."locationId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "StockLayer" s
    WHERE s."variantId" = il."variantId" AND s."locationId" = il."locationId" AND s."sourceType" = 'MIGRATION'
  );
