-- Apps integrations: connections, webhook receipts, orders, product mappings

CREATE TYPE "AppConnectionStatus" AS ENUM ('PENDING', 'CONNECTED', 'ERROR', 'DISCONNECTED');
CREATE TYPE "WebhookReceiptStatus" AS ENUM ('PENDING', 'PROCESSING', 'DONE', 'FAILED');
CREATE TYPE "OrderStatus" AS ENUM ('PENDING', 'CONFIRMED', 'READY', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED', 'PAID');

CREATE TABLE "AppConnection" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "externalAccountId" TEXT NOT NULL,
    "credentialsEnc" TEXT NOT NULL,
    "status" "AppConnectionStatus" NOT NULL DEFAULT 'PENDING',
    "lastSyncAt" TIMESTAMP(3),
    "lastError" TEXT,
    "settings" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppConnection_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WebhookReceipt" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "WebhookReceiptStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "WebhookReceipt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "connectionId" TEXT,
    "source" TEXT NOT NULL,
    "externalId" TEXT,
    "externalNumber" TEXT,
    "status" "OrderStatus" NOT NULL DEFAULT 'PENDING',
    "currency" TEXT NOT NULL DEFAULT 'TND',
    "total" DECIMAL(12,3) NOT NULL,
    "shippingFee" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "isCod" BOOLEAN NOT NULL DEFAULT false,
    "paymentMethod" TEXT,
    "customerName" TEXT NOT NULL,
    "customerPhone" TEXT NOT NULL,
    "customerEmail" TEXT,
    "shippingCity" TEXT NOT NULL DEFAULT '',
    "shippingAddress" TEXT NOT NULL DEFAULT '',
    "shippingGov" TEXT,
    "shippingNotes" TEXT,
    "lines" JSONB NOT NULL,
    "externalStatus" TEXT,
    "cancelled" BOOLEAN NOT NULL DEFAULT false,
    "cancelFlagged" BOOLEAN NOT NULL DEFAULT false,
    "raw" JSONB,
    "createdAtExternal" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProductMapping" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "externalVariantId" TEXT NOT NULL,
    "sku" TEXT,
    "inventoryItemId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductMapping_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AppConnection_provider_externalAccountId_key" ON "AppConnection"("provider", "externalAccountId");
CREATE INDEX "AppConnection_tenantId_provider_idx" ON "AppConnection"("tenantId", "provider");
CREATE INDEX "AppConnection_status_lastSyncAt_idx" ON "AppConnection"("status", "lastSyncAt");

CREATE UNIQUE INDEX "WebhookReceipt_connectionId_eventId_key" ON "WebhookReceipt"("connectionId", "eventId");
CREATE INDEX "WebhookReceipt_status_createdAt_idx" ON "WebhookReceipt"("status", "createdAt");

CREATE UNIQUE INDEX "Order_connectionId_externalId_key" ON "Order"("connectionId", "externalId");
CREATE INDEX "Order_tenantId_status_idx" ON "Order"("tenantId", "status");
CREATE INDEX "Order_tenantId_createdAt_idx" ON "Order"("tenantId", "createdAt");
CREATE INDEX "Order_connectionId_idx" ON "Order"("connectionId");

CREATE UNIQUE INDEX "ProductMapping_connectionId_externalVariantId_key" ON "ProductMapping"("connectionId", "externalVariantId");
CREATE INDEX "ProductMapping_connectionId_idx" ON "ProductMapping"("connectionId");

ALTER TABLE "AppConnection" ADD CONSTRAINT "AppConnection_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WebhookReceipt" ADD CONSTRAINT "WebhookReceipt_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "AppConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Order" ADD CONSTRAINT "Order_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Order" ADD CONSTRAINT "Order_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "AppConnection"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ProductMapping" ADD CONSTRAINT "ProductMapping_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "AppConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
