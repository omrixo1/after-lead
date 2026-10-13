-- Shopify integration hardening (watermark, PII, external change tracking, observability)

ALTER TABLE "AppConnection" ADD COLUMN IF NOT EXISTS "lastReconciledAt" TIMESTAMP(3);
ALTER TABLE "AppConnection" ADD COLUMN IF NOT EXISTS "lastReconcileError" TEXT;
ALTER TABLE "AppConnection" ADD COLUMN IF NOT EXISTS "lastWebhookAt" TIMESTAMP(3);
ALTER TABLE "AppConnection" ADD COLUMN IF NOT EXISTS "lastBootResyncError" TEXT;

ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "externalChangedAt" TIMESTAMP(3);
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "externalChangeSummary" JSONB;

ALTER TABLE "WebhookReceipt" ALTER COLUMN "payload" DROP NOT NULL;

CREATE INDEX IF NOT EXISTS "AppConnection_status_lastReconciledAt_idx" ON "AppConnection"("status", "lastReconciledAt");
CREATE INDEX IF NOT EXISTS "WebhookReceipt_status_processedAt_idx" ON "WebhookReceipt"("status", "processedAt");
CREATE INDEX IF NOT EXISTS "Order_externalChangedAt_idx" ON "Order"("externalChangedAt");
