-- Manual special orders: free (UGC / sample / replacement / gift / other),
-- customer shipping waived, and confirm-at-creation.
-- Additive. Existing rows stay paid / fee as stored / not confirmed-at-creation.
-- DO NOT APPLY until explicitly approved.
-- confirmedByUserId did not exist (only confirmedAt). Added for « Confirmée à la création par X ».

ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "isFree" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "freeReason" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "customerShippingWaived" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "confirmedAtCreation" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "confirmedByUserId" TEXT;

CREATE INDEX IF NOT EXISTS "Order_tenantId_isFree_idx" ON "Order" ("tenantId", "isFree");
