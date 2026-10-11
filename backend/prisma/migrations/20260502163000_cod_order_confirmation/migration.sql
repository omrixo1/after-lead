-- CreateTable
CREATE TABLE "CodOrderConfirmation" (
    "id" TEXT NOT NULL,
    "shopDomain" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "customerName" TEXT,
    "customerPhone" TEXT,
    "notes" TEXT,
    "calledAt" TIMESTAMP(3),
    "confirmedAt" TIMESTAMP(3),
    "updatedById" TEXT,
    "updatedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CodOrderConfirmation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CodOrderConfirmation_shopDomain_orderId_key" ON "CodOrderConfirmation"("shopDomain", "orderId");

-- CreateIndex
CREATE INDEX "CodOrderConfirmation_shopDomain_status_idx" ON "CodOrderConfirmation"("shopDomain", "status");
