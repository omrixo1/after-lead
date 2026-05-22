-- AlterTable
ALTER TABLE "IdeaDumpFolder" ADD COLUMN "deletedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "IdeaDumpNote" ADD COLUMN "deletedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "IdeaDumpFolder_tenantId_userId_deletedAt_idx" ON "IdeaDumpFolder"("tenantId", "userId", "deletedAt");

-- CreateIndex
CREATE INDEX "IdeaDumpNote_tenantId_userId_deletedAt_idx" ON "IdeaDumpNote"("tenantId", "userId", "deletedAt");
