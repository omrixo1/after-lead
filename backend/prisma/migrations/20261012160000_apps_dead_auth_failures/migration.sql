-- AlterEnum
ALTER TYPE "WebhookReceiptStatus" ADD VALUE IF NOT EXISTS 'DEAD';

-- AlterTable
ALTER TABLE "AppConnection" ADD COLUMN IF NOT EXISTS "authFailureCount" INTEGER NOT NULL DEFAULT 0;
