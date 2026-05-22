-- Figé à la création de la commande : évite les conflits COD quand la config boutique change.
ALTER TABLE "UniversalOrder"
  ADD COLUMN IF NOT EXISTS "fulfillmentActiveModesSnapshot" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

UPDATE "UniversalOrder" uo
SET "fulfillmentActiveModesSnapshot" = fc."fulfillmentActiveModes"
FROM "FulfillmentConfig" fc
WHERE uo."fulfillmentConfigId" = fc.id
  AND cardinality(uo."fulfillmentActiveModesSnapshot") = 0
  AND cardinality(fc."fulfillmentActiveModes") > 0;
