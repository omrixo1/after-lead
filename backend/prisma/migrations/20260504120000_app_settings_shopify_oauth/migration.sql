-- OAuth app credentials (optional; env SHOPIFY_* used when null)
ALTER TABLE "AppSettings" ADD COLUMN "shopifyClientId" TEXT;
ALTER TABLE "AppSettings" ADD COLUMN "shopifyClientSecret" TEXT;
