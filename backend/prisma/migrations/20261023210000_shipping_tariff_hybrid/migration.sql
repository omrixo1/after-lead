-- Hybrid shipping costs: tariff grid + Order cost breakdown / sources.

CREATE TYPE "ShippingCostSource" AS ENUM ('ESTIMATE', 'API', 'MANUAL');

ALTER TABLE "TenantShippingSettings"
  ADD COLUMN IF NOT EXISTS "costDiscrepancyThresholdTnd" DECIMAL(12,3) NOT NULL DEFAULT 1;

ALTER TABLE "Order"
  ADD COLUMN IF NOT EXISTS "returnFee" DECIMAL(12,3),
  ADD COLUMN IF NOT EXISTS "relanceFees" DECIMAL(12,3),
  ADD COLUMN IF NOT EXISTS "otherFees" DECIMAL(12,3),
  ADD COLUMN IF NOT EXISTS "shippingTotalCost" DECIMAL(12,3),
  ADD COLUMN IF NOT EXISTS "deliveryFeeSource" "ShippingCostSource",
  ADD COLUMN IF NOT EXISTS "returnFeeSource" "ShippingCostSource",
  ADD COLUMN IF NOT EXISTS "relanceFeesSource" "ShippingCostSource",
  ADD COLUMN IF NOT EXISTS "otherFeesSource" "ShippingCostSource",
  ADD COLUMN IF NOT EXISTS "tariffVersionId" TEXT,
  ADD COLUMN IF NOT EXISTS "apiFetchedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "costDiscrepancy" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "costDiscrepancyAmount" DECIMAL(12,3);

CREATE TABLE IF NOT EXISTS "ShippingTariff" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "carrierAccountId" TEXT,
  "fulfillmentAccountId" TEXT,
  "scopeKey" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ShippingTariff_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ShippingTariffVersion" (
  "id" TEXT NOT NULL,
  "tariffId" TEXT NOT NULL,
  "validFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "baseDeliveryFee" DECIMAL(12,3) NOT NULL DEFAULT 7,
  "returnFeeSameAsDelivery" BOOLEAN NOT NULL DEFAULT true,
  "returnFee" DECIMAL(12,3),
  "relanceFreeCount" INTEGER NOT NULL DEFAULT 2,
  "relanceFee" DECIMAL(12,3) NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ShippingTariffVersion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ShippingTariffZone" (
  "id" TEXT NOT NULL,
  "versionId" TEXT NOT NULL,
  "governorate" TEXT NOT NULL,
  "delegation" TEXT,
  "deliveryFee" DECIMAL(12,3) NOT NULL,
  CONSTRAINT "ShippingTariffZone_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ShippingTariff_tenantId_idx" ON "ShippingTariff"("tenantId");
CREATE INDEX IF NOT EXISTS "ShippingTariff_tenantId_carrierAccountId_idx" ON "ShippingTariff"("tenantId", "carrierAccountId");
CREATE INDEX IF NOT EXISTS "ShippingTariff_tenantId_fulfillmentAccountId_idx" ON "ShippingTariff"("tenantId", "fulfillmentAccountId");
CREATE INDEX IF NOT EXISTS "ShippingTariff_tenantId_scopeKey_idx" ON "ShippingTariff"("tenantId", "scopeKey");
CREATE INDEX IF NOT EXISTS "ShippingTariffVersion_tariffId_validFrom_idx" ON "ShippingTariffVersion"("tariffId", "validFrom");
CREATE INDEX IF NOT EXISTS "ShippingTariffZone_versionId_idx" ON "ShippingTariffZone"("versionId");
CREATE INDEX IF NOT EXISTS "ShippingTariffZone_versionId_governorate_idx" ON "ShippingTariffZone"("versionId", "governorate");
CREATE INDEX IF NOT EXISTS "Order_tenantId_costDiscrepancy_idx" ON "Order"("tenantId", "costDiscrepancy");
CREATE INDEX IF NOT EXISTS "Order_tariffVersionId_idx" ON "Order"("tariffVersionId");

DO $$ BEGIN
  ALTER TABLE "ShippingTariff" ADD CONSTRAINT "ShippingTariff_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ShippingTariff" ADD CONSTRAINT "ShippingTariff_carrierAccountId_fkey"
    FOREIGN KEY ("carrierAccountId") REFERENCES "CarrierAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ShippingTariff" ADD CONSTRAINT "ShippingTariff_fulfillmentAccountId_fkey"
    FOREIGN KEY ("fulfillmentAccountId") REFERENCES "FulfillmentAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ShippingTariffVersion" ADD CONSTRAINT "ShippingTariffVersion_tariffId_fkey"
    FOREIGN KEY ("tariffId") REFERENCES "ShippingTariff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ShippingTariffZone" ADD CONSTRAINT "ShippingTariffZone_versionId_fkey"
    FOREIGN KEY ("versionId") REFERENCES "ShippingTariffVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "Order" ADD CONSTRAINT "Order_tariffVersionId_fkey"
    FOREIGN KEY ("tariffVersionId") REFERENCES "ShippingTariffVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Prefill existing carrier accounts with default 7.000 when null.
UPDATE "CarrierAccount" SET "defaultDeliveryFee" = 7 WHERE "defaultDeliveryFee" IS NULL;
