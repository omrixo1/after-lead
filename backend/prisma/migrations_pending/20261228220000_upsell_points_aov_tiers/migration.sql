-- Agent rewards: AOV_TIERS method. AMOUNT stays in the enum for old rule-set versions and ledgers.
-- Additive only. Do not apply until explicitly approved.
-- No application code reads aovTiers until this SQL is on the database.

ALTER TYPE "UpsellPointsMethod" ADD VALUE IF NOT EXISTS 'AOV_TIERS';

ALTER TABLE "UpsellPointsRuleSet"
  ADD COLUMN IF NOT EXISTS "aovTiers" JSONB NOT NULL DEFAULT '[]'::jsonb;
