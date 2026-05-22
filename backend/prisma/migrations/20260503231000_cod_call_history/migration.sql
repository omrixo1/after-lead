-- Historique détaillé des enregistrements « appelé » (horodatage + agent).
ALTER TABLE "CodOrderConfirmation" ADD COLUMN "callHistory" JSONB NOT NULL DEFAULT '[]'::jsonb;
