-- Canonicalize fulfillmentCenterConfirmationMode values across SaaS tenants.

UPDATE "FulfillmentConfig"
SET "fulfillmentCenterConfirmationMode" = 'INTERNAL_TEAM'
WHERE "fulfillmentCenterConfirmationMode" IN ('INTERNAL', 'internal', 'Internal')
   OR TRIM(COALESCE("fulfillmentCenterConfirmationMode", '')) = '';

UPDATE "AppSettings"
SET "fulfillmentCenterConfirmationMode" = 'INTERNAL_TEAM'
WHERE "fulfillmentCenterConfirmationMode" IN ('INTERNAL', 'internal', 'Internal')
   OR TRIM(COALESCE("fulfillmentCenterConfirmationMode", '')) = '';

DO $$
DECLARE
  bad_fc integer;
  bad_app integer;
BEGIN
  SELECT COUNT(*)::integer INTO bad_fc
  FROM "FulfillmentConfig"
  WHERE "fulfillmentCenterConfirmationMode" IS NOT NULL
    AND "fulfillmentCenterConfirmationMode" NOT IN ('FULFILLMENT_CENTER', 'INTERNAL_TEAM');

  SELECT COUNT(*)::integer INTO bad_app
  FROM "AppSettings"
  WHERE "fulfillmentCenterConfirmationMode" IS NOT NULL
    AND "fulfillmentCenterConfirmationMode" NOT IN ('FULFILLMENT_CENTER', 'INTERNAL_TEAM');

  IF bad_fc > 0 OR bad_app > 0 THEN
    RAISE EXCEPTION 'fc_confirmation_mode_canonical: % FulfillmentConfig + % AppSettings rows with unexpected values',
      bad_fc, bad_app;
  END IF;
END $$;

ALTER TABLE "FulfillmentConfig"
  DROP CONSTRAINT IF EXISTS "FulfillmentConfig_fc_confirmation_mode_check";

ALTER TABLE "FulfillmentConfig"
  ADD CONSTRAINT "FulfillmentConfig_fc_confirmation_mode_check"
  CHECK (
    "fulfillmentCenterConfirmationMode" IS NULL
    OR "fulfillmentCenterConfirmationMode" IN ('FULFILLMENT_CENTER', 'INTERNAL_TEAM')
  );

ALTER TABLE "AppSettings"
  DROP CONSTRAINT IF EXISTS "AppSettings_fc_confirmation_mode_check";

ALTER TABLE "AppSettings"
  ADD CONSTRAINT "AppSettings_fc_confirmation_mode_check"
  CHECK (
    "fulfillmentCenterConfirmationMode" IS NULL
    OR "fulfillmentCenterConfirmationMode" IN ('FULFILLMENT_CENTER', 'INTERNAL_TEAM')
  );
