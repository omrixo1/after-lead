-- Montée en gamme (persistée pour analytique Agents)
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "upgradeAmount" DECIMAL(12,3) NOT NULL DEFAULT 0;

-- Merge "Mauvais numéro" → "Faux numéro"
UPDATE "ConfirmationAttempt"
SET outcome = 'fake_number',
    reason = CASE WHEN reason IS NULL OR reason = '' OR reason = 'wrong_number' THEN 'fake_number' ELSE reason END
WHERE outcome = 'wrong_number';

UPDATE "OrderStatusHistory"
SET reason = 'fake_number'
WHERE reason = 'wrong_number';

-- Upsell points enums
DO $$ BEGIN
  CREATE TYPE "UpsellPointKind" AS ENUM (
    'QUANTITY_UPSELL', 'CROSS_SELL', 'UPGRADE', 'DOWN_SELL', 'PRODUCT_BONUS', 'MANUAL_ADJUST'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "UpsellPointStatus" AS ENUM ('PENDING', 'VALIDATED', 'CANCELLED', 'PAID');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "UpsellValidateOn" AS ENUM ('DELIVERED', 'COD_COLLECTED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "UpsellPointsRuleSet" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "validFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "pointsPerTndAdded" DOUBLE PRECISION NOT NULL DEFAULT 0.1,
  "fixedPointsQuantityUpsell" INTEGER NOT NULL DEFAULT 0,
  "fixedPointsCrossSell" INTEGER NOT NULL DEFAULT 0,
  "fixedPointsUpgrade" INTEGER NOT NULL DEFAULT 0,
  "productBonuses" JSONB NOT NULL DEFAULT '[]',
  "dailyCap" INTEGER,
  "monthlyCap" INTEGER,
  "tndPerPoint" DECIMAL(12,4) NOT NULL DEFAULT 0.1000,
  "validateOn" "UpsellValidateOn" NOT NULL DEFAULT 'DELIVERED',
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UpsellPointsRuleSet_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "UpsellPointsRuleSet_tenantId_validFrom_idx"
  ON "UpsellPointsRuleSet"("tenantId", "validFrom" DESC);

ALTER TABLE "UpsellPointsRuleSet" DROP CONSTRAINT IF EXISTS "UpsellPointsRuleSet_tenantId_fkey";
ALTER TABLE "UpsellPointsRuleSet" ADD CONSTRAINT "UpsellPointsRuleSet_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "UpsellPointLedger" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "agentUserId" TEXT NOT NULL,
  "ruleSetId" TEXT NOT NULL,
  "kind" "UpsellPointKind" NOT NULL,
  "addedValueTnd" DECIMAL(12,3) NOT NULL DEFAULT 0,
  "points" DECIMAL(12,3) NOT NULL DEFAULT 0,
  "status" "UpsellPointStatus" NOT NULL DEFAULT 'PENDING',
  "statusReason" TEXT,
  "meta" JSONB,
  "validatedAt" TIMESTAMP(3),
  "cancelledAt" TIMESTAMP(3),
  "paidAt" TIMESTAMP(3),
  "payrollRunId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "UpsellPointLedger_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "UpsellPointLedger_tenantId_agentUserId_status_idx"
  ON "UpsellPointLedger"("tenantId", "agentUserId", "status");
CREATE INDEX IF NOT EXISTS "UpsellPointLedger_orderId_idx" ON "UpsellPointLedger"("orderId");
CREATE INDEX IF NOT EXISTS "UpsellPointLedger_tenantId_status_createdAt_idx"
  ON "UpsellPointLedger"("tenantId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "UpsellPointLedger_payrollRunId_idx" ON "UpsellPointLedger"("payrollRunId");

ALTER TABLE "UpsellPointLedger" DROP CONSTRAINT IF EXISTS "UpsellPointLedger_tenantId_fkey";
ALTER TABLE "UpsellPointLedger" ADD CONSTRAINT "UpsellPointLedger_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UpsellPointLedger" DROP CONSTRAINT IF EXISTS "UpsellPointLedger_orderId_fkey";
ALTER TABLE "UpsellPointLedger" ADD CONSTRAINT "UpsellPointLedger_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UpsellPointLedger" DROP CONSTRAINT IF EXISTS "UpsellPointLedger_ruleSetId_fkey";
ALTER TABLE "UpsellPointLedger" ADD CONSTRAINT "UpsellPointLedger_ruleSetId_fkey"
  FOREIGN KEY ("ruleSetId") REFERENCES "UpsellPointsRuleSet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "ProductUpsellOffer" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "sourceProductId" TEXT NOT NULL,
  "offerVariantId" TEXT NOT NULL,
  "label" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ProductUpsellOffer_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ProductUpsellOffer_tenantId_sourceProductId_idx"
  ON "ProductUpsellOffer"("tenantId", "sourceProductId");
CREATE UNIQUE INDEX IF NOT EXISTS "ProductUpsellOffer_tenantId_sourceProductId_offerVariantId_key"
  ON "ProductUpsellOffer"("tenantId", "sourceProductId", "offerVariantId");

ALTER TABLE "ProductUpsellOffer" DROP CONSTRAINT IF EXISTS "ProductUpsellOffer_tenantId_fkey";
ALTER TABLE "ProductUpsellOffer" ADD CONSTRAINT "ProductUpsellOffer_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
