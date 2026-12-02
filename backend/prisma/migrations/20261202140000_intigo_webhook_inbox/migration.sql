-- Intigo webhook secret + last event (additive)
ALTER TABLE "CarrierAccount" ADD COLUMN IF NOT EXISTS "webhookSecretEnc" TEXT;
ALTER TABLE "CarrierAccount" ADD COLUMN IF NOT EXISTS "lastWebhookAt" TIMESTAMP(3);

-- Inbox: unique on nid + new_status + timestamp → duplicates ignored
CREATE TABLE IF NOT EXISTS "IntigoWebhookEvent" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "nid" TEXT NOT NULL,
    "newStatus" INTEGER NOT NULL,
    "oldStatus" INTEGER,
    "eventAt" TIMESTAMP(3) NOT NULL,
    "eventType" TEXT,
    "statusLabel" TEXT,
    "payload" JSONB NOT NULL,
    "status" "WebhookReceiptStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "IntigoWebhookEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "IntigoWebhookEvent_accountId_nid_newStatus_eventAt_key"
  ON "IntigoWebhookEvent"("accountId", "nid", "newStatus", "eventAt");

CREATE INDEX IF NOT EXISTS "IntigoWebhookEvent_status_createdAt_idx"
  ON "IntigoWebhookEvent"("status", "createdAt");

CREATE INDEX IF NOT EXISTS "IntigoWebhookEvent_accountId_nid_eventAt_idx"
  ON "IntigoWebhookEvent"("accountId", "nid", "eventAt");

DO $$ BEGIN
  ALTER TABLE "IntigoWebhookEvent"
    ADD CONSTRAINT "IntigoWebhookEvent_accountId_fkey"
    FOREIGN KEY ("accountId") REFERENCES "CarrierAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
