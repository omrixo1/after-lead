-- Packs commerciaux : Variant.compareAtPrice + lien WmsPackTemplate,
-- BrandListing.compareAtPrice, offres upsell enrichies, UpsellOfferEvent.

ALTER TABLE "Variant"
  ADD COLUMN IF NOT EXISTS "compareAtPrice" DECIMAL(12,3),
  ADD COLUMN IF NOT EXISTS "packTemplateId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "Variant_packTemplateId_key"
  ON "Variant"("packTemplateId");

DO $$ BEGIN
  ALTER TABLE "Variant"
    ADD CONSTRAINT "Variant_packTemplateId_fkey"
    FOREIGN KEY ("packTemplateId") REFERENCES "WmsPackTemplate"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS "Variant_tenantId_isBundle_idx"
  ON "Variant"("tenantId", "isBundle");

ALTER TABLE "BrandListing"
  ADD COLUMN IF NOT EXISTS "compareAtPrice" DECIMAL(12,3);

DO $$ BEGIN
  CREATE TYPE "UpsellOfferKind" AS ENUM (
    'COMPLEMENT', 'BUNDLE_UPGRADE', 'BIGGER_PACK', 'FBT'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "UpsellOfferOutcome" AS ENUM (
    'PROPOSED', 'ACCEPTED', 'REFUSED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "ProductUpsellOffer"
  ADD COLUMN IF NOT EXISTS "kind" "UpsellOfferKind" NOT NULL DEFAULT 'COMPLEMENT',
  ADD COLUMN IF NOT EXISTS "boutiqueId" TEXT,
  ADD COLUMN IF NOT EXISTS "discountTnd" DECIMAL(12,3),
  ADD COLUMN IF NOT EXISTS "discountPct" DECIMAL(5,2),
  ADD COLUMN IF NOT EXISTS "replaceLine" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "priority" INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS "sourceVariantId" TEXT;

DO $$ BEGIN
  ALTER TABLE "ProductUpsellOffer"
    ADD CONSTRAINT "ProductUpsellOffer_boutiqueId_fkey"
    FOREIGN KEY ("boutiqueId") REFERENCES "Boutique"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS "ProductUpsellOffer_tenantId_kind_active_priority_idx"
  ON "ProductUpsellOffer"("tenantId", "kind", "active", "priority");
CREATE INDEX IF NOT EXISTS "ProductUpsellOffer_boutiqueId_idx"
  ON "ProductUpsellOffer"("boutiqueId");
CREATE INDEX IF NOT EXISTS "ProductUpsellOffer_sourceVariantId_idx"
  ON "ProductUpsellOffer"("sourceVariantId");

CREATE TABLE IF NOT EXISTS "UpsellOfferEvent" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "offerId" TEXT,
  "kind" "UpsellOfferKind" NOT NULL,
  "agentUserId" TEXT NOT NULL,
  "outcome" "UpsellOfferOutcome" NOT NULL,
  "sourceVariantId" TEXT,
  "resultVariantId" TEXT,
  "priceBefore" DECIMAL(12,3),
  "priceAfter" DECIMAL(12,3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UpsellOfferEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "UpsellOfferEvent_tenantId_agentUserId_createdAt_idx"
  ON "UpsellOfferEvent"("tenantId", "agentUserId", "createdAt");
CREATE INDEX IF NOT EXISTS "UpsellOfferEvent_tenantId_offerId_outcome_idx"
  ON "UpsellOfferEvent"("tenantId", "offerId", "outcome");
CREATE INDEX IF NOT EXISTS "UpsellOfferEvent_tenantId_orderId_idx"
  ON "UpsellOfferEvent"("tenantId", "orderId");

DO $$ BEGIN
  ALTER TABLE "UpsellOfferEvent"
    ADD CONSTRAINT "UpsellOfferEvent_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "UpsellOfferEvent"
    ADD CONSTRAINT "UpsellOfferEvent_offerId_fkey"
    FOREIGN KEY ("offerId") REFERENCES "ProductUpsellOffer"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Backfill: link existing bundles to a pack template by signature (create if missing).
DO $$
DECLARE
  r RECORD;
  sig TEXT;
  tpl_id TEXT;
  next_code INT;
  line_rec RECORD;
BEGIN
  FOR r IN
    SELECT v.id AS variant_id, v."tenantId", v.title, p.title AS product_title
    FROM "Variant" v
    JOIN "Product" p ON p.id = v."productId"
    WHERE v."isBundle" = true AND v."packTemplateId" IS NULL
  LOOP
    SELECT string_agg(c."componentVariantId" || ':' || c.qty::text, '|' ORDER BY c."componentVariantId")
      INTO sig
    FROM "BundleComponent" c
    WHERE c."bundleVariantId" = r.variant_id;
    IF sig IS NULL OR sig = '' THEN CONTINUE; END IF;

    SELECT id INTO tpl_id
    FROM "WmsPackTemplate"
    WHERE "tenantId" = r."tenantId" AND signature = sig
    LIMIT 1;

    IF tpl_id IS NULL THEN
      SELECT COALESCE(MAX(NULLIF(regexp_replace(code, '\D', '', 'g'), '')::INT), 0) + 1
        INTO next_code
      FROM "WmsPackTemplate"
      WHERE "tenantId" = r."tenantId";
      tpl_id := md5(r."tenantId" || sig || 'pack-backfill');
      INSERT INTO "WmsPackTemplate" ("id", "tenantId", "code", "name", "signature", "active", "createdAt", "updatedAt")
      VALUES (
        tpl_id,
        r."tenantId",
        'PK-' || lpad(next_code::text, 6, '0'),
        LEFT(COALESCE(NULLIF(trim(r.title), ''), r.product_title, 'Pack'), 120),
        sig,
        true,
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
      )
      ON CONFLICT DO NOTHING;
      SELECT id INTO tpl_id FROM "WmsPackTemplate"
        WHERE "tenantId" = r."tenantId" AND signature = sig LIMIT 1;
      IF tpl_id IS NOT NULL THEN
        FOR line_rec IN
          SELECT "componentVariantId", qty FROM "BundleComponent" WHERE "bundleVariantId" = r.variant_id
        LOOP
          INSERT INTO "WmsPackTemplateLine" ("id", "templateId", "variantId", "qty")
          VALUES (md5(tpl_id || line_rec."componentVariantId"), tpl_id, line_rec."componentVariantId", line_rec.qty)
          ON CONFLICT DO NOTHING;
        END LOOP;
      END IF;
    END IF;

    IF tpl_id IS NOT NULL THEN
      UPDATE "Variant" SET "packTemplateId" = tpl_id WHERE id = r.variant_id;
    END IF;
  END LOOP;
END $$;
