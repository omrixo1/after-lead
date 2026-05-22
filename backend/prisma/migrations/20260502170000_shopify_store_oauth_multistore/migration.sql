-- CreateTable
CREATE TABLE IF NOT EXISTS "ShopifyStore" (
    "id" TEXT NOT NULL,
    "shopDomain" TEXT NOT NULL,
    "accessToken" TEXT NOT NULL,
    "storeName" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ShopifyStore_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ShopifyStore_shopDomain_key" ON "ShopifyStore"("shopDomain");

-- Best-effort data migration from legacy ShopifyConnection table.
INSERT INTO "ShopifyStore" ("id", "shopDomain", "accessToken", "storeName", "isActive", "createdAt")
SELECT
  sc."id",
  sc."shop",
  sc."accessToken",
  NULLIF(sc."label", ''),
  true,
  COALESCE(sc."createdAt", CURRENT_TIMESTAMP)
FROM "ShopifyConnection" sc
WHERE sc."shop" IS NOT NULL
  AND sc."accessToken" IS NOT NULL
ON CONFLICT ("shopDomain") DO UPDATE
SET
  "accessToken" = EXCLUDED."accessToken",
  "storeName" = COALESCE(EXCLUDED."storeName", "ShopifyStore"."storeName"),
  "isActive" = true;
