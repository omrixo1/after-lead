-- Encaissements livreur (Livraison interne)

CREATE TABLE "CourierCashEntry" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "courierUserId" TEXT,
    "orderId" TEXT NOT NULL,
    "manifestId" TEXT,
    "amount" DECIMAL(12,3) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'TND',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourierCashEntry_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CourierCashEntry_tenantId_createdAt_idx" ON "CourierCashEntry"("tenantId", "createdAt");
CREATE INDEX "CourierCashEntry_courierUserId_createdAt_idx" ON "CourierCashEntry"("courierUserId", "createdAt");
CREATE INDEX "CourierCashEntry_orderId_idx" ON "CourierCashEntry"("orderId");

ALTER TABLE "CourierCashEntry" ADD CONSTRAINT "CourierCashEntry_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CourierCashEntry" ADD CONSTRAINT "CourierCashEntry_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
