-- Compartiments de stock (buckets) + règles de stock déclaratives.
-- Migration des données existantes : onHand reste le Physique, reserved devient
-- l’Engagé ; Disponible = Physique − Engagé − QC − Endommagé − Sécurité (calculé).
ALTER TABLE "InventoryLevel" ADD COLUMN "qualityControl" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "InventoryLevel" ADD COLUMN "damaged" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "InventoryLevel" ADD COLUMN "safetyStock" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "InventoryLevel" ADD COLUMN "incoming" INTEGER NOT NULL DEFAULT 0;

-- Le registre (ledger) trace le compartiment source → destination.
ALTER TABLE "InventoryMovement" ADD COLUMN "fromBucket" TEXT;
ALTER TABLE "InventoryMovement" ADD COLUMN "toBucket" TEXT;

CREATE TABLE "StockRule" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "triggerStageId" TEXT,
  "triggerStatus" "OrderStatus",
  "action" TEXT NOT NULL,
  "fromBucket" TEXT,
  "toBucket" TEXT,
  "undoPrevious" BOOLEAN NOT NULL DEFAULT false,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "position" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StockRule_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "StockRule_tenantId_enabled_idx" ON "StockRule"("tenantId", "enabled");
CREATE INDEX "StockRule_tenantId_triggerStatus_idx" ON "StockRule"("tenantId", "triggerStatus");
ALTER TABLE "StockRule" ADD CONSTRAINT "StockRule_triggerStageId_fkey" FOREIGN KEY ("triggerStageId") REFERENCES "OrderStage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
