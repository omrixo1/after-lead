-- =============================================================================
-- Supabase / prod sans historique Prisma (erreur P3005 sur migrate deploy)
-- Exécuter dans : Supabase → SQL Editor (connexion directe recommandée)
-- Puis : cd backend && npx prisma generate
-- =============================================================================

-- --- Déjà appliqué ailleurs ? Les IF NOT EXISTS / blocs DO ignorent les doublons. ---

-- Warehouse adresses
ALTER TABLE "Warehouse" ADD COLUMN IF NOT EXISTS "addressLine1" TEXT;
ALTER TABLE "Warehouse" ADD COLUMN IF NOT EXISTS "addressLine2" TEXT;
ALTER TABLE "Warehouse" ADD COLUMN IF NOT EXISTS "city" TEXT;
ALTER TABLE "Warehouse" ADD COLUMN IF NOT EXISTS "zip" TEXT;
ALTER TABLE "Warehouse" ADD COLUMN IF NOT EXISTS "province" TEXT;
ALTER TABLE "Warehouse" ADD COLUMN IF NOT EXISTS "country" TEXT;

-- Société logo S3
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "logoS3Key" TEXT;
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "logoMime" TEXT;

-- Coûts fulfillment
ALTER TABLE "FulfillmentConfig" ADD COLUMN IF NOT EXISTS "externalPackagingFeeTnd" DECIMAL(12,3);
ALTER TABLE "FulfillmentConfig" ADD COLUMN IF NOT EXISTS "fcConfirmationFeeTnd" DECIMAL(12,3);

-- =============================================================================
-- Inventaire : InventoryLevel + enum mouvements + PackPick.warehouseId
-- (contenu de 20260516160000_inventory_levels_refactor)
-- =============================================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'InventoryMovementType' AND e.enumlabel = 'TRANSFER_OUT'
  ) THEN ALTER TYPE "InventoryMovementType" ADD VALUE 'TRANSFER_OUT'; END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'InventoryMovementType' AND e.enumlabel = 'TRANSFER_IN'
  ) THEN ALTER TYPE "InventoryMovementType" ADD VALUE 'TRANSFER_IN'; END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'InventoryMovementType' AND e.enumlabel = 'IMPORT'
  ) THEN ALTER TYPE "InventoryMovementType" ADD VALUE 'IMPORT'; END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'InventoryMovementType' AND e.enumlabel = 'SYNC_ADJUSTMENT'
  ) THEN ALTER TYPE "InventoryMovementType" ADD VALUE 'SYNC_ADJUSTMENT'; END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'InventoryMovementType' AND e.enumlabel = 'PO_RESERVED'
  ) THEN ALTER TYPE "InventoryMovementType" ADD VALUE 'PO_RESERVED'; END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'InventoryMovementType' AND e.enumlabel = 'PO_RECEIVED'
  ) THEN ALTER TYPE "InventoryMovementType" ADD VALUE 'PO_RECEIVED'; END IF;
END $$;

ALTER TABLE "PackPickOrder" ADD COLUMN IF NOT EXISTS "warehouseId" TEXT;
CREATE INDEX IF NOT EXISTS "PackPickOrder_warehouseId_idx" ON "PackPickOrder"("warehouseId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PackPickOrder_warehouseId_fkey') THEN
    ALTER TABLE "PackPickOrder"
      ADD CONSTRAINT "PackPickOrder_warehouseId_fkey"
      FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "InventoryLevel" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "inventoryItemId" TEXT NOT NULL,
  "warehouseId" TEXT NOT NULL,
  "quantityInternal" INTEGER NOT NULL DEFAULT 0,
  "quantityReserved" INTEGER NOT NULL DEFAULT 0,
  "quantityIncoming" INTEGER NOT NULL DEFAULT 0,
  "quantityFulfillment" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InventoryLevel_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "InventoryLevel_inventoryItemId_warehouseId_key"
  ON "InventoryLevel"("inventoryItemId", "warehouseId");
CREATE INDEX IF NOT EXISTS "InventoryLevel_tenantId_idx" ON "InventoryLevel"("tenantId");
CREATE INDEX IF NOT EXISTS "InventoryLevel_warehouseId_idx" ON "InventoryLevel"("warehouseId");
CREATE INDEX IF NOT EXISTS "InventoryLevel_tenantId_warehouseId_idx"
  ON "InventoryLevel"("tenantId", "warehouseId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'InventoryLevel_tenantId_fkey') THEN
    ALTER TABLE "InventoryLevel"
      ADD CONSTRAINT "InventoryLevel_tenantId_fkey"
      FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'InventoryLevel_inventoryItemId_fkey') THEN
    ALTER TABLE "InventoryLevel"
      ADD CONSTRAINT "InventoryLevel_inventoryItemId_fkey"
      FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'InventoryLevel_warehouseId_fkey') THEN
    ALTER TABLE "InventoryLevel"
      ADD CONSTRAINT "InventoryLevel_warehouseId_fkey"
      FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

