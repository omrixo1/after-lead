-- Fulfillment cost fields (nullable, zero downtime)
ALTER TABLE "FulfillmentConfig" ADD COLUMN IF NOT EXISTS "internalDeliveryCostTnd" DECIMAL(12,3);
ALTER TABLE "FulfillmentConfig" ADD COLUMN IF NOT EXISTS "internalReturnCostTnd" DECIMAL(12,3);
ALTER TABLE "FulfillmentConfig" ADD COLUMN IF NOT EXISTS "externalDeliveryCostTnd" DECIMAL(12,3);
ALTER TABLE "FulfillmentConfig" ADD COLUMN IF NOT EXISTS "externalReturnCostTnd" DECIMAL(12,3);
ALTER TABLE "FulfillmentConfig" ADD COLUMN IF NOT EXISTS "deliveryPricingModel" VARCHAR(20) DEFAULT 'INCLUDED';
ALTER TABLE "FulfillmentConfig" ADD COLUMN IF NOT EXISTS "deliveryFeeChargedTnd" DECIMAL(12,3);
ALTER TABLE "FulfillmentConfig" ADD COLUMN IF NOT EXISTS "fcHandlingFeeTnd" DECIMAL(12,3);
ALTER TABLE "FulfillmentConfig" ADD COLUMN IF NOT EXISTS "fcPackagingFeeTnd" DECIMAL(12,3);
ALTER TABLE "FulfillmentConfig" ADD COLUMN IF NOT EXISTS "fcDeliveryFeeTnd" DECIMAL(12,3);
ALTER TABLE "FulfillmentConfig" ADD COLUMN IF NOT EXISTS "fcReturnFeeTnd" DECIMAL(12,3);
ALTER TABLE "FulfillmentConfig" ADD COLUMN IF NOT EXISTS "fcStorageFeeTnd" DECIMAL(12,3);

-- Role default RH payment type
ALTER TABLE "Role" ADD COLUMN IF NOT EXISTS "hrDefaultPaymentType" VARCHAR(20);

-- HrTaskEventType new values
ALTER TYPE "HrTaskEventType" ADD VALUE 'ORDER_CANCELLED';
ALTER TYPE "HrTaskEventType" ADD VALUE 'DELIVERY_ATTEMPT_FAILED';
ALTER TYPE "HrTaskEventType" ADD VALUE 'RETURN_HANDLED';
