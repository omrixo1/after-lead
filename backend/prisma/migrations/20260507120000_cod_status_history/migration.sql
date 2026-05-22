-- AlterTable
ALTER TABLE "CodOrderConfirmation" ADD COLUMN "statusHistory" JSONB NOT NULL DEFAULT '[]'::jsonb;
