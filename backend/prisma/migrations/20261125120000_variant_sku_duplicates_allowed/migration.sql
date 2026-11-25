-- Duplicate SKUs are now tolerated in storage so the Shopify sync can keep every channel variant as its own
-- ERP variant (mapped by variant id) instead of silently merging them. Uniqueness of stockable SKUs is enforced
-- by the application (case-insensitive, "SKU déjà utilisé par <produit>"); offers/packs may share the base SKU.
-- No data is modified.
DROP INDEX IF EXISTS "Variant_tenantId_sku_key";

-- Case-insensitive lookup for the SKU uniqueness check and the "Conflits SKU" scan.
CREATE INDEX IF NOT EXISTS "Variant_tenantId_lower_sku_idx"
  ON "Variant" ("tenantId", lower("sku"))
  WHERE "sku" IS NOT NULL AND "sku" <> '';
