-- Additive only. Quantity offers ("1 pièce / 2 pièces / 3 pièces" = one physical item).
-- Two boolean columns with constant defaults: no table rewrite, no backfill, safe on live data.
-- Do NOT apply from local against Supabase: the GitHub deploy applies it (backup + migrate deploy).

ALTER TABLE "Variant"
  ADD COLUMN "isQuantityOffer" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "offerDedicatedPack" BOOLEAN NOT NULL DEFAULT false;
