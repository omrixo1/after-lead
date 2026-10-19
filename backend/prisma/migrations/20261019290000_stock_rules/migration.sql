ALTER TABLE "Order" ADD COLUMN "stockRuleVersion" INTEGER;
ALTER TABLE "TenantInventorySettings" ADD COLUMN "stockRules" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "TenantInventorySettings" ADD COLUMN "stockRuleVersion" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "TenantInventorySettings" ADD COLUMN "stockRuleHistory" JSONB NOT NULL DEFAULT '[]';
