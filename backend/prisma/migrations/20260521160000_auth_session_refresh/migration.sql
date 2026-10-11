ALTER TABLE "AuthSession" ADD COLUMN IF NOT EXISTS "refreshTokenHash" TEXT;
ALTER TABLE "AuthSession" ADD COLUMN IF NOT EXISTS "revokedAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "AuthSession_refreshTokenHash_idx" ON "AuthSession"("refreshTokenHash");
