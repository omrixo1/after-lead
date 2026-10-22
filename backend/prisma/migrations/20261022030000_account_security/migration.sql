-- Mon compte / Sécurité / Notifications : avatar, poste, changement
-- d’e-mail vérifié, codes de secours 2FA, historique de connexion.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "avatarData" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "jobTitle" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "pendingEmail" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailChangeTokenHash" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailChangeExpiresAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "totpBackupCodes" JSONB;
ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "requireTwoFactorForAdmins" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "UserPreference" ADD COLUMN IF NOT EXISTS "notifications" JSONB;

CREATE TABLE IF NOT EXISTS "LoginHistory" (
  "id" TEXT NOT NULL,
  "userId" TEXT,
  "email" TEXT NOT NULL,
  "success" BOOLEAN NOT NULL DEFAULT false,
  "suspicious" BOOLEAN NOT NULL DEFAULT false,
  "ip" TEXT,
  "userAgent" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LoginHistory_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "LoginHistory_userId_createdAt_idx" ON "LoginHistory"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "LoginHistory_email_createdAt_idx" ON "LoginHistory"("email", "createdAt");
