-- Additive only. Étiquetage queue: reserved parcels + awaiting-parcel lists.
-- Do NOT apply from local against Supabase until approved.

CREATE INDEX IF NOT EXISTS "WmsPrepackAllocation_tenant_status_wh_idx"
  ON "WmsPrepackAllocation" ("tenantId", "status", "warehouseId");

CREATE INDEX IF NOT EXISTS "Order_tenant_status_wh_carrier_idx"
  ON "Order" ("tenantId", "status", "warehouseId", "carrierAccountId");
