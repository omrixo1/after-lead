-- Seed every warehouse once so request paths never create zones/locations.
-- Additive + idempotent: inserts only what is missing (ON CONFLICT DO NOTHING).
-- 20261031170100_wms_backfill seeded 6 zones; QUALITY_CHECK, PICKING, PACKING and
-- QUARANTINE were added to the defaults later and were created lazily per request.

-- 10 default zones (INTERNAL, not archived)
INSERT INTO "WarehouseZone" ("id", "tenantId", "warehouseId", "type", "name", "sortOrder", "active", "createdAt", "updatedAt")
SELECT
  'wz_' || substr(md5(w.id || z.type::text), 1, 20),
  w."tenantId", w.id, z.type::"WarehouseZoneType", z.name, z.sort_order, true,
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Warehouse" w
CROSS JOIN (VALUES
  ('RECEIVING', 'Réception', 10),
  ('QUALITY_CHECK', 'Contrôle qualité', 15),
  ('STORAGE', 'Stockage', 20),
  ('PICKING', 'Picking', 25),
  ('STAGING', 'Préparation', 30),
  ('PACKING', 'Colisage', 35),
  ('SHIPPING', 'Expédition', 40),
  ('RETURNS_QC', 'Retours / QC', 50),
  ('QUARANTINE', 'Quarantaine', 55),
  ('SCRAP', 'Rebut', 60)
) AS z(type, name, sort_order)
WHERE w."archivedAt" IS NULL AND w.kind = 'INTERNAL'
ON CONFLICT DO NOTHING;

-- STORAGE zone for every other warehouse (stock levels need STOCK-GENERAL)
INSERT INTO "WarehouseZone" ("id", "tenantId", "warehouseId", "type", "name", "sortOrder", "active", "createdAt", "updatedAt")
SELECT
  'wz_' || substr(md5(w.id || 'STORAGE'), 1, 20),
  w."tenantId", w.id, 'STORAGE'::"WarehouseZoneType", 'Stockage', 20, true,
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Warehouse" w
ON CONFLICT DO NOTHING;

-- STOCK-GENERAL (every warehouse)
INSERT INTO "WarehouseLocation" (
  "id", "tenantId", "warehouseId", "zoneId", "code", "barcode", "pickable", "active", "sortOrder", "isDefault", "createdAt", "updatedAt"
)
SELECT
  'wl_' || substr(md5(w.id || 'STOCK-GENERAL'), 1, 20),
  w."tenantId", w.id, z.id, 'STOCK-GENERAL',
  'LOC-' || upper(right(w.id, 8)),
  true, true, 0, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Warehouse" w
JOIN "WarehouseZone" z ON z."warehouseId" = w.id AND z.type = 'STORAGE'
ON CONFLICT DO NOTHING;

-- RECV-IN (INTERNAL, not archived)
INSERT INTO "WarehouseLocation" (
  "id", "tenantId", "warehouseId", "zoneId", "code", "barcode", "pickable", "active", "sortOrder", "isDefault", "createdAt", "updatedAt"
)
SELECT
  'wl_' || substr(md5(w.id || 'RECV-IN'), 1, 20),
  w."tenantId", w.id, z.id, 'RECV-IN',
  'LOC-RECV-' || upper(right(w.id, 6)),
  false, true, 0, false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Warehouse" w
JOIN "WarehouseZone" z ON z."warehouseId" = w.id AND z.type = 'RECEIVING'
WHERE w."archivedAt" IS NULL AND w.kind = 'INTERNAL'
ON CONFLICT DO NOTHING;
