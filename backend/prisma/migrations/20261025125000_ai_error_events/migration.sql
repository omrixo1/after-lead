-- AI error events for platform Monitoring

CREATE TABLE "AiErrorEvent" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "tenantId" TEXT,
    "userId" TEXT,
    "feature" TEXT NOT NULL DEFAULT 'assistant',
    "code" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "details" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiErrorEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AiErrorEvent_createdAt_idx" ON "AiErrorEvent"("createdAt");
CREATE INDEX "AiErrorEvent_code_createdAt_idx" ON "AiErrorEvent"("code", "createdAt");
CREATE INDEX "AiErrorEvent_tenantId_createdAt_idx" ON "AiErrorEvent"("tenantId", "createdAt");
CREATE INDEX "AiErrorEvent_requestId_idx" ON "AiErrorEvent"("requestId");
