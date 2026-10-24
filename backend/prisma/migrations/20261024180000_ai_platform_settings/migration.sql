-- CreateEnum
CREATE TYPE "AiProvider" AS ENUM ('ANTHROPIC', 'OPENAI', 'GOOGLE', 'MISTRAL');

-- AlterTable
ALTER TABLE "AiUsageLog" ADD COLUMN IF NOT EXISTS "estimatedCostUsd" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AiUsageLog_feature_createdAt_idx" ON "AiUsageLog"("feature", "createdAt");

-- CreateTable
CREATE TABLE "AiPlatformSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "featureAssistant" BOOLEAN NOT NULL DEFAULT true,
    "featureBuilder" BOOLEAN NOT NULL DEFAULT false,
    "featureInsights" BOOLEAN NOT NULL DEFAULT false,
    "primaryProvider" "AiProvider" NOT NULL DEFAULT 'ANTHROPIC',
    "primaryApiKeyEnc" TEXT,
    "primaryModel" TEXT,
    "temperature" DOUBLE PRECISION NOT NULL DEFAULT 0.3,
    "maxOutputTokens" INTEGER NOT NULL DEFAULT 2048,
    "fallbackProvider" "AiProvider",
    "fallbackApiKeyEnc" TEXT,
    "fallbackModel" TEXT,
    "lastTestAt" TIMESTAMP(3),
    "lastTestOk" BOOLEAN,
    "lastTestMessage" TEXT,
    "lastTestModels" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedByUserId" TEXT,

    CONSTRAINT "AiPlatformSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiTenantOverride" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "enabled" BOOLEAN,
    "monthlyMessageQuota" INTEGER,
    "monthlyTokenQuota" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiTenantOverride_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AiTenantOverride_tenantId_key" ON "AiTenantOverride"("tenantId");

-- AddForeignKey
ALTER TABLE "AiTenantOverride" ADD CONSTRAINT "AiTenantOverride_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Seed singleton
INSERT INTO "AiPlatformSettings" ("id", "enabled", "updatedAt")
VALUES ('default', false, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
