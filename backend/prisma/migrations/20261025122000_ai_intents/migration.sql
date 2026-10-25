-- AI fast-path intents: overrides, stats, hits, unmatched

CREATE TABLE "AiIntentOverride" (
    "id" TEXT NOT NULL,
    "intentId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "patterns" JSONB,
    "answer" JSONB,
    "template" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiIntentOverride_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AiIntentOverride_intentId_key" ON "AiIntentOverride"("intentId");

CREATE TABLE "AiIntentStat" (
    "id" TEXT NOT NULL,
    "intentId" TEXT NOT NULL,
    "dayKey" TEXT NOT NULL,
    "hits" INTEGER NOT NULL DEFAULT 0,
    "denied" INTEGER NOT NULL DEFAULT 0,
    "thumbsUp" INTEGER NOT NULL DEFAULT 0,
    "thumbsDown" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiIntentStat_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AiIntentStat_intentId_dayKey_key" ON "AiIntentStat"("intentId", "dayKey");
CREATE INDEX "AiIntentStat_dayKey_idx" ON "AiIntentStat"("dayKey");

CREATE TABLE "AiIntentHit" (
    "id" TEXT NOT NULL,
    "messageId" TEXT,
    "intentId" TEXT,
    "kind" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "queryNorm" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiIntentHit_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AiIntentHit_messageId_key" ON "AiIntentHit"("messageId");
CREATE INDEX "AiIntentHit_intentId_createdAt_idx" ON "AiIntentHit"("intentId", "createdAt");
CREATE INDEX "AiIntentHit_kind_createdAt_idx" ON "AiIntentHit"("kind", "createdAt");

CREATE TABLE "AiUnmatchedQuery" (
    "id" TEXT NOT NULL,
    "normalized" TEXT NOT NULL,
    "sampleText" TEXT NOT NULL,
    "hitCount" INTEGER NOT NULL DEFAULT 1,
    "locale" TEXT,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiUnmatchedQuery_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AiUnmatchedQuery_normalized_key" ON "AiUnmatchedQuery"("normalized");
CREATE INDEX "AiUnmatchedQuery_hitCount_lastSeenAt_idx" ON "AiUnmatchedQuery"("hitCount", "lastSeenAt");
