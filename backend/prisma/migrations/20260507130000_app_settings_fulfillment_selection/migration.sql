-- Add fulfillment selection settings (safe nullable/additive migration)
ALTER TABLE "AppSettings"
ADD COLUMN "fulfillmentActiveModes" JSONB NOT NULL DEFAULT '["LIVRAISON_EXTERNE"]',
ADD COLUMN "fulfillmentCenterPartner" TEXT;
