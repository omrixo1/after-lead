-- Additive: quantity offers (EasySell-style 1 / 2 / 3 units at a fixed price). Two new tables, no change to existing ones.

-- CreateTable
CREATE TABLE "VariantOffer" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "units" INTEGER NOT NULL,
    "price" DECIMAL(12,3),
    "discountPct" DECIMAL(7,4),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VariantOffer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantOfferDefault" (
    "tenantId" TEXT NOT NULL,
    "units" INTEGER NOT NULL,
    "discountPct" DECIMAL(7,4) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantOfferDefault_pkey" PRIMARY KEY ("tenantId","units")
);

-- CreateIndex
CREATE INDEX "VariantOffer_tenantId_idx" ON "VariantOffer"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "VariantOffer_variantId_units_key" ON "VariantOffer"("variantId", "units");

-- AddForeignKey
ALTER TABLE "VariantOffer" ADD CONSTRAINT "VariantOffer_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VariantOffer" ADD CONSTRAINT "VariantOffer_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "Variant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantOfferDefault" ADD CONSTRAINT "TenantOfferDefault_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
