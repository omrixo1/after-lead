-- Settings complets Points & primes (enable, rôles, ajustements manager).
ALTER TABLE "UpsellPointsRuleSet" ADD COLUMN IF NOT EXISTS "enabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "UpsellPointsRuleSet" ADD COLUMN IF NOT EXISTS "earningRoles" JSONB NOT NULL DEFAULT '["AGENT"]';
ALTER TABLE "UpsellPointsRuleSet" ADD COLUMN IF NOT EXISTS "allowManagerAdjust" BOOLEAN NOT NULL DEFAULT true;
