-- AlterTable: channel variant title/price + units-per-item multiplier (additive; existing rows keep unitsPerItem = 1)
ALTER TABLE "ProductMapping" ADD COLUMN "externalVariantTitle" TEXT,
ADD COLUMN "externalPrice" DECIMAL(12,3),
ADD COLUMN "unitsPerItem" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "unitsPerItemIgnoredAt" TIMESTAMP(3);

-- A multiplier is at least 1
ALTER TABLE "ProductMapping" ADD CONSTRAINT "ProductMapping_unitsPerItem_check" CHECK ("unitsPerItem" >= 1);
