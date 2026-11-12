-- Additive: what happens to orders routed to an inactive agent / team, and after how many minutes.
ALTER TABLE "TenantConfirmationSettings" ADD COLUMN IF NOT EXISTS "inactiveFallback" TEXT NOT NULL DEFAULT 'ANY_ONLINE';
ALTER TABLE "TenantConfirmationSettings" ADD COLUMN IF NOT EXISTS "inactiveAfterMinutes" INTEGER NOT NULL DEFAULT 10;
