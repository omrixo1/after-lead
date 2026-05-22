-- AlterTable
ALTER TABLE "FulfillmentConfig" ADD COLUMN IF NOT EXISTS "externalPackagingFeeTnd" DECIMAL(12,3);
ALTER TABLE "FulfillmentConfig" ADD COLUMN IF NOT EXISTS "fcConfirmationFeeTnd" DECIMAL(12,3);
