-- Track when a receipt entered PROCESSING so the drain cron can reclaim stuck ones.
ALTER TABLE "WebhookReceipt" ADD COLUMN IF NOT EXISTS "processingStartedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "WebhookReceipt_status_processingStartedAt_idx"
  ON "WebhookReceipt"("status", "processingStartedAt");
