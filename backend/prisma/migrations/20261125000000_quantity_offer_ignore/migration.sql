-- CreateTable
CREATE TABLE "QuantityOfferIgnore" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuantityOfferIgnore_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "QuantityOfferIgnore_variantId_key" ON "QuantityOfferIgnore"("variantId");

-- CreateIndex
CREATE INDEX "QuantityOfferIgnore_tenantId_idx" ON "QuantityOfferIgnore"("tenantId");

-- AddForeignKey
ALTER TABLE "QuantityOfferIgnore" ADD CONSTRAINT "QuantityOfferIgnore_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuantityOfferIgnore" ADD CONSTRAINT "QuantityOfferIgnore_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "Variant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
