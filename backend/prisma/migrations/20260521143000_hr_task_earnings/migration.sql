DO $$ BEGIN
  CREATE TYPE "HrTaskEventType" AS ENUM (
    'ORDER_CREATED',
    'ORDER_CONFIRMED',
    'ORDER_DELIVERED',
    'ORDER_SHIPPED',
    'ORDER_PACKED'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "HrTaskEarningStatus" AS ENUM ('PENDING', 'PAID', 'VOID');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "HrTaskRule" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "roleId" TEXT NOT NULL,
  "hrTaskId" TEXT NOT NULL,
  "eventType" "HrTaskEventType" NOT NULL,
  "priceTnd" DECIMAL(12,3) NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "HrTaskRule_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "HrTaskEarning" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "roleId" TEXT NOT NULL,
  "hrTaskId" TEXT NOT NULL,
  "hrTaskRuleId" TEXT NOT NULL,
  "universalOrderId" TEXT NOT NULL,
  "eventType" "HrTaskEventType" NOT NULL,
  "amountTnd" DECIMAL(12,3) NOT NULL,
  "status" "HrTaskEarningStatus" NOT NULL DEFAULT 'PENDING',
  "earnedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "paidAt" TIMESTAMP(3),
  "voidedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "HrTaskEarning_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "HrTaskRule_tenantId_roleId_hrTaskId_eventType_key"
  ON "HrTaskRule"("tenantId", "roleId", "hrTaskId", "eventType");
CREATE INDEX IF NOT EXISTS "HrTaskRule_tenantId_idx" ON "HrTaskRule"("tenantId");
CREATE INDEX IF NOT EXISTS "HrTaskRule_tenantId_eventType_isActive_idx" ON "HrTaskRule"("tenantId", "eventType", "isActive");
CREATE INDEX IF NOT EXISTS "HrTaskRule_roleId_idx" ON "HrTaskRule"("roleId");
CREATE INDEX IF NOT EXISTS "HrTaskRule_hrTaskId_idx" ON "HrTaskRule"("hrTaskId");

CREATE UNIQUE INDEX IF NOT EXISTS "HrTaskEarning_hrTaskRuleId_universalOrderId_userId_eventType_key"
  ON "HrTaskEarning"("hrTaskRuleId", "universalOrderId", "userId", "eventType");
CREATE INDEX IF NOT EXISTS "HrTaskEarning_tenantId_idx" ON "HrTaskEarning"("tenantId");
CREATE INDEX IF NOT EXISTS "HrTaskEarning_tenantId_earnedAt_idx" ON "HrTaskEarning"("tenantId", "earnedAt");
CREATE INDEX IF NOT EXISTS "HrTaskEarning_userId_earnedAt_idx" ON "HrTaskEarning"("userId", "earnedAt");
CREATE INDEX IF NOT EXISTS "HrTaskEarning_universalOrderId_idx" ON "HrTaskEarning"("universalOrderId");
CREATE INDEX IF NOT EXISTS "HrTaskEarning_status_idx" ON "HrTaskEarning"("status");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'HrTaskRule_tenantId_fkey') THEN
    ALTER TABLE "HrTaskRule" ADD CONSTRAINT "HrTaskRule_tenantId_fkey"
      FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'HrTaskRule_roleId_fkey') THEN
    ALTER TABLE "HrTaskRule" ADD CONSTRAINT "HrTaskRule_roleId_fkey"
      FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'HrTaskRule_hrTaskId_fkey') THEN
    ALTER TABLE "HrTaskRule" ADD CONSTRAINT "HrTaskRule_hrTaskId_fkey"
      FOREIGN KEY ("hrTaskId") REFERENCES "HrTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'HrTaskEarning_tenantId_fkey') THEN
    ALTER TABLE "HrTaskEarning" ADD CONSTRAINT "HrTaskEarning_tenantId_fkey"
      FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'HrTaskEarning_userId_fkey') THEN
    ALTER TABLE "HrTaskEarning" ADD CONSTRAINT "HrTaskEarning_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'HrTaskEarning_roleId_fkey') THEN
    ALTER TABLE "HrTaskEarning" ADD CONSTRAINT "HrTaskEarning_roleId_fkey"
      FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'HrTaskEarning_hrTaskId_fkey') THEN
    ALTER TABLE "HrTaskEarning" ADD CONSTRAINT "HrTaskEarning_hrTaskId_fkey"
      FOREIGN KEY ("hrTaskId") REFERENCES "HrTask"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'HrTaskEarning_hrTaskRuleId_fkey') THEN
    ALTER TABLE "HrTaskEarning" ADD CONSTRAINT "HrTaskEarning_hrTaskRuleId_fkey"
      FOREIGN KEY ("hrTaskRuleId") REFERENCES "HrTaskRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'HrTaskEarning_universalOrderId_fkey') THEN
    ALTER TABLE "HrTaskEarning" ADD CONSTRAINT "HrTaskEarning_universalOrderId_fkey"
      FOREIGN KEY ("universalOrderId") REFERENCES "UniversalOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
