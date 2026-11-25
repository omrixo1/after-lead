-- Order stages become the single source of truth for the order flow:
--  * OrderStage.modeScope ties a stage to a reservation mode (null = both modes). Only the two
--    CONFIRMED twins use it: "Confirmée / À préparer" (SHELF) and "À étiqueter" (PARCEL_ONLY).
--  * "À étiqueter" (To label) and "Retour en cours" (Return in progress) become real, visible
--    stages (renameable, assignable to teams, usable in carrier mapping).
-- Additive: one nullable column + one CHECK + new stage rows. Existing stages are only re-tagged
-- (modeScope) or, for PARCEL_ONLY tenants, have their CONFIRMED orders moved to the new stage.

ALTER TABLE "OrderStage" ADD COLUMN "modeScope" TEXT;
ALTER TABLE "OrderStage"
  ADD CONSTRAINT "OrderStage_modeScope_check"
  CHECK ("modeScope" IS NULL OR "modeScope" IN ('SHELF', 'PARCEL_ONLY'));

-- 1. The visible CONFIRMED default is the classic ("À préparer") stage.
UPDATE "OrderStage"
SET "modeScope" = 'SHELF'
WHERE "globalStatus" = 'CONFIRMED' AND "hidden" = false AND "isDefault" = true;

-- 2. "À étiqueter": PARCEL_ONLY twin of CONFIRMED, one per tenant (not default yet).
INSERT INTO "OrderStage"
  ("id", "tenantId", "name", "nameI18n", "description", "color", "globalStatus", "position",
   "enabled", "isDefault", "hidden", "modeScope", "createdAt", "updatedAt")
SELECT
  md5(random()::text || clock_timestamp()::text || t."id" || 'to-label'),
  t."id",
  'À étiqueter',
  '{"fr":"À étiqueter","en":"To label","ar":"للتوسيم"}'::jsonb,
  '',
  '#0d9488',
  'CONFIRMED',
  COALESCE((SELECT MAX(s."position") FROM "OrderStage" s WHERE s."tenantId" = t."id" AND s."hidden" = false), 0) + 10,
  true, false, false, 'PARCEL_ONLY', now(), now()
FROM "Tenant" t
WHERE NOT EXISTS (
  SELECT 1 FROM "OrderStage" s
  WHERE s."tenantId" = t."id" AND s."globalStatus" = 'CONFIRMED' AND s."modeScope" = 'PARCEL_ONLY'
);

-- Same team visibility as the classic CONFIRMED stage, so no team loses sight of these orders.
INSERT INTO "TeamStageAccess" ("id", "teamId", "stageId", "canView", "canManage")
SELECT
  md5(random()::text || clock_timestamp()::text || a."teamId" || twin."id"),
  a."teamId", twin."id", a."canView", a."canManage"
FROM "OrderStage" twin
JOIN "OrderStage" shelf
  ON shelf."tenantId" = twin."tenantId" AND shelf."globalStatus" = 'CONFIRMED' AND shelf."modeScope" = 'SHELF'
JOIN "TeamStageAccess" a ON a."stageId" = shelf."id"
WHERE twin."globalStatus" = 'CONFIRMED' AND twin."modeScope" = 'PARCEL_ONLY'
ON CONFLICT ("teamId", "stageId") DO NOTHING;

-- 3. PARCEL_ONLY tenants: "À étiqueter" is the CONFIRMED default and takes the CONFIRMED orders.
UPDATE "Order" o
SET "stageId" = twin."id"
FROM "OrderStage" shelf
JOIN "OrderStage" twin
  ON twin."tenantId" = shelf."tenantId" AND twin."globalStatus" = 'CONFIRMED' AND twin."modeScope" = 'PARCEL_ONLY'
JOIN "TenantInventorySettings" s
  ON s."tenantId" = shelf."tenantId" AND s."reservationMode" = 'PARCEL_ONLY'
WHERE shelf."globalStatus" = 'CONFIRMED' AND shelf."modeScope" = 'SHELF' AND shelf."isDefault" = true
  AND o."stageId" = shelf."id" AND o."status" = 'CONFIRMED';

UPDATE "OrderStage" shelf
SET "isDefault" = false
FROM "TenantInventorySettings" s
WHERE s."tenantId" = shelf."tenantId" AND s."reservationMode" = 'PARCEL_ONLY'
  AND shelf."globalStatus" = 'CONFIRMED' AND shelf."modeScope" = 'SHELF' AND shelf."isDefault" = true;

UPDATE "OrderStage" twin
SET "isDefault" = true
FROM "TenantInventorySettings" s
WHERE s."tenantId" = twin."tenantId" AND s."reservationMode" = 'PARCEL_ONLY'
  AND twin."globalStatus" = 'CONFIRMED' AND twin."modeScope" = 'PARCEL_ONLY' AND twin."hidden" = false;

-- 4. "Retour en cours": visible default stage of RETURN_IN_TRANSIT. The hidden system fallback of
--    some tenants carries isDefault = true, which would collide with the one-default-per-status
--    unique index; a hidden row's isDefault is never read, so it is cleared first.
UPDATE "OrderStage"
SET "isDefault" = false
WHERE "globalStatus" = 'RETURN_IN_TRANSIT' AND "hidden" = true AND "isDefault" = true;

INSERT INTO "OrderStage"
  ("id", "tenantId", "name", "nameI18n", "description", "color", "globalStatus", "position",
   "enabled", "isDefault", "hidden", "createdAt", "updatedAt")
SELECT
  md5(random()::text || clock_timestamp()::text || t."id" || 'return-in-transit'),
  t."id",
  'Retour en cours',
  '{}'::jsonb,
  '',
  '#e11d48',
  'RETURN_IN_TRANSIT',
  COALESCE((SELECT MAX(s."position") FROM "OrderStage" s WHERE s."tenantId" = t."id" AND s."hidden" = false), 0) + 10,
  true, true, false, now(), now()
FROM "Tenant" t
WHERE NOT EXISTS (
  SELECT 1 FROM "OrderStage" s
  WHERE s."tenantId" = t."id" AND s."globalStatus" = 'RETURN_IN_TRANSIT' AND s."hidden" = false
);

-- Orders already "Retour en cours" sat on the hidden fallback: show them in the new visible stage.
UPDATE "Order" o
SET "stageId" = vis."id"
FROM "OrderStage" hid
JOIN "OrderStage" vis
  ON vis."tenantId" = hid."tenantId" AND vis."globalStatus" = 'RETURN_IN_TRANSIT'
 AND vis."hidden" = false AND vis."isDefault" = true
WHERE hid."globalStatus" = 'RETURN_IN_TRANSIT' AND hid."hidden" = true
  AND o."stageId" = hid."id" AND o."status" = 'RETURN_IN_TRANSIT';
