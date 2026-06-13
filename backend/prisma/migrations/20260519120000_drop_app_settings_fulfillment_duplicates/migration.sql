-- Fulfillment settings live on FulfillmentConfig only (AppSettings duplicate columns removed).

ALTER TABLE "AppSettings"
  DROP CONSTRAINT IF EXISTS "AppSettings_fc_confirmation_mode_check";

ALTER TABLE "AppSettings"
  DROP COLUMN IF EXISTS "fulfillmentActiveModes",
  DROP COLUMN IF EXISTS "fulfillmentCenterPartner",
  DROP COLUMN IF EXISTS "fulfillmentCenterConfirmationMode";
