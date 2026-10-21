-- Archivage des canaux de vente : un canal avec commandes ne se supprime
-- pas (l’historique garde son attribution), il s’archive. NULL = actif
-- dans les listes ; les commandes conservent leur canal.
ALTER TABLE "SalesChannel" ADD COLUMN "archivedAt" TIMESTAMP(3);

CREATE INDEX "SalesChannel_tenantId_archivedAt_idx" ON "SalesChannel"("tenantId", "archivedAt");
