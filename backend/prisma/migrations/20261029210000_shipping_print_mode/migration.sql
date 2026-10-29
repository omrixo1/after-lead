-- CreateEnum
CREATE TYPE "PrintMode" AS ENUM ('BROWSER', 'PDF');

-- AlterTable
ALTER TABLE "TenantShippingSettings" ADD COLUMN "printMode" "PrintMode" NOT NULL DEFAULT 'BROWSER';
