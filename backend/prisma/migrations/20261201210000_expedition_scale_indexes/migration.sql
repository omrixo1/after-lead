-- Expédition scale: aggregate counts by lot / late sends (additive only).
-- Show SQL to owner before push — GitHub deploy runs migrate deploy.

CREATE INDEX IF NOT EXISTS "Order_tenantId_lotId_status_idx"
  ON "Order" ("tenantId", "lotId", "status");

CREATE INDEX IF NOT EXISTS "Order_tenantId_status_shipmentSyncedAt_idx"
  ON "Order" ("tenantId", "status", "shipmentSyncedAt");
