-- Commandes manuelles « déjà confirmées » : ne pas les afficher dans la table Confirmation COD.
ALTER TABLE "CodOrderConfirmation" ADD COLUMN "excludeFromCodConfirmationList" BOOLEAN NOT NULL DEFAULT false;
