-- Meta daily metrics cache (DB-first dashboard)

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'MetaMetricLevel') THEN
    CREATE TYPE "MetaMetricLevel" AS ENUM ('ACCOUNT', 'CAMPAIGN');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "MetaDailyMetric" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "level" "MetaMetricLevel" NOT NULL,
    "campaignId" TEXT NOT NULL DEFAULT '',
    "campaignName" TEXT,
    "spend" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "purchases" INTEGER NOT NULL DEFAULT 0,
    "purchaseValue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cpm" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cpc" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "ctr" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'TND',
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MetaDailyMetric_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MetaDailyMetric_tenantId_date_level_campaignId_key"
  ON "MetaDailyMetric"("tenantId", "date", "level", "campaignId");

CREATE INDEX IF NOT EXISTS "MetaDailyMetric_tenantId_date_idx"
  ON "MetaDailyMetric"("tenantId", "date");

CREATE INDEX IF NOT EXISTS "MetaDailyMetric_tenantId_level_date_idx"
  ON "MetaDailyMetric"("tenantId", "level", "date");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'MetaDailyMetric_tenantId_fkey'
  ) THEN
    ALTER TABLE "MetaDailyMetric"
      ADD CONSTRAINT "MetaDailyMetric_tenantId_fkey"
      FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
