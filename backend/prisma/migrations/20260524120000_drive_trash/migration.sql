-- Corbeille Drive : soft delete + purge différée
ALTER TABLE "DriveFolder" ADD COLUMN "deletedAt" TIMESTAMP(3);

ALTER TABLE "DriveFile" ADD COLUMN "deletedAt" TIMESTAMP(3);

CREATE INDEX "DriveFolder_tenantId_userId_deletedAt_idx" ON "DriveFolder"("tenantId", "userId", "deletedAt");

CREATE INDEX "DriveFile_tenantId_userId_deletedAt_idx" ON "DriveFile"("tenantId", "userId", "deletedAt");

CREATE INDEX "DriveFile_deletedAt_purge_idx" ON "DriveFile"("deletedAt");
