-- Origine fiche vitrine (native vs liée) + backfill best-effort VD* → NATIVE
CREATE TYPE "StorefrontProductOrigin" AS ENUM ('NATIVE', 'LINKED');

ALTER TABLE "StorefrontProduct"
  ADD COLUMN "origin" "StorefrontProductOrigin" NOT NULL DEFAULT 'LINKED';

UPDATE "StorefrontProduct" sp
SET "origin" = 'NATIVE'
FROM "InventoryItem" ii
WHERE sp."inventoryItemId" = ii.id
  AND ii.sku IS NOT NULL
  AND ii.sku ~ '^VD[0-9]';
