-- Track last Shopify webhook callback URL registered for this connection.
ALTER TABLE "AppConnection" ADD COLUMN IF NOT EXISTS "lastRegisteredCallbackUrl" TEXT;
