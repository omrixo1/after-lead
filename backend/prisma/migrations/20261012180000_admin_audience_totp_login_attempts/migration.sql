-- Audience des sessions (app marchand vs admin plateforme)
CREATE TYPE "AuthTokenAudience" AS ENUM ('APP', 'ADMIN');

ALTER TABLE "AuthSession"
  ADD COLUMN IF NOT EXISTS "audience" "AuthTokenAudience" NOT NULL DEFAULT 'APP';

CREATE INDEX IF NOT EXISTS "AuthSession_audience_idx" ON "AuthSession"("audience");

-- TOTP 2FA (préparé, activation ultérieure)
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "totpSecretEnc" TEXT,
  ADD COLUMN IF NOT EXISTS "totpEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "totpVerifiedAt" TIMESTAMP(3);

-- Tentatives de login admin (rate-limit / lockout)
CREATE TABLE IF NOT EXISTS "AdminLoginAttempt" (
  "id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "ip" TEXT,
  "success" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdminLoginAttempt_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "AdminLoginAttempt_email_createdAt_idx" ON "AdminLoginAttempt"("email", "createdAt");
CREATE INDEX IF NOT EXISTS "AdminLoginAttempt_ip_createdAt_idx" ON "AdminLoginAttempt"("ip", "createdAt");
