-- Flag « retirer du carton » + étiquette lot à réimprimer
ALTER TABLE "Order"
  ADD COLUMN IF NOT EXISTS "lotRemovalRequiredAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "lotRemovalReason" TEXT;

ALTER TABLE "ShipmentLot"
  ADD COLUMN IF NOT EXISTS "labelNeedsReprintAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Order_lotRemovalRequiredAt_idx" ON "Order"("lotRemovalRequiredAt");
