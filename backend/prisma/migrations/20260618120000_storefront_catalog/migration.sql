-- CreateEnum
CREATE TYPE "StorefrontProductStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateTable
CREATE TABLE "StorefrontProduct" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "inventoryItemId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "description" TEXT,
    "salePrice" DECIMAL(12,3) NOT NULL,
    "compareAtPrice" DECIMAL(12,3),
    "currency" VARCHAR(8) NOT NULL DEFAULT 'TND',
    "images" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "StorefrontProductStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StorefrontProduct_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StorefrontCollection" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StorefrontCollection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StorefrontCollectionProduct" (
    "collectionId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,

    CONSTRAINT "StorefrontCollectionProduct_pkey" PRIMARY KEY ("collectionId","productId")
);

-- CreateIndex
CREATE INDEX "StorefrontProduct_tenantId_idx" ON "StorefrontProduct"("tenantId");

-- CreateIndex
CREATE INDEX "StorefrontProduct_tenantId_status_idx" ON "StorefrontProduct"("tenantId", "status");

-- CreateIndex
CREATE INDEX "StorefrontProduct_inventoryItemId_idx" ON "StorefrontProduct"("inventoryItemId");

-- CreateIndex
CREATE UNIQUE INDEX "StorefrontProduct_tenantId_handle_key" ON "StorefrontProduct"("tenantId", "handle");

-- CreateIndex
CREATE INDEX "StorefrontCollection_tenantId_idx" ON "StorefrontCollection"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "StorefrontCollection_tenantId_handle_key" ON "StorefrontCollection"("tenantId", "handle");

-- CreateIndex
CREATE INDEX "StorefrontCollectionProduct_productId_idx" ON "StorefrontCollectionProduct"("productId");

-- AddForeignKey
ALTER TABLE "StorefrontProduct" ADD CONSTRAINT "StorefrontProduct_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StorefrontProduct" ADD CONSTRAINT "StorefrontProduct_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StorefrontCollection" ADD CONSTRAINT "StorefrontCollection_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StorefrontCollectionProduct" ADD CONSTRAINT "StorefrontCollectionProduct_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "StorefrontCollection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StorefrontCollectionProduct" ADD CONSTRAINT "StorefrontCollectionProduct_productId_fkey" FOREIGN KEY ("productId") REFERENCES "StorefrontProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;
