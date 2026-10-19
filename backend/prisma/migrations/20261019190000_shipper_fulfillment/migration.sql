-- Statut « Envoyée au fulfillment » (Shipper et équivalents).
ALTER TYPE "OrderStatus" ADD VALUE 'AT_FULFILLMENT';

CREATE TYPE "WarehouseKind" AS ENUM ('INTERNAL', 'EXTERNAL_FULFILLMENT');
CREATE TYPE "FulfillmentAccountStatus" AS ENUM ('CONNECTED', 'DISCONNECTED', 'ERROR');

ALTER TABLE "Warehouse"
  ADD COLUMN "kind" "WarehouseKind" NOT NULL DEFAULT 'INTERNAL',
  ADD COLUMN "stockLocked" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Order"
  ADD COLUMN "fulfillmentAccountId" TEXT,
  ADD COLUMN "fulfillmentExternalId" TEXT,
  ADD COLUMN "fulfillmentDivision1" TEXT,
  ADD COLUMN "fulfillmentDivision2" TEXT,
  ADD COLUMN "fulfillmentError" TEXT,
  ADD COLUMN "fulfillmentPartial" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "FulfillmentAccount" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "status" "FulfillmentAccountStatus" NOT NULL DEFAULT 'CONNECTED',
  "credentialsEnc" TEXT NOT NULL,
  "webhookSecretEnc" TEXT,
  "webhookRemoteIds" JSONB,
  "warehouseId" TEXT,
  "orgName" TEXT,
  "autoSend" BOOLEAN NOT NULL DEFAULT false,
  "preferWhenStock" BOOLEAN NOT NULL DEFAULT false,
  "divisionsJson" JSONB,
  "divisionsCachedAt" TIMESTAMP(3),
  "lastProductSyncAt" TIMESTAMP(3),
  "lastStockSyncAt" TIMESTAMP(3),
  "lastReconcileAt" TIMESTAMP(3),
  "lastWebhookCheckAt" TIMESTAMP(3),
  "disconnectedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FulfillmentAccount_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FulfillmentAccount_warehouseId_key" ON "FulfillmentAccount"("warehouseId");
CREATE UNIQUE INDEX "FulfillmentAccount_tenantId_provider_key" ON "FulfillmentAccount"("tenantId", "provider");
CREATE INDEX "FulfillmentAccount_tenantId_status_idx" ON "FulfillmentAccount"("tenantId", "status");

CREATE TABLE "FulfillmentProductMapping" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "externalProductId" TEXT,
  "externalVariantId" TEXT NOT NULL,
  "externalSku" TEXT,
  "name" TEXT,
  "availableQty" INTEGER NOT NULL DEFAULT 0,
  "variantId" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FulfillmentProductMapping_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FulfillmentProductMapping_accountId_externalVariantId_key"
  ON "FulfillmentProductMapping"("accountId", "externalVariantId");
CREATE INDEX "FulfillmentProductMapping_accountId_variantId_idx"
  ON "FulfillmentProductMapping"("accountId", "variantId");
CREATE INDEX "FulfillmentProductMapping_variantId_idx" ON "FulfillmentProductMapping"("variantId");

CREATE TABLE "FulfillmentWebhookReceipt" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "topic" TEXT NOT NULL,
  "payload" JSONB,
  "status" "WebhookReceiptStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMP(3),
  CONSTRAINT "FulfillmentWebhookReceipt_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FulfillmentWebhookReceipt_accountId_eventId_key"
  ON "FulfillmentWebhookReceipt"("accountId", "eventId");
CREATE INDEX "FulfillmentWebhookReceipt_status_createdAt_idx"
  ON "FulfillmentWebhookReceipt"("status", "createdAt");

CREATE TABLE "ShipmentEvent" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "rawStatus" TEXT NOT NULL,
  "status" TEXT,
  "message" TEXT,
  "source" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ShipmentEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ShipmentEvent_orderId_createdAt_idx" ON "ShipmentEvent"("orderId", "createdAt");
CREATE INDEX "Order_fulfillmentAccountId_idx" ON "Order"("fulfillmentAccountId");
CREATE INDEX "Order_fulfillmentExternalId_idx" ON "Order"("fulfillmentExternalId");

ALTER TABLE "FulfillmentAccount"
  ADD CONSTRAINT "FulfillmentAccount_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FulfillmentAccount"
  ADD CONSTRAINT "FulfillmentAccount_warehouseId_fkey"
  FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FulfillmentProductMapping"
  ADD CONSTRAINT "FulfillmentProductMapping_accountId_fkey"
  FOREIGN KEY ("accountId") REFERENCES "FulfillmentAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FulfillmentProductMapping"
  ADD CONSTRAINT "FulfillmentProductMapping_variantId_fkey"
  FOREIGN KEY ("variantId") REFERENCES "Variant"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FulfillmentWebhookReceipt"
  ADD CONSTRAINT "FulfillmentWebhookReceipt_accountId_fkey"
  FOREIGN KEY ("accountId") REFERENCES "FulfillmentAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ShipmentEvent"
  ADD CONSTRAINT "ShipmentEvent_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Order"
  ADD CONSTRAINT "Order_fulfillmentAccountId_fkey"
  FOREIGN KEY ("fulfillmentAccountId") REFERENCES "FulfillmentAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
