-- Priorisation des agents : réglages (JSON sur les réglages confirmation)
-- + table des scores agents courants (recalcul nocturne et à la demande).

ALTER TABLE "TenantConfirmationSettings"
  ADD COLUMN IF NOT EXISTS "agentPriority" JSONB NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS "AgentScore" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "windowDays" INTEGER NOT NULL DEFAULT 30,
  "handled" INTEGER NOT NULL DEFAULT 0,
  "confirmed" INTEGER NOT NULL DEFAULT 0,
  "deliveredDenominator" INTEGER NOT NULL DEFAULT 0,
  "delivered" INTEGER NOT NULL DEFAULT 0,
  "avgHandleMs" DOUBLE PRECISION,
  "callbacksDue" INTEGER NOT NULL DEFAULT 0,
  "callbacksOnTime" INTEGER NOT NULL DEFAULT 0,
  "confirmRate" DOUBLE PRECISION,
  "deliveryRate" DOUBLE PRECISION,
  "score" DOUBLE PRECISION,
  "trend" DOUBLE PRECISION,
  "tier" TEXT NOT NULL DEFAULT 'N',
  "pinnedTier" TEXT,
  "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AgentScore_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AgentScore_tenantId_userId_key"
  ON "AgentScore"("tenantId", "userId");

CREATE INDEX IF NOT EXISTS "AgentScore_tenantId_tier_idx"
  ON "AgentScore"("tenantId", "tier");
