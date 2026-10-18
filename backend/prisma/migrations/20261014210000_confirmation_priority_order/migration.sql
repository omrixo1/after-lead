-- Ordre des critères de priorisation (liste ordonnée JSON).
ALTER TABLE "TenantConfirmationSettings"
  ADD COLUMN IF NOT EXISTS "priorityOrder" JSONB NOT NULL DEFAULT '[]';
