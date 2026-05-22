-- Per-order execution path (set at COD confirmation). Null = legacy fallback to FulfillmentConfig.type.
ALTER TABLE "UniversalOrder" ADD COLUMN "executionFulfillmentType" "FulfillmentType";
