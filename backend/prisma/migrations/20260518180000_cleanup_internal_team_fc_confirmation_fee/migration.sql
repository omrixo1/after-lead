-- Reset fcConfirmationFeeTnd for INTERNAL_TEAM configs where a confirmation fee
-- was incorrectly saved while the UI still exposed the field for all FC modes.

DO $$
DECLARE
  affected_count integer;
BEGIN
  SELECT COUNT(*)::integer
  INTO affected_count
  FROM "FulfillmentConfig"
  WHERE "fulfillmentCenterConfirmationMode" = 'INTERNAL_TEAM'
    AND "fcConfirmationFeeTnd" IS NOT NULL
    AND "fcConfirmationFeeTnd" > 0;

  RAISE NOTICE 'cleanup_internal_team_fc_confirmation_fee: % row(s) will be reset to 0', affected_count;

  UPDATE "FulfillmentConfig"
  SET "fcConfirmationFeeTnd" = 0
  WHERE "fulfillmentCenterConfirmationMode" = 'INTERNAL_TEAM'
    AND "fcConfirmationFeeTnd" IS NOT NULL
    AND "fcConfirmationFeeTnd" > 0;
END $$;
