-- Variantes commerce → article physique (multi-canal).
CREATE TABLE "ChannelProductMapping" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "inventoryItemId" TEXT NOT NULL,
    "channelType" "ChannelType" NOT NULL,
    "sourceVariantId" TEXT NOT NULL,
    "sourceProductId" TEXT,
    "channelSku" TEXT,
    "channelName" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChannelProductMapping_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ChannelProductMapping_tenantId_channelType_sourceVariantId_key" ON "ChannelProductMapping"("tenantId", "channelType", "sourceVariantId");

CREATE INDEX "ChannelProductMapping_tenantId_idx" ON "ChannelProductMapping"("tenantId");

CREATE INDEX "ChannelProductMapping_inventoryItemId_idx" ON "ChannelProductMapping"("inventoryItemId");

ALTER TABLE "ChannelProductMapping" ADD CONSTRAINT "ChannelProductMapping_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ChannelProductMapping" ADD CONSTRAINT "ChannelProductMapping_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Inventaire : plus d’unicité sur (tenantId, sku), sku optionnel, `name` renommé `designation`.
DROP INDEX IF EXISTS "InventoryItem_tenantId_sku_key";

ALTER TABLE "InventoryItem" ALTER COLUMN "sku" DROP NOT NULL;

ALTER TABLE "InventoryItem" RENAME COLUMN "name" TO "designation";
