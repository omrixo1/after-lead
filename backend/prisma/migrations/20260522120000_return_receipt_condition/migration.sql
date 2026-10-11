-- Type de réception entrepôt + stock endommagé
CREATE TYPE "ReturnReceiptCondition" AS ENUM ('SELLABLE', 'DAMAGED');

ALTER TYPE "InventoryMovementType" ADD VALUE IF NOT EXISTS 'RETURN_DAMAGED';

ALTER TABLE "UniversalOrder"
  ADD COLUMN IF NOT EXISTS "returnReceiptCondition" "ReturnReceiptCondition";

ALTER TABLE "InventoryLevel"
  ADD COLUMN IF NOT EXISTS "quantityDamaged" INTEGER NOT NULL DEFAULT 0;
