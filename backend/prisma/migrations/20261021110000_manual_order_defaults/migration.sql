-- Réglages « Création de commande » : étape initiale et frais par défaut
-- des commandes manuelles.
ALTER TABLE "TenantInventorySettings"
  ADD COLUMN "manualOrderStageId" TEXT,
  ADD COLUMN "manualOrderShippingFee" DECIMAL(12,3) NOT NULL DEFAULT 0;
