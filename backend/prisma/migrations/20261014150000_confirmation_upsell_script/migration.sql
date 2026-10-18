-- AlterTable
ALTER TABLE "TenantConfirmationSettings" ADD COLUMN "upsellScriptEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TenantConfirmationSettings" ADD COLUMN "upsellScript" TEXT;
