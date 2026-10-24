-- Rattrapage : montée en gamme persistée (si la migration upsell précédente
-- a été appliquée avant l’ajout de cette colonne).
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "upgradeAmount" DECIMAL(12,3) NOT NULL DEFAULT 0;
