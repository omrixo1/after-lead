-- État ouvert/replié des groupes de navigation, par utilisateur.
ALTER TABLE "UserPreference" ADD COLUMN IF NOT EXISTS "navState" JSONB;
