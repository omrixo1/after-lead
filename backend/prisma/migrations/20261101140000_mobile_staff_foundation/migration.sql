-- Fondation app staff (device sessions, push, idempotency, offline, call meta).

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "mobilePinHash" TEXT;

ALTER TABLE "AuthSession" ADD COLUMN IF NOT EXISTS "clientKind" TEXT NOT NULL DEFAULT 'web';
ALTER TABLE "AuthSession" ADD COLUMN IF NOT EXISTS "deviceId" TEXT;
ALTER TABLE "AuthSession" ADD COLUMN IF NOT EXISTS "deviceModel" TEXT;
ALTER TABLE "AuthSession" ADD COLUMN IF NOT EXISTS "appVersion" TEXT;
ALTER TABLE "AuthSession" ADD COLUMN IF NOT EXISTS "lastSeenAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "AuthSession_userId_deviceId_idx" ON "AuthSession"("userId", "deviceId");
CREATE INDEX IF NOT EXISTS "AuthSession_clientKind_revokedAt_idx" ON "AuthSession"("clientKind", "revokedAt");

CREATE TABLE IF NOT EXISTS "DevicePushToken" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "sessionId" TEXT,
  "token" TEXT NOT NULL,
  "platform" TEXT NOT NULL DEFAULT 'android',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DevicePushToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "DevicePushToken_userId_token_key" ON "DevicePushToken"("userId", "token");
CREATE INDEX IF NOT EXISTS "DevicePushToken_userId_idx" ON "DevicePushToken"("userId");

ALTER TABLE "DevicePushToken"
  DROP CONSTRAINT IF EXISTS "DevicePushToken_userId_fkey";
ALTER TABLE "DevicePushToken"
  ADD CONSTRAINT "DevicePushToken_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "DevicePushToken"
  DROP CONSTRAINT IF EXISTS "DevicePushToken_sessionId_fkey";
ALTER TABLE "DevicePushToken"
  ADD CONSTRAINT "DevicePushToken_sessionId_fkey"
  FOREIGN KEY ("sessionId") REFERENCES "AuthSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "ApiIdempotencyRecord" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "method" TEXT NOT NULL,
  "path" TEXT NOT NULL,
  "requestHash" TEXT,
  "statusCode" INTEGER NOT NULL,
  "responseJson" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ApiIdempotencyRecord_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ApiIdempotencyRecord_tenantId_userId_key_key"
  ON "ApiIdempotencyRecord"("tenantId", "userId", "key");
CREATE INDEX IF NOT EXISTS "ApiIdempotencyRecord_expiresAt_idx" ON "ApiIdempotencyRecord"("expiresAt");

ALTER TABLE "ApiIdempotencyRecord"
  DROP CONSTRAINT IF EXISTS "ApiIdempotencyRecord_userId_fkey";
ALTER TABLE "ApiIdempotencyRecord"
  ADD CONSTRAINT "ApiIdempotencyRecord_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "OfflineMutationReceipt" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "clientTimestamp" TIMESTAMP(3) NOT NULL,
  "endpoint" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "conflictReason" TEXT,
  "responseJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OfflineMutationReceipt_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "OfflineMutationReceipt_tenantId_userId_clientId_key"
  ON "OfflineMutationReceipt"("tenantId", "userId", "clientId");
CREATE INDEX IF NOT EXISTS "OfflineMutationReceipt_tenantId_userId_createdAt_idx"
  ON "OfflineMutationReceipt"("tenantId", "userId", "createdAt");

ALTER TABLE "OfflineMutationReceipt"
  DROP CONSTRAINT IF EXISTS "OfflineMutationReceipt_userId_fkey";
ALTER TABLE "OfflineMutationReceipt"
  ADD CONSTRAINT "OfflineMutationReceipt_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "ConfirmationCallMeta" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "attemptId" TEXT,
  "startedAt" TIMESTAMP(3),
  "endedAt" TIMESTAMP(3),
  "durationMs" INTEGER,
  "dialedNumberHash" TEXT,
  "outcome" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ConfirmationCallMeta_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ConfirmationCallMeta_tenantId_orderId_idx"
  ON "ConfirmationCallMeta"("tenantId", "orderId");
CREATE INDEX IF NOT EXISTS "ConfirmationCallMeta_tenantId_userId_createdAt_idx"
  ON "ConfirmationCallMeta"("tenantId", "userId", "createdAt");
CREATE INDEX IF NOT EXISTS "ConfirmationCallMeta_attemptId_idx"
  ON "ConfirmationCallMeta"("attemptId");

ALTER TABLE "ConfirmationCallMeta"
  DROP CONSTRAINT IF EXISTS "ConfirmationCallMeta_userId_fkey";
ALTER TABLE "ConfirmationCallMeta"
  ADD CONSTRAINT "ConfirmationCallMeta_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
