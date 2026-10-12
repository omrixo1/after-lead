-- PlatformRole.ADMIN → PLATFORM_ADMIN
ALTER TYPE "PlatformRole" RENAME VALUE 'ADMIN' TO 'PLATFORM_ADMIN';

-- MembershipRole.ADMIN → TENANT_ADMIN
ALTER TYPE "MembershipRole" RENAME VALUE 'ADMIN' TO 'TENANT_ADMIN';

-- AdminLoginAttempt → PlatformLoginAttempt
ALTER TABLE IF EXISTS "AdminLoginAttempt" RENAME TO "PlatformLoginAttempt";

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'AdminLoginAttempt_pkey'
  ) THEN
    ALTER TABLE "PlatformLoginAttempt" RENAME CONSTRAINT "AdminLoginAttempt_pkey" TO "PlatformLoginAttempt_pkey";
  END IF;
END $$;

ALTER INDEX IF EXISTS "AdminLoginAttempt_email_createdAt_idx" RENAME TO "PlatformLoginAttempt_email_createdAt_idx";
ALTER INDEX IF EXISTS "AdminLoginAttempt_ip_createdAt_idx" RENAME TO "PlatformLoginAttempt_ip_createdAt_idx";
