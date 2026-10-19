ALTER TABLE "TenantConfirmationSettings" ADD COLUMN "assignmentMode" TEXT NOT NULL DEFAULT 'SHARED_POOL';
ALTER TABLE "TenantConfirmationSettings" ADD COLUMN "assignmentSplit" TEXT NOT NULL DEFAULT 'round_robin';
ALTER TABLE "TenantConfirmationSettings" ADD COLUMN "assignmentWeights" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "TenantConfirmationSettings" ADD COLUMN "assignmentRouting" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "TenantConfirmationSettings" ADD COLUMN "assignmentMaxOpen" INTEGER NOT NULL DEFAULT 20;
ALTER TABLE "TenantConfirmationSettings" ADD COLUMN "assignmentShowPool" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TenantConfirmationSettings" ADD COLUMN "assignmentOfflineMin" INTEGER NOT NULL DEFAULT 15;
