-- Meta Ads OAuth integration (zero-downtime: table additive)

CREATE TABLE IF NOT EXISTS "MetaIntegration" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "accessToken" TEXT NOT NULL,
    "tokenExpiresAt" TIMESTAMP(3),
    "metaUserId" TEXT,
    "metaUserName" TEXT,
    "adAccountId" TEXT,
    "adAccountName" TEXT,
    "adAccountCurrency" TEXT DEFAULT 'TND',
    "businessId" TEXT,
    "businessName" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "lastSyncAt" TIMESTAMP(3),
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MetaIntegration_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MetaIntegration_tenantId_key" ON "MetaIntegration"("tenantId");
CREATE INDEX IF NOT EXISTS "MetaIntegration_tenantId_idx" ON "MetaIntegration"("tenantId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'MetaIntegration_tenantId_fkey'
  ) THEN
    ALTER TABLE "MetaIntegration"
      ADD CONSTRAINT "MetaIntegration_tenantId_fkey"
      FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
