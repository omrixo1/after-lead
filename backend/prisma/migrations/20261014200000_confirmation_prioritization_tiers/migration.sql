-- Priorisation file d’appels : toggle tenant + plafond lateness callbacks + filtres agents.
ALTER TABLE "TenantConfirmationSettings"
  ADD COLUMN IF NOT EXISTS "prioritizeEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "callbackLatenessCapHours" DOUBLE PRECISION NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS "allowAgentFilters" BOOLEAN NOT NULL DEFAULT false;
