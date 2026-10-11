-- Universal channel integrations (phase 1, additive only).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ChannelType') THEN
    CREATE TYPE "ChannelType" AS ENUM (
      'SHOPIFY',
      'WOOCOMMERCE',
      'TIKTOK_SHOP',
      'INSTAGRAM',
      'FACEBOOK_SHOP',
      'MANUAL',
      'API'
    );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'IntegrationStatus') THEN
    CREATE TYPE "IntegrationStatus" AS ENUM (
      'PENDING',
      'CONNECTED',
      'ERROR',
      'DISCONNECTED'
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "ChannelIntegration" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "type" "ChannelType" NOT NULL,
  "name" TEXT NOT NULL,
  "shopDomain" TEXT,
  "apiKey" TEXT,
  "apiSecret" TEXT,
  "accessToken" TEXT,
  "webhookSecret" TEXT,
  "status" "IntegrationStatus" NOT NULL DEFAULT 'PENDING',
  "lastSyncAt" TIMESTAMP(3),
  "config" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChannelIntegration_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ChannelIntegration_tenantId_idx" ON "ChannelIntegration"("tenantId");
CREATE UNIQUE INDEX IF NOT EXISTS "ChannelIntegration_tenantId_type_shopDomain_key"
ON "ChannelIntegration"("tenantId", "type", "shopDomain");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ChannelIntegration_tenantId_fkey'
  ) THEN
    ALTER TABLE "ChannelIntegration"
      ADD CONSTRAINT "ChannelIntegration_tenantId_fkey"
      FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
