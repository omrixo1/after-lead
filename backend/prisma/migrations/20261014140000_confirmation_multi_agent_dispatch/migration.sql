-- Multi-agent confirmation: lock kinds, phone lock, presence, dispatch rules

CREATE TYPE "ConfirmationLockKind" AS ENUM ('CURRENT', 'PREFETCH', 'SIBLING');
CREATE TYPE "AgentPresenceStatus" AS ENUM ('ONLINE', 'PAUSE', 'OFFLINE');
CREATE TYPE "DispatchTargetType" AS ENUM ('AGENT', 'TEAM', 'POOL');

ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "manualPriority" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS "Order_tenantId_manualPriority_idx" ON "Order"("tenantId", "manualPriority");

ALTER TABLE "ConfirmationLock"
  ADD COLUMN IF NOT EXISTS "kind" "ConfirmationLockKind" NOT NULL DEFAULT 'CURRENT',
  ADD COLUMN IF NOT EXISTS "phoneNormalized" TEXT;

CREATE INDEX IF NOT EXISTS "ConfirmationLock_agentUserId_kind_idx" ON "ConfirmationLock"("agentUserId", "kind");
CREATE INDEX IF NOT EXISTS "ConfirmationLock_tenantId_phoneNormalized_idx" ON "ConfirmationLock"("tenantId", "phoneNormalized");

-- One CURRENT and one PREFETCH lock per agent
CREATE UNIQUE INDEX IF NOT EXISTS "ConfirmationLock_agent_current_uidx"
  ON "ConfirmationLock"("agentUserId") WHERE "kind" = 'CURRENT';
CREATE UNIQUE INDEX IF NOT EXISTS "ConfirmationLock_agent_prefetch_uidx"
  ON "ConfirmationLock"("agentUserId") WHERE "kind" = 'PREFETCH';

CREATE TABLE IF NOT EXISTS "ConfirmationPhoneLock" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "phoneNormalized" TEXT NOT NULL,
  "agentUserId" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ConfirmationPhoneLock_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ConfirmationPhoneLock_tenantId_phoneNormalized_key"
  ON "ConfirmationPhoneLock"("tenantId", "phoneNormalized");
CREATE INDEX IF NOT EXISTS "ConfirmationPhoneLock_expiresAt_idx" ON "ConfirmationPhoneLock"("expiresAt");
CREATE INDEX IF NOT EXISTS "ConfirmationPhoneLock_agentUserId_idx" ON "ConfirmationPhoneLock"("agentUserId");

ALTER TABLE "ConfirmationPhoneLock"
  DROP CONSTRAINT IF EXISTS "ConfirmationPhoneLock_tenantId_fkey";
ALTER TABLE "ConfirmationPhoneLock"
  ADD CONSTRAINT "ConfirmationPhoneLock_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "AgentPresence" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "status" "AgentPresenceStatus" NOT NULL DEFAULT 'OFFLINE',
  "pauseReason" TEXT,
  "since" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AgentPresence_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AgentPresence_tenantId_userId_key" ON "AgentPresence"("tenantId", "userId");
CREATE INDEX IF NOT EXISTS "AgentPresence_tenantId_status_idx" ON "AgentPresence"("tenantId", "status");

ALTER TABLE "AgentPresence"
  DROP CONSTRAINT IF EXISTS "AgentPresence_tenantId_fkey";
ALTER TABLE "AgentPresence"
  ADD CONSTRAINT "AgentPresence_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "AgentStatusLog" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "status" "AgentPresenceStatus" NOT NULL,
  "pauseReason" TEXT,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3),
  CONSTRAINT "AgentStatusLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "AgentStatusLog_tenantId_userId_startedAt_idx"
  ON "AgentStatusLog"("tenantId", "userId", "startedAt");
CREATE INDEX IF NOT EXISTS "AgentStatusLog_tenantId_startedAt_idx"
  ON "AgentStatusLog"("tenantId", "startedAt");

ALTER TABLE "AgentStatusLog"
  DROP CONSTRAINT IF EXISTS "AgentStatusLog_tenantId_fkey";
ALTER TABLE "AgentStatusLog"
  ADD CONSTRAINT "AgentStatusLog_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "AgentTeam" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AgentTeam_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "AgentTeam_tenantId_idx" ON "AgentTeam"("tenantId");
ALTER TABLE "AgentTeam"
  DROP CONSTRAINT IF EXISTS "AgentTeam_tenantId_fkey";
ALTER TABLE "AgentTeam"
  ADD CONSTRAINT "AgentTeam_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "AgentTeamMember" (
  "id" TEXT NOT NULL,
  "teamId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  CONSTRAINT "AgentTeamMember_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "AgentTeamMember_teamId_userId_key" ON "AgentTeamMember"("teamId", "userId");
CREATE INDEX IF NOT EXISTS "AgentTeamMember_userId_idx" ON "AgentTeamMember"("userId");
ALTER TABLE "AgentTeamMember"
  DROP CONSTRAINT IF EXISTS "AgentTeamMember_teamId_fkey";
ALTER TABLE "AgentTeamMember"
  ADD CONSTRAINT "AgentTeamMember_teamId_fkey"
  FOREIGN KEY ("teamId") REFERENCES "AgentTeam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "DispatchRule" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "conditions" JSONB NOT NULL DEFAULT '{}',
  "targetType" "DispatchTargetType" NOT NULL DEFAULT 'POOL',
  "targetId" TEXT,
  "teamId" TEXT,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DispatchRule_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "DispatchRule_tenantId_sortOrder_idx" ON "DispatchRule"("tenantId", "sortOrder");
ALTER TABLE "DispatchRule"
  DROP CONSTRAINT IF EXISTS "DispatchRule_tenantId_fkey";
ALTER TABLE "DispatchRule"
  ADD CONSTRAINT "DispatchRule_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DispatchRule"
  DROP CONSTRAINT IF EXISTS "DispatchRule_teamId_fkey";
ALTER TABLE "DispatchRule"
  ADD CONSTRAINT "DispatchRule_teamId_fkey"
  FOREIGN KEY ("teamId") REFERENCES "AgentTeam"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ConfirmationAttempt" ADD COLUMN IF NOT EXISTS "handleTimeMs" INTEGER;

ALTER TABLE "TenantConfirmationSettings"
  ADD COLUMN IF NOT EXISTS "dispatchMode" TEXT NOT NULL DEFAULT 'SHARED_POOL',
  ADD COLUMN IF NOT EXISTS "callbackStickiness" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "maxPerHour" INTEGER,
  ADD COLUMN IF NOT EXISTS "priorityWeights" JSONB NOT NULL DEFAULT '{"callback":100,"sla":80,"amount":10,"attempts":20,"freshness":15,"store":5,"manual":200}',
  ADD COLUMN IF NOT EXISTS "callScript" TEXT,
  ADD COLUMN IF NOT EXISTS "callScriptsByConnection" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "storePriority" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "slaHours" INTEGER NOT NULL DEFAULT 24;
