-- FulfillmentConfig scoped per ChannelIntegration (store-level).
ALTER TABLE "FulfillmentConfig"
  ADD COLUMN IF NOT EXISTS "channelIntegrationId" TEXT,
  ADD COLUMN IF NOT EXISTS "fulfillmentCenterConfirmationMode" TEXT DEFAULT 'FULFILLMENT_CENTER',
  ADD COLUMN IF NOT EXISTS "fulfillmentActiveModes" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "fulfillmentCenterPartner" TEXT,
  ADD COLUMN IF NOT EXISTS "deliveryCompanyPartner" TEXT;

-- Backfill existing rows to tenant first integration.
WITH first_integration AS (
  SELECT DISTINCT ON ("tenantId") "tenantId", id
  FROM "ChannelIntegration"
  ORDER BY "tenantId", "createdAt" ASC
)
UPDATE "FulfillmentConfig" fc
SET "channelIntegrationId" = fi.id
FROM first_integration fi
WHERE fc."channelIntegrationId" IS NULL
  AND fi."tenantId" = fc."tenantId";

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'FulfillmentConfig_channelIntegrationId_fkey'
  ) THEN
    ALTER TABLE "FulfillmentConfig"
      ADD CONSTRAINT "FulfillmentConfig_channelIntegrationId_fkey"
      FOREIGN KEY ("channelIntegrationId") REFERENCES "ChannelIntegration"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "FulfillmentConfig_channelIntegrationId_key"
  ON "FulfillmentConfig"("channelIntegrationId");

-- Backfill existing orders with the most specific fulfillment config.
UPDATE "UniversalOrder" uo
SET "fulfillmentConfigId" = fc.id
FROM "FulfillmentConfig" fc
WHERE uo."fulfillmentConfigId" IS NULL
  AND fc."channelIntegrationId" IS NOT NULL
  AND uo."channelIntegrationId" = fc."channelIntegrationId";

UPDATE "UniversalOrder" uo
SET "fulfillmentConfigId" = fc.id
FROM "FulfillmentConfig" fc
WHERE uo."fulfillmentConfigId" IS NULL
  AND fc."isDefault" = TRUE
  AND fc."tenantId" = uo."tenantId";
