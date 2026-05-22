-- AlterTable
ALTER TABLE "AppSettings" ADD COLUMN "codManualOrderDefaultDeliveryFeeTnd" DECIMAL(12,3) NOT NULL DEFAULT 0;
ALTER TABLE "AppSettings" ADD COLUMN "codManualOrderDefaultReturnFeeTnd" DECIMAL(12,3) NOT NULL DEFAULT 0;
