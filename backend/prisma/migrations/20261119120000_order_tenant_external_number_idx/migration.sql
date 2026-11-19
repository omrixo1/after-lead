-- Additive. Étiquetage scan lookup: tenantId + externalNumber (bordereau / #M / #1001).
-- trackingNumber already indexed via Order_tenantId_trackingNumber_idx.
-- Do NOT apply from local against Supabase until approved.

CREATE INDEX IF NOT EXISTS "Order_tenantId_externalNumber_idx"
  ON "Order" ("tenantId", "externalNumber");
