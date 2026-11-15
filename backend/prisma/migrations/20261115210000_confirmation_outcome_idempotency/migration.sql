-- Additive: idempotency key for confirmation outcomes (multi-tab / retry-safe).
-- Do NOT apply from local against Supabase until approved.

ALTER TABLE "ConfirmationAttempt"
  ADD COLUMN IF NOT EXISTS "clientMutationId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "ConfirmationAttempt_tenantId_clientMutationId_key"
  ON "ConfirmationAttempt" ("tenantId", "clientMutationId")
  WHERE "clientMutationId" IS NOT NULL;