INSERT INTO "Warehouse" ("id", "tenantId", "name", "isDefault", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, t."id", 'Entrepôt principal', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Tenant" t
WHERE NOT EXISTS (SELECT 1 FROM "Warehouse" w WHERE w."tenantId" = t."id");

INSERT INTO "InventoryLevel" (
  "id", "tenantId", "inventoryItemId", "warehouseId",
  "quantityInternal", "quantityReserved", "quantityIncoming", "quantityFulfillment",
  "createdAt", "updatedAt"
)
SELECT
  gen_random_uuid()::text,
  i."tenantId",
  i."id",
  COALESCE(i."warehouseId", (
    SELECT w."id" FROM "Warehouse" w WHERE w."tenantId" = i."tenantId"
    ORDER BY w."isDefault" DESC, w."createdAt" ASC LIMIT 1
  )),
  i."quantityInternal",
  i."quantityReserved",
  COALESCE(i."quantityIncoming", 0),
  i."quantityFulfillment",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "InventoryItem" i
WHERE i."tenantId" IS NOT NULL
  AND COALESCE(i."warehouseId", (
    SELECT w."id" FROM "Warehouse" w WHERE w."tenantId" = i."tenantId"
    ORDER BY w."isDefault" DESC, w."createdAt" ASC LIMIT 1
  )) IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "InventoryLevel" il
    WHERE il."inventoryItemId" = i."id"
      AND il."warehouseId" = COALESCE(i."warehouseId", (
        SELECT w."id" FROM "Warehouse" w WHERE w."tenantId" = i."tenantId"
        ORDER BY w."isDefault" DESC, w."createdAt" ASC LIMIT 1
      ))
  );

UPDATE "InventoryItem" i
SET "warehouseId" = il."warehouseId"
FROM "InventoryLevel" il
WHERE il."inventoryItemId" = i."id"
  AND i."warehouseId" IS NULL
  AND (
    i."quantityInternal" <> 0 OR i."quantityReserved" <> 0
    OR COALESCE(i."quantityIncoming", 0) <> 0 OR i."quantityFulfillment" <> 0
  );

-- =============================================================================
-- P0 fixes (20260526–20260527) — idempotent
-- =============================================================================

-- CodOrderConfirmation.channelIntegrationId
ALTER TABLE "CodOrderConfirmation" ADD COLUMN IF NOT EXISTS "channelIntegrationId" TEXT;
CREATE INDEX IF NOT EXISTS "CodOrderConfirmation_channelIntegrationId_idx"
  ON "CodOrderConfirmation"("channelIntegrationId");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CodOrderConfirmation_channelIntegrationId_fkey') THEN
    ALTER TABLE "CodOrderConfirmation"
      ADD CONSTRAINT "CodOrderConfirmation_channelIntegrationId_fkey"
      FOREIGN KEY ("channelIntegrationId") REFERENCES "ChannelIntegration"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- InventoryMovement idempotency index
CREATE INDEX IF NOT EXISTS "InventoryMovement_universalOrderId_trigger_movementType_inventoryItemId_idx"
  ON "InventoryMovement"("universalOrderId", "trigger", "movementType", "inventoryItemId");

-- Backfill tenantId (safe to re-run)
UPDATE "CodOrderConfirmation" c
SET "tenantId" = ci."tenantId"
FROM "ChannelIntegration" ci
WHERE c."channelIntegrationId" = ci.id
  AND c."tenantId" IS NULL;

UPDATE "CodOrderConfirmation" c
SET "tenantId" = ci."tenantId"
FROM "ChannelIntegration" ci
WHERE c."tenantId" IS NULL
  AND c."shopDomain" IS NOT NULL
  AND ci."shopDomain" = c."shopDomain"
  AND ci."type" = 'SHOPIFY';

UPDATE "InventoryMovement" m
SET "tenantId" = u."tenantId"
FROM "UniversalOrder" u
WHERE m."universalOrderId" = u.id
  AND m."tenantId" IS NULL;

UPDATE "InventoryMovement" m
SET "tenantId" = i."tenantId"
FROM "InventoryItem" i
WHERE m."inventoryItemId" = i.id
  AND m."tenantId" IS NULL
  AND i."tenantId" IS NOT NULL;

-- Idea dump trash (si pas encore appliqué)
ALTER TABLE "IdeaDumpFolder" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
ALTER TABLE "IdeaDumpNote" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "IdeaDumpFolder_tenantId_userId_deletedAt_idx"
  ON "IdeaDumpFolder"("tenantId", "userId", "deletedAt");
CREATE INDEX IF NOT EXISTS "IdeaDumpNote_tenantId_userId_deletedAt_idx"
  ON "IdeaDumpNote"("tenantId", "userId", "deletedAt");

-- =============================================================================
-- Drive : sous-dossiers (parentFolderId)
-- (contenu de 20260528120000_drive_folder_parent)
-- =============================================================================

ALTER TABLE "DriveFolder" ADD COLUMN IF NOT EXISTS "parentFolderId" TEXT;

CREATE INDEX IF NOT EXISTS "DriveFolder_parentFolderId_idx" ON "DriveFolder"("parentFolderId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'DriveFolder_parentFolderId_fkey'
  ) THEN
    ALTER TABLE "DriveFolder"
      ADD CONSTRAINT "DriveFolder_parentFolderId_fkey"
      FOREIGN KEY ("parentFolderId") REFERENCES "DriveFolder"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- =============================================================================
-- Meta Ads integration (20260528140000_meta_integration)
-- =============================================================================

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

-- =============================================================================
-- Meta daily metrics cache (20260528150000_meta_daily_metrics)
-- =============================================================================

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
