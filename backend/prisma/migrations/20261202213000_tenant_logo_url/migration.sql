-- Cached Shopify/theme/favicon logo on the tenant (manual Entreprise logo still wins at read).
ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "logoUrl" TEXT;
ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "logoFetchedAt" TIMESTAMP(3);
