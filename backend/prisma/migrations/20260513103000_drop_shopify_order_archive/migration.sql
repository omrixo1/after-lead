-- ShopifyOrderArchive removed: inventory movements no longer reference it.
ALTER TABLE "InventoryMovement" DROP CONSTRAINT IF EXISTS "InventoryMovement_shopifyOrderArchiveId_fkey";
DROP INDEX IF EXISTS "InventoryMovement_shopifyOrderArchiveId_idx";
ALTER TABLE "InventoryMovement" DROP COLUMN IF EXISTS "shopifyOrderArchiveId";

DROP TABLE IF EXISTS "ShopifyOrderArchive";
