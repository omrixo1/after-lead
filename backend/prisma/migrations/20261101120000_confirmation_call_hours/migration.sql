-- Horaires d’appel : jours ouvrés, fermetures, ouvertures exceptionnelles (JSON).
ALTER TABLE "TenantConfirmationSettings"
  ADD COLUMN IF NOT EXISTS "workDays" JSONB NOT NULL DEFAULT '["mon","tue","wed","thu","fri","sat","sun"]'::jsonb;

ALTER TABLE "TenantConfirmationSettings"
  ADD COLUMN IF NOT EXISTS "closedDates" JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE "TenantConfirmationSettings"
  ADD COLUMN IF NOT EXISTS "exceptionOpenings" JSONB NOT NULL DEFAULT '[]'::jsonb;
