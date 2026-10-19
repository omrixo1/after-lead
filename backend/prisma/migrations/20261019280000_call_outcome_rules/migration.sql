ALTER TABLE "TenantConfirmationSettings" ADD COLUMN "callOutcomeRules" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "TenantConfirmationSettings" ADD COLUMN "queueOrder" TEXT NOT NULL DEFAULT 'priority';
ALTER TABLE "TenantConfirmationSettings" ADD COLUMN "reassignAfterNoAnswer" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TenantConfirmationSettings" ADD COLUMN "callRecordingEnabled" BOOLEAN NOT NULL DEFAULT false;
