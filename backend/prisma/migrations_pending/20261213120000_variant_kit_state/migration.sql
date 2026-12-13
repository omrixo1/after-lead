-- Kit state currently stored as fake VariantBarcode values:
--   al:kit:shopify:<variantId>  → composition owned by Shopify sync
--   al:kit:pending:<variantId>  → Shopify requiresComponents, unresolved
--   al:kit:ignore:<variantId>   → merchant dismissed « À définir »
--
-- PENDING REVIEW — do not apply from local (prod Supabase). After OK:
--   1) backup + migrate deploy (or apply by hand + prisma migrate resolve --applied)
--   2) only then commit schema.prisma + code that reads these columns
--   3) backfill from barcodes, then delete al:kit:* rows

-- Enum
CREATE TYPE "VariantKitSource" AS ENUM ('NONE', 'MANUAL', 'SHOPIFY');

-- Columns on Variant
ALTER TABLE "Variant"
  ADD COLUMN IF NOT EXISTS "kitSource" "VariantKitSource" NOT NULL DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS "kitPendingShopify" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "kitIgnoredAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Variant_tenantId_kitSource_idx" ON "Variant"("tenantId", "kitSource");
CREATE INDEX IF NOT EXISTS "Variant_tenantId_kitPendingShopify_idx" ON "Variant"("tenantId", "kitPendingShopify")
  WHERE "kitPendingShopify" = true;
CREATE INDEX IF NOT EXISTS "Variant_tenantId_kitIgnoredAt_idx" ON "Variant"("tenantId", "kitIgnoredAt")
  WHERE "kitIgnoredAt" IS NOT NULL;

-- Backfill from marker barcodes (idempotent)
UPDATE "Variant" v
SET "kitSource" = 'SHOPIFY'
FROM "VariantBarcode" b
WHERE b."variantId" = v.id
  AND b.value LIKE 'al:kit:shopify:%'
  AND v."kitSource" = 'NONE';

UPDATE "Variant" v
SET "kitPendingShopify" = true
FROM "VariantBarcode" b
WHERE b."variantId" = v.id
  AND b.value LIKE 'al:kit:pending:%'
  AND v."kitPendingShopify" = false;

UPDATE "Variant" v
SET "kitIgnoredAt" = COALESCE(v."kitIgnoredAt", b."createdAt", NOW())
FROM "VariantBarcode" b
WHERE b."variantId" = v.id
  AND b.value LIKE 'al:kit:ignore:%'
  AND v."kitIgnoredAt" IS NULL;

-- Manual kits already have isBundle + components and no Shopify marker
UPDATE "Variant" v
SET "kitSource" = 'MANUAL'
WHERE v."isBundle" = true
  AND v."isQuantityOffer" = false
  AND v."kitSource" = 'NONE'
  AND EXISTS (SELECT 1 FROM "BundleComponent" c WHERE c."bundleVariantId" = v.id)
  AND NOT EXISTS (
    SELECT 1 FROM "VariantBarcode" b
    WHERE b."variantId" = v.id AND b.value LIKE 'al:kit:shopify:%'
  );

-- Remove marker barcodes after backfill (real EAN/SKU aliases stay)
DELETE FROM "VariantBarcode" WHERE value LIKE 'al:kit:%';
