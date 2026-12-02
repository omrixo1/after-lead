-- Pin active workspace to the auth session (not User.tenantId mid-session).
-- User.tenantId remains the default for the NEXT login only.
ALTER TABLE "AuthSession" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;

CREATE INDEX IF NOT EXISTS "AuthSession_tenantId_idx" ON "AuthSession"("tenantId");

ALTER TABLE "AuthSession" DROP CONSTRAINT IF EXISTS "AuthSession_tenantId_fkey";

ALTER TABLE "AuthSession"
  ADD CONSTRAINT "AuthSession_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
