-- Website ↔ ChannelIntegration (canal MANUAL vitrine native)
ALTER TABLE "Website" ADD COLUMN "channelIntegrationId" TEXT;

CREATE INDEX "Website_channelIntegrationId_idx" ON "Website"("channelIntegrationId");

ALTER TABLE "Website" ADD CONSTRAINT "Website_channelIntegrationId_fkey"
  FOREIGN KEY ("channelIntegrationId") REFERENCES "ChannelIntegration"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- Idempotence checkout public
CREATE TABLE "StorefrontCheckoutIdempotency" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "websiteId" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "shopDomain" TEXT NOT NULL,
  "syntheticOrderId" INTEGER NOT NULL,
  "orderReference" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "StorefrontCheckoutIdempotency_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StorefrontCheckoutIdempotency_websiteId_idempotencyKey_key"
  ON "StorefrontCheckoutIdempotency"("websiteId", "idempotencyKey");

CREATE INDEX "StorefrontCheckoutIdempotency_tenantId_idx"
  ON "StorefrontCheckoutIdempotency"("tenantId");

ALTER TABLE "StorefrontCheckoutIdempotency" ADD CONSTRAINT "StorefrontCheckoutIdempotency_websiteId_fkey"
  FOREIGN KEY ("websiteId") REFERENCES "Website"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
