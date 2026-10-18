-- Hors stock : booléen produit uniquement (plus d’Hériter / réglage tenant).
-- null (Hériter) → valeur tenant si ON, sinon false (préserve l’effectif avant bascule).
UPDATE "Product" p
SET "sellWithoutStock" = COALESCE(
  p."sellWithoutStock",
  (SELECT s."sellWithoutStock" FROM "TenantInventorySettings" s WHERE s."tenantId" = p."tenantId"),
  false
)
WHERE p."sellWithoutStock" IS NULL;

ALTER TABLE "Product" ALTER COLUMN "sellWithoutStock" SET DEFAULT false;
ALTER TABLE "Product" ALTER COLUMN "sellWithoutStock" SET NOT NULL;

ALTER TABLE "TenantInventorySettings" DROP COLUMN IF EXISTS "sellWithoutStock";
