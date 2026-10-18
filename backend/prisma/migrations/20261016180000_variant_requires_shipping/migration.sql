-- Non-physical / digital / gift cards (Shopify requiresShipping = false)
ALTER TABLE "Variant" ADD COLUMN IF NOT EXISTS "requiresShipping" BOOLEAN NOT NULL DEFAULT true;
