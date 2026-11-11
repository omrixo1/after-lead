-- Additive: code + params of system reasons, next to the stored text (no backfill; old rows are matched at display).
ALTER TABLE "InventoryMovement" ADD COLUMN IF NOT EXISTS "reasonCode" TEXT;
ALTER TABLE "InventoryMovement" ADD COLUMN IF NOT EXISTS "reasonParams" JSONB;
ALTER TABLE "OrderStatusHistory" ADD COLUMN IF NOT EXISTS "reasonCode" TEXT;
ALTER TABLE "OrderStatusHistory" ADD COLUMN IF NOT EXISTS "reasonParams" JSONB;
