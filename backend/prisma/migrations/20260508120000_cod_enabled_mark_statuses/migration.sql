-- AlterTable
ALTER TABLE "AppSettings" ADD COLUMN "codEnabledMarkStatuses" JSONB NOT NULL DEFAULT '["called","callback_scheduled","unreachable","busy","wrong_number","other","disqualified","duplicate"]'::jsonb;
