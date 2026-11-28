-- Transporteur choisi avant l'impression de l'étiquette + version d'étiquette.
-- Additif : 4 colonnes sur "Order" (3 nullables, 1 avec défaut constant : métadonnée seule, sans réécriture de la table).

ALTER TABLE "Order" ADD COLUMN "assignedCarrierAccountId" TEXT;
ALTER TABLE "Order" ADD COLUMN "labelVersion" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Order" ADD COLUMN "labelPrintedVersion" INTEGER;
ALTER TABLE "Order" ADD COLUMN "labelPrecreatedAt" TIMESTAMP(3);
