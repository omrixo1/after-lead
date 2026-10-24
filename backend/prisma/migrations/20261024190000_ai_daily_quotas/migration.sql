-- AlterTable AiPlatformSettings
ALTER TABLE "AiPlatformSettings" ADD COLUMN IF NOT EXISTS "defaultDailyTokensPerUser" INTEGER NOT NULL DEFAULT 50000;
ALTER TABLE "AiPlatformSettings" ADD COLUMN IF NOT EXISTS "planQuotaDefaults" JSONB;

-- AlterTable AiTenantOverride
ALTER TABLE "AiTenantOverride" ADD COLUMN IF NOT EXISTS "dailyTokensPerUser" INTEGER;

-- CreateTable AiUserQuotaOverride
CREATE TABLE IF NOT EXISTS "AiUserQuotaOverride" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dailyTokenQuota" INTEGER,
    "oneOffExtraTokens" INTEGER NOT NULL DEFAULT 0,
    "oneOffDayKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiUserQuotaOverride_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AiUserQuotaOverride_tenantId_userId_key" ON "AiUserQuotaOverride"("tenantId", "userId");
CREATE INDEX IF NOT EXISTS "AiUserQuotaOverride_tenantId_idx" ON "AiUserQuotaOverride"("tenantId");

ALTER TABLE "AiUserQuotaOverride" DROP CONSTRAINT IF EXISTS "AiUserQuotaOverride_tenantId_fkey";
ALTER TABLE "AiUserQuotaOverride" ADD CONSTRAINT "AiUserQuotaOverride_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AiUserQuotaOverride" DROP CONSTRAINT IF EXISTS "AiUserQuotaOverride_userId_fkey";
ALTER TABLE "AiUserQuotaOverride" ADD CONSTRAINT "AiUserQuotaOverride_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable AiDailyQuotaLedger
CREATE TABLE IF NOT EXISTS "AiDailyQuotaLedger" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dayKey" TEXT NOT NULL,
    "reservedTokens" INTEGER NOT NULL DEFAULT 0,
    "settledTokens" INTEGER NOT NULL DEFAULT 0,
    "hitLimitCount" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiDailyQuotaLedger_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AiDailyQuotaLedger_userId_dayKey_key" ON "AiDailyQuotaLedger"("userId", "dayKey");
CREATE INDEX IF NOT EXISTS "AiDailyQuotaLedger_tenantId_dayKey_idx" ON "AiDailyQuotaLedger"("tenantId", "dayKey");

ALTER TABLE "AiDailyQuotaLedger" DROP CONSTRAINT IF EXISTS "AiDailyQuotaLedger_tenantId_fkey";
ALTER TABLE "AiDailyQuotaLedger" ADD CONSTRAINT "AiDailyQuotaLedger_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AiDailyQuotaLedger" DROP CONSTRAINT IF EXISTS "AiDailyQuotaLedger_userId_fkey";
ALTER TABLE "AiDailyQuotaLedger" ADD CONSTRAINT "AiDailyQuotaLedger_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable AiMonthlyQuotaLedger
CREATE TABLE IF NOT EXISTS "AiMonthlyQuotaLedger" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "monthKey" TEXT NOT NULL,
    "reservedTokens" INTEGER NOT NULL DEFAULT 0,
    "settledTokens" INTEGER NOT NULL DEFAULT 0,
    "hitLimitCount" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiMonthlyQuotaLedger_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AiMonthlyQuotaLedger_tenantId_monthKey_key" ON "AiMonthlyQuotaLedger"("tenantId", "monthKey");

ALTER TABLE "AiMonthlyQuotaLedger" DROP CONSTRAINT IF EXISTS "AiMonthlyQuotaLedger_tenantId_fkey";
ALTER TABLE "AiMonthlyQuotaLedger" ADD CONSTRAINT "AiMonthlyQuotaLedger_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
