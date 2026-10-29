-- CreateEnum
CREATE TYPE "AuditActorType" AS ENUM ('USER', 'SYSTEM', 'INTEGRATION', 'AI', 'PLATFORM_STAFF');
CREATE TYPE "AuditResult" AS ENUM ('SUCCESS', 'FAILURE');
CREATE TYPE "AuditSource" AS ENUM ('WEB', 'API', 'WEBHOOK', 'SCHEDULER', 'SCAN', 'POS', 'AI');

-- AlterTable Tenant
ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "activityLogRetentionMonths" INTEGER NOT NULL DEFAULT 24;

-- CreateTable TenantAuditChain
CREATE TABLE IF NOT EXISTS "TenantAuditChain" (
    "tenantId" TEXT NOT NULL,
    "lastHash" TEXT NOT NULL DEFAULT 'genesis',
    "lastId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantAuditChain_pkey" PRIMARY KEY ("tenantId")
);

ALTER TABLE "TenantAuditChain"
  ADD CONSTRAINT "TenantAuditChain_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable AuditLog — colonnes journal d’activité
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "entityRef" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "actorType" "AuditActorType" NOT NULL DEFAULT 'USER';
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "actorName" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "actorRole" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "summaryKey" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "summaryParams" JSONB;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "changes" JSONB;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "correlationId" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "requestId" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "source" "AuditSource";
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "result" "AuditResult" NOT NULL DEFAULT 'SUCCESS';
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "category" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "prevHash" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "rowHash" TEXT;

-- Backfill occurredAt from createdAt
UPDATE "AuditLog" SET "occurredAt" = "createdAt" WHERE "occurredAt" IS DISTINCT FROM "createdAt";

-- Indexes
CREATE INDEX IF NOT EXISTS "AuditLog_tenantId_occurredAt_idx" ON "AuditLog"("tenantId", "occurredAt" DESC);
CREATE INDEX IF NOT EXISTS "AuditLog_tenantId_entityType_entityId_occurredAt_idx" ON "AuditLog"("tenantId", "entityType", "entityId", "occurredAt" DESC);
CREATE INDEX IF NOT EXISTS "AuditLog_tenantId_actorUserId_occurredAt_idx" ON "AuditLog"("tenantId", "actorUserId", "occurredAt" DESC);
CREATE INDEX IF NOT EXISTS "AuditLog_tenantId_action_occurredAt_idx" ON "AuditLog"("tenantId", "action", "occurredAt" DESC);
CREATE INDEX IF NOT EXISTS "AuditLog_tenantId_category_occurredAt_idx" ON "AuditLog"("tenantId", "category", "occurredAt" DESC);
CREATE INDEX IF NOT EXISTS "AuditLog_tenantId_correlationId_idx" ON "AuditLog"("tenantId", "correlationId");
CREATE INDEX IF NOT EXISTS "AuditLog_requestId_idx" ON "AuditLog"("requestId");

-- Append-only: block DELETE; UPDATE only for tenantId → NULL (orphan after tenant removal)
CREATE OR REPLACE FUNCTION audit_log_append_only()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'AuditLog is append-only: DELETE not allowed';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.action IS DISTINCT FROM OLD.action
       OR NEW."occurredAt" IS DISTINCT FROM OLD."occurredAt"
       OR NEW."rowHash" IS DISTINCT FROM OLD."rowHash"
       OR NEW."prevHash" IS DISTINCT FROM OLD."prevHash"
       OR NEW."actorUserId" IS DISTINCT FROM OLD."actorUserId"
       OR NEW."entityId" IS DISTINCT FROM OLD."entityId"
       OR (NEW."tenantId" IS DISTINCT FROM OLD."tenantId" AND NEW."tenantId" IS NOT NULL)
    THEN
      RAISE EXCEPTION 'AuditLog is append-only: UPDATE not allowed';
    END IF;
    RETURN NEW;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_log_no_update ON "AuditLog";
CREATE TRIGGER audit_log_no_update
  BEFORE UPDATE ON "AuditLog"
  FOR EACH ROW EXECUTE PROCEDURE audit_log_append_only();

DROP TRIGGER IF EXISTS audit_log_no_delete ON "AuditLog";
CREATE TRIGGER audit_log_no_delete
  BEFORE DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE PROCEDURE audit_log_append_only();

-- Note: monthly partitioning by occurredAt is deferred (Prisma + cuid PK).
-- Indexes above + retention job keep p95 acceptable; BRIN optional:
CREATE INDEX IF NOT EXISTS "AuditLog_occurredAt_brin" ON "AuditLog" USING BRIN ("occurredAt");
