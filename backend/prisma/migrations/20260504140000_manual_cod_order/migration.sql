-- CreateTable
CREATE TABLE "ManualCodOrder" (
    "id" TEXT NOT NULL,
    "shopDomain" TEXT NOT NULL,
    "syntheticOrderId" INTEGER NOT NULL,
    "sourceLabel" VARCHAR(120),
    "customerFirstName" VARCHAR(120),
    "customerLastName" VARCHAR(120),
    "email" VARCHAR(255),
    "phone" VARCHAR(60),
    "address1" VARCHAR(500),
    "city" VARCHAR(120),
    "zip" VARCHAR(32),
    "totalPriceTnd" DECIMAL(12,3) NOT NULL,
    "currency" VARCHAR(8) NOT NULL DEFAULT 'TND',
    "lineItems" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ManualCodOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ManualCodOrder_shopDomain_syntheticOrderId_key" ON "ManualCodOrder"("shopDomain", "syntheticOrderId");

-- CreateIndex
CREATE INDEX "ManualCodOrder_shopDomain_createdAt_idx" ON "ManualCodOrder"("shopDomain", "createdAt");
