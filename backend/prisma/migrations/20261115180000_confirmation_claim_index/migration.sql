-- Speeds confirmation claim: eligibility is status IN (PENDING, POSTPONED) + callbackAt due.
-- Additive only. Not applied until you OK (local Mac / deploy).

CREATE INDEX IF NOT EXISTS "Order_tenantId_status_callbackAt_createdAt_idx"
  ON "Order" ("tenantId", "status", "callbackAt", "createdAt");
