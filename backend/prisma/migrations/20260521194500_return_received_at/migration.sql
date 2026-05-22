-- AlterTable
ALTER TABLE "UniversalOrder" ADD COLUMN "returnReceivedAt" TIMESTAMP(3),
ADD COLUMN "returnReceivedById" TEXT;

CREATE INDEX "UniversalOrder_tenantId_returnReceivedAt_idx" ON "UniversalOrder"("tenantId", "returnReceivedAt");
