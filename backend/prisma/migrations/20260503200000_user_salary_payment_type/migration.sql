-- AlterTable
ALTER TABLE "User" ADD COLUMN "salaryPaymentType" TEXT;

UPDATE "User" SET "salaryPaymentType" = 'monthly' WHERE "salaryTnd" IS NOT NULL;
