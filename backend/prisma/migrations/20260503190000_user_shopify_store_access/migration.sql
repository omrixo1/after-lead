-- CreateTable
CREATE TABLE "UserShopifyStore" (
    "userId" TEXT NOT NULL,
    "shopifyStoreId" TEXT NOT NULL,

    CONSTRAINT "UserShopifyStore_pkey" PRIMARY KEY ("userId","shopifyStoreId")
);

-- AddForeignKey
ALTER TABLE "UserShopifyStore" ADD CONSTRAINT "UserShopifyStore_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "UserShopifyStore" ADD CONSTRAINT "UserShopifyStore_shopifyStoreId_fkey" FOREIGN KEY ("shopifyStoreId") REFERENCES "ShopifyStore"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "UserShopifyStore_shopifyStoreId_idx" ON "UserShopifyStore"("shopifyStoreId");

-- Backfill: non–super admins keep access to all active stores (same as before per-shop scoping).
INSERT INTO "UserShopifyStore" ("userId", "shopifyStoreId")
SELECT u."id", s."id"
FROM "User" u
CROSS JOIN "ShopifyStore" s
WHERE u."isSuperAdmin" = false
  AND s."isActive" = true;
