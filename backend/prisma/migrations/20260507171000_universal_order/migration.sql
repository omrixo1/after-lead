-- Universal order foundation (phase 2, additive only).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'OrderStatus') THEN
    CREATE TYPE "OrderStatus" AS ENUM (
      'PENDING',
      'OPEN',
      'CONFIRMED',
      'SHIPPED',
      'CANCELLED',
      'RETURNED'
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "UniversalOrder" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "channelIntegrationId" TEXT NOT NULL,
  "sourceOrderId" TEXT NOT NULL,
  "sourceOrderNumber" TEXT,
  "status" "OrderStatus" NOT NULL,
  "fulfillmentStatus" TEXT,
  "financialStatus" TEXT,
  "customerName" TEXT,
  "customerPhone" TEXT,
  "customerEmail" TEXT,
  "shippingAddress" JSONB,
  "totalPrice" DOUBLE PRECISION NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'TND',
  "lineItems" JSONB NOT NULL,
  "customerId" TEXT,
  "fulfillmentConfigId" TEXT,
  "warehouseId" TEXT,
  "stockWarning" BOOLEAN NOT NULL DEFAULT false,
  "blacklistedCustomer" BOOLEAN NOT NULL DEFAULT false,
  "rawPayload" JSONB NOT NULL,
  "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "UniversalOrder_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "UniversalOrder_channelIntegrationId_sourceOrderId_key"
ON "UniversalOrder"("channelIntegrationId", "sourceOrderId");
CREATE INDEX IF NOT EXISTS "UniversalOrder_tenantId_idx" ON "UniversalOrder"("tenantId");
CREATE INDEX IF NOT EXISTS "UniversalOrder_tenantId_status_idx" ON "UniversalOrder"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "UniversalOrder_fulfillmentConfigId_idx" ON "UniversalOrder"("fulfillmentConfigId");
CREATE INDEX IF NOT EXISTS "UniversalOrder_warehouseId_idx" ON "UniversalOrder"("warehouseId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'UniversalOrder_tenantId_fkey') THEN
    ALTER TABLE "UniversalOrder"
      ADD CONSTRAINT "UniversalOrder_tenantId_fkey"
      FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'UniversalOrder_channelIntegrationId_fkey') THEN
    ALTER TABLE "UniversalOrder"
      ADD CONSTRAINT "UniversalOrder_channelIntegrationId_fkey"
      FOREIGN KEY ("channelIntegrationId") REFERENCES "ChannelIntegration"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'UniversalOrder_fulfillmentConfigId_fkey') THEN
    ALTER TABLE "UniversalOrder"
      ADD CONSTRAINT "UniversalOrder_fulfillmentConfigId_fkey"
      FOREIGN KEY ("fulfillmentConfigId") REFERENCES "FulfillmentConfig"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'UniversalOrder_warehouseId_fkey') THEN
    ALTER TABLE "UniversalOrder"
      ADD CONSTRAINT "UniversalOrder_warehouseId_fkey"
      FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
