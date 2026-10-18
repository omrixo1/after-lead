-- Remarque livreur / note interne par commande ; retire defaultRemark settings

ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "deliveryNote" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "internalNote" TEXT;

-- Anciennes notes bordereau (shippingNotes) → Remarque livreur
UPDATE "Order"
SET "deliveryNote" = "shippingNotes"
WHERE "shippingNotes" IS NOT NULL
  AND TRIM("shippingNotes") <> ''
  AND ("deliveryNote" IS NULL OR TRIM("deliveryNote") = '');

ALTER TABLE "TenantShippingSettings" DROP COLUMN IF EXISTS "defaultRemark";
