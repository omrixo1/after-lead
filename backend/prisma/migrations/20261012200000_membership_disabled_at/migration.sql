-- Source of truth for tenant access: Membership.disabledAt
ALTER TABLE "Membership" ADD COLUMN IF NOT EXISTS "disabledAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Membership_userId_disabledAt_idx" ON "Membership"("userId", "disabledAt");
