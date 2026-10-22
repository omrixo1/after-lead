-- Apparence (Réglages → Apparence) : surcharges personnelles et
-- valeurs par défaut de l’espace de travail, en JSON partiel.
ALTER TABLE "UserPreference" ADD COLUMN IF NOT EXISTS "appearance" JSONB;
ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "appearanceDefaults" JSONB;
