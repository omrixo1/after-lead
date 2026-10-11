-- Fulfillment center outbound tracking (Shipper, futurs partenaires)
ALTER TABLE "UniversalOrder" ADD COLUMN IF NOT EXISTS "fulfillmentCenterPartnerId" TEXT;
ALTER TABLE "UniversalOrder" ADD COLUMN IF NOT EXISTS "fulfillmentCenterExternalOrderId" TEXT;
ALTER TABLE "UniversalOrder" ADD COLUMN IF NOT EXISTS "fulfillmentCenterDispatchedAt" TIMESTAMP(3);
ALTER TABLE "UniversalOrder" ADD COLUMN IF NOT EXISTS "fulfillmentCenterDispatchError" TEXT;

CREATE INDEX IF NOT EXISTS "UniversalOrder_fulfillmentCenterExternalOrderId_idx"
  ON "UniversalOrder"("fulfillmentCenterExternalOrderId");

ALTER TABLE "ChannelProductMapping" ADD COLUMN IF NOT EXISTS "fulfillmentPartnerProductId" TEXT;
