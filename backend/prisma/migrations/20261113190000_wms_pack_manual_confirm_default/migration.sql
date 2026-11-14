-- New team permission wms.pack.manual_confirm (+1 without scan at packing).
-- On by default for warehouse managers: teams holding wms.all_warehouses get it once.
-- Additive + idempotent; removable per team afterwards in Settings > Teams.
UPDATE "WorkTeam"
SET "permissions" = "permissions" || '["wms.pack.manual_confirm"]'::jsonb,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE jsonb_typeof("permissions") = 'array'
  AND "permissions" ? 'wms.all_warehouses'
  AND NOT ("permissions" ? 'wms.pack.manual_confirm');
