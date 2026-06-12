-- CreateTable
CREATE TABLE "StorefrontSectionVariant" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "sectionType" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "thumbnail" TEXT NOT NULL DEFAULT '',
    "props" JSONB NOT NULL DEFAULT '{}',
    "blocks" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StorefrontSectionVariant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StorefrontSectionVariant_tenantId_sectionType_idx" ON "StorefrontSectionVariant"("tenantId", "sectionType");

-- AddForeignKey
ALTER TABLE "StorefrontSectionVariant" ADD CONSTRAINT "StorefrontSectionVariant_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
