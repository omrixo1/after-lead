-- Tri-state "Vendre sans stock" produit : null = Hériter du tenant.
ALTER TABLE "Product" ALTER COLUMN "sellWithoutStock" DROP NOT NULL;
ALTER TABLE "Product" ALTER COLUMN "sellWithoutStock" DROP DEFAULT;
UPDATE "Product" SET "sellWithoutStock" = NULL WHERE "sellWithoutStock" = false;
ALTER TABLE "Product" ALTER COLUMN "sellWithoutStock" SET DEFAULT NULL;

-- Cycle de réservation pour idempotence RESERVE/RELEASE avec orderId.
ALTER TABLE "InventoryMovement" ADD COLUMN IF NOT EXISTS "reserveCycle" INTEGER NOT NULL DEFAULT 0;

DROP INDEX IF EXISTS "InventoryMovement_order_type_variant_uidx";
CREATE UNIQUE INDEX "InventoryMovement_order_type_variant_cycle_uidx"
  ON "InventoryMovement"("orderId", "type", "variantId", "reserveCycle")
  WHERE "orderId" IS NOT NULL;

-- Emplacement Shopify disparu mais WH encore engagé.
ALTER TABLE "Warehouse" ADD COLUMN IF NOT EXISTS "shopifyLocationMissing" BOOLEAN NOT NULL DEFAULT false;

-- Legacy TRANSFER → OUT/IN selon le signe de qty.
UPDATE "InventoryMovement"
SET "type" = 'TRANSFER_OUT'
WHERE "type" = 'TRANSFER' AND "qty" < 0;

UPDATE "InventoryMovement"
SET "type" = 'TRANSFER_IN'
WHERE "type" = 'TRANSFER' AND "qty" >= 0;
