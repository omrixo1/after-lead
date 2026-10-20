-- Correspondance statut transporteur → étape marchande (façon « Carrier Stages »).
-- accountId NULL = étape par défaut pour toutes les sociétés de livraison.
-- rawStatus NULL = mapping du statut normalisé ; sinon mapping d’un statut brut précis.
CREATE TABLE "CarrierStageMapping" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "accountId" TEXT,
  "globalStatus" "OrderStatus" NOT NULL,
  "rawStatus" TEXT,
  "stageId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CarrierStageMapping_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CarrierStageMapping_tenantId_accountId_idx" ON "CarrierStageMapping"("tenantId", "accountId");
ALTER TABLE "CarrierStageMapping" ADD CONSTRAINT "CarrierStageMapping_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "OrderStage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CarrierStageMapping" ADD CONSTRAINT "CarrierStageMapping_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "FulfillmentAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
