-- Background prepare / transmission queue (Intigo + Shipper).
-- Additive only. Not applied to Supabase until you OK (deploy applies migrate).

DO $$ BEGIN
  CREATE TYPE "ShipmentPrepareJobStatus" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'CANCELLED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ShipmentPrepareItemStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED', 'SKIPPED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "ShipmentPrepareJob" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "createdByUserId" TEXT,
  "source" TEXT NOT NULL DEFAULT 'manual',
  "status" "ShipmentPrepareJobStatus" NOT NULL DEFAULT 'PENDING',
  "carrierAccountId" TEXT,
  "warehouseId" TEXT,
  "total" INTEGER NOT NULL DEFAULT 0,
  "done" INTEGER NOT NULL DEFAULT 0,
  "okCount" INTEGER NOT NULL DEFAULT 0,
  "failCount" INTEGER NOT NULL DEFAULT 0,
  "skipCount" INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "startedAt" TIMESTAMP(3),
  "finishedAt" TIMESTAMP(3),
  CONSTRAINT "ShipmentPrepareJob_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ShipmentPrepareJob_tenantId_status_createdAt_idx"
  ON "ShipmentPrepareJob" ("tenantId", "status", "createdAt");

DO $$ BEGIN
  ALTER TABLE "ShipmentPrepareJob"
    ADD CONSTRAINT "ShipmentPrepareJob_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "ShipmentPrepareJobItem" (
  "id" TEXT NOT NULL,
  "jobId" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "status" "ShipmentPrepareItemStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 3,
  "lastError" TEXT,
  "externalNumber" TEXT,
  "trackingNumber" TEXT,
  "nextAttemptAt" TIMESTAMP(3),
  "processingStartedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ShipmentPrepareJobItem_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ShipmentPrepareJobItem_jobId_orderId_key"
  ON "ShipmentPrepareJobItem" ("jobId", "orderId");

CREATE INDEX IF NOT EXISTS "ShipmentPrepareJobItem_jobId_status_nextAttemptAt_idx"
  ON "ShipmentPrepareJobItem" ("jobId", "status", "nextAttemptAt");

CREATE INDEX IF NOT EXISTS "ShipmentPrepareJobItem_tenantId_status_idx"
  ON "ShipmentPrepareJobItem" ("tenantId", "status");

DO $$ BEGIN
  ALTER TABLE "ShipmentPrepareJobItem"
    ADD CONSTRAINT "ShipmentPrepareJobItem_jobId_fkey"
    FOREIGN KEY ("jobId") REFERENCES "ShipmentPrepareJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ShipmentPrepareJobItem"
    ADD CONSTRAINT "ShipmentPrepareJobItem_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
