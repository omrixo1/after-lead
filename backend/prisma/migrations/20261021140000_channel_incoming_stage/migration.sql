-- Étape d’arrivée des commandes entrantes, par canal de vente.
-- NULL = étape par défaut du statut « En attente » (comportement actuel).
ALTER TABLE "SalesChannel" ADD COLUMN "incomingStageId" TEXT;

CREATE INDEX "SalesChannel_incomingStageId_idx" ON "SalesChannel"("incomingStageId");

ALTER TABLE "SalesChannel"
  ADD CONSTRAINT "SalesChannel_incomingStageId_fkey"
  FOREIGN KEY ("incomingStageId") REFERENCES "OrderStage"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
