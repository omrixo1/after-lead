-- Idea Dump : dossiers, notes et assets S3

CREATE TABLE "IdeaDumpFolder" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "color" VARCHAR(20) NOT NULL DEFAULT 'blue',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IdeaDumpFolder_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "IdeaDumpNote" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "folderId" TEXT,
    "body" TEXT NOT NULL,
    "color" VARCHAR(20) NOT NULL DEFAULT 'none',
    "reminderAt" TIMESTAMP(3),
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IdeaDumpNote_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "IdeaDumpAsset" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "noteId" TEXT,
    "s3Key" TEXT NOT NULL,
    "mime" VARCHAR(100) NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdeaDumpAsset_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "IdeaDumpFolder_tenantId_userId_idx" ON "IdeaDumpFolder"("tenantId", "userId");
CREATE INDEX "IdeaDumpFolder_updatedAt_idx" ON "IdeaDumpFolder"("updatedAt");

CREATE INDEX "IdeaDumpNote_tenantId_userId_idx" ON "IdeaDumpNote"("tenantId", "userId");
CREATE INDEX "IdeaDumpNote_folderId_idx" ON "IdeaDumpNote"("folderId");
CREATE INDEX "IdeaDumpNote_updatedAt_idx" ON "IdeaDumpNote"("updatedAt");
CREATE INDEX "IdeaDumpNote_reminderAt_idx" ON "IdeaDumpNote"("reminderAt");

CREATE INDEX "IdeaDumpAsset_tenantId_userId_idx" ON "IdeaDumpAsset"("tenantId", "userId");
CREATE INDEX "IdeaDumpAsset_noteId_idx" ON "IdeaDumpAsset"("noteId");

ALTER TABLE "IdeaDumpFolder" ADD CONSTRAINT "IdeaDumpFolder_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IdeaDumpFolder" ADD CONSTRAINT "IdeaDumpFolder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "IdeaDumpNote" ADD CONSTRAINT "IdeaDumpNote_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IdeaDumpNote" ADD CONSTRAINT "IdeaDumpNote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IdeaDumpNote" ADD CONSTRAINT "IdeaDumpNote_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "IdeaDumpFolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "IdeaDumpAsset" ADD CONSTRAINT "IdeaDumpAsset_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IdeaDumpAsset" ADD CONSTRAINT "IdeaDumpAsset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IdeaDumpAsset" ADD CONSTRAINT "IdeaDumpAsset_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "IdeaDumpNote"("id") ON DELETE SET NULL ON UPDATE CASCADE;
