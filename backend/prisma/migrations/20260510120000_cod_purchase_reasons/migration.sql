-- Motifs d'achat (paramètres) + stockage sur la fiche COD
ALTER TABLE "AppSettings" ADD COLUMN "codPurchaseReasons" JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE "CodOrderConfirmation" ADD COLUMN "purchaseReason" TEXT;
