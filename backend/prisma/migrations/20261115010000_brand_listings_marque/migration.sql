-- Multi-marque v1: MF on Boutique + BrandListing + user brand switcher preference.
-- Additive. Backfill is idempotent (NOT EXISTS).

-- 1. Marque: MF on labels (fallback remains TenantCompany.taxId in app code)
ALTER TABLE "Boutique" ADD COLUMN "senderMf" TEXT;

-- 2. User preference: null = « Toutes les marques »
ALTER TABLE "UserPreference" ADD COLUMN "selectedBoutiqueId" TEXT;
ALTER TABLE "UserPreference"
  ADD CONSTRAINT "UserPreference_selectedBoutiqueId_fkey"
  FOREIGN KEY ("selectedBoutiqueId") REFERENCES "Boutique"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- 3. Brand listings (commercial presentation per marque × physical variant)
CREATE TABLE "BrandListing" (
  "id"         TEXT NOT NULL,
  "tenantId"   TEXT NOT NULL,
  "boutiqueId" TEXT NOT NULL,
  "variantId"  TEXT NOT NULL,
  "title"      TEXT NOT NULL,
  "price"      DECIMAL(12,3) NOT NULL DEFAULT 0,
  "imageUrl"   TEXT,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"  TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BrandListing_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BrandListing_boutiqueId_variantId_key"
  ON "BrandListing"("boutiqueId", "variantId");
CREATE INDEX "BrandListing_tenantId_idx"
  ON "BrandListing"("tenantId");
CREATE INDEX "BrandListing_tenantId_boutiqueId_idx"
  ON "BrandListing"("tenantId", "boutiqueId");
CREATE INDEX "BrandListing_variantId_idx"
  ON "BrandListing"("variantId");

ALTER TABLE "BrandListing"
  ADD CONSTRAINT "BrandListing_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BrandListing"
  ADD CONSTRAINT "BrandListing_boutiqueId_fkey"
  FOREIGN KEY ("boutiqueId") REFERENCES "Boutique"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BrandListing"
  ADD CONSTRAINT "BrandListing_variantId_fkey"
  FOREIGN KEY ("variantId") REFERENCES "Variant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 4a. Backfill: one listing on the default marque for every physical variant
INSERT INTO "BrandListing" (
  "id", "tenantId", "boutiqueId", "variantId", "title", "price", "imageUrl", "createdAt", "updatedAt"
)
SELECT
  md5(v."id" || ':' || b."id"),
  v."tenantId",
  b."id",
  v."id",
  CASE
    WHEN v."title" IS NULL OR v."title" = '' OR v."title" = 'Default'
      THEN p."title"
    WHEN p."title" IS NOT NULL AND p."title" <> '' AND p."title" <> v."title"
      THEN p."title" || ' — ' || v."title"
    ELSE COALESCE(NULLIF(v."title", ''), p."title", 'Produit')
  END,
  COALESCE(v."price", 0),
  COALESCE(v."imageUrl", p."imageUrl"),
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Variant" v
JOIN "Product" p ON p."id" = v."productId"
JOIN "Boutique" b ON b."tenantId" = v."tenantId" AND b."isDefault" = true
WHERE NOT EXISTS (
  SELECT 1 FROM "BrandListing" bl
  WHERE bl."boutiqueId" = b."id" AND bl."variantId" = v."id"
);

-- 4b. Backfill: listings on each mapped store's marque (multi-boutique tenants)
INSERT INTO "BrandListing" (
  "id", "tenantId", "boutiqueId", "variantId", "title", "price", "imageUrl", "createdAt", "updatedAt"
)
SELECT
  md5(pm."variantId" || ':' || sc."boutiqueId"),
  sc."tenantId",
  sc."boutiqueId",
  pm."variantId",
  CASE
    WHEN v."title" IS NULL OR v."title" = '' OR v."title" = 'Default'
      THEN p."title"
    WHEN p."title" IS NOT NULL AND p."title" <> '' AND p."title" <> v."title"
      THEN p."title" || ' — ' || v."title"
    ELSE COALESCE(NULLIF(v."title", ''), p."title", 'Produit')
  END,
  COALESCE(v."price", 0),
  COALESCE(v."imageUrl", p."imageUrl"),
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "ProductMapping" pm
JOIN "AppConnection" ac ON ac."id" = pm."connectionId"
JOIN "SalesChannel" sc ON sc."connectionId" = ac."id"
JOIN "Variant" v ON v."id" = pm."variantId"
JOIN "Product" p ON p."id" = v."productId"
WHERE pm."variantId" IS NOT NULL
  AND pm."active" = true
  AND NOT EXISTS (
    SELECT 1 FROM "BrandListing" bl
    WHERE bl."boutiqueId" = sc."boutiqueId" AND bl."variantId" = pm."variantId"
  );
