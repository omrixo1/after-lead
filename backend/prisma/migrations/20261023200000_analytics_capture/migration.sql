-- Analytique : UTM, snapshot lignes d’origine, deltas upsell, frais carrier par défaut.

ALTER TABLE "Order"
  ADD COLUMN IF NOT EXISTS "utmSource" TEXT,
  ADD COLUMN IF NOT EXISTS "utmMedium" TEXT,
  ADD COLUMN IF NOT EXISTS "utmCampaign" TEXT,
  ADD COLUMN IF NOT EXISTS "originalLines" JSONB,
  ADD COLUMN IF NOT EXISTS "upsellAmount" DECIMAL(12,3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "crossSellAmount" DECIMAL(12,3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "downSellAmount" DECIMAL(12,3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "sellChangeAgentId" TEXT;

CREATE INDEX IF NOT EXISTS "Order_tenantId_utmSource_idx" ON "Order" ("tenantId", "utmSource");
CREATE INDEX IF NOT EXISTS "Order_tenantId_sellChangeAgentId_idx" ON "Order" ("tenantId", "sellChangeAgentId");

ALTER TABLE "CarrierAccount"
  ADD COLUMN IF NOT EXISTS "defaultDeliveryFee" DECIMAL(12,3);
