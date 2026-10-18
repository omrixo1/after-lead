-- Tentatives sans réponse vs reports client + revue supervision

ALTER TABLE "ConfirmationAttempt" ADD COLUMN IF NOT EXISTS "contactMade" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "recallCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "needsReviewAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Order_tenantId_needsReviewAt_idx" ON "Order"("tenantId", "needsReviewAt");

ALTER TABLE "TenantConfirmationSettings" ADD COLUMN IF NOT EXISTS "maxRecalls" INTEGER NOT NULL DEFAULT 5;
ALTER TABLE "TenantConfirmationSettings" ADD COLUMN IF NOT EXISTS "maxRecallsAction" TEXT NOT NULL DEFAULT 'escalate';
