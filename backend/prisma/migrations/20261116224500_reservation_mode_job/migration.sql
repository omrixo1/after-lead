-- Additive. Tracks async SHELF ↔ PARCEL_ONLY switch progress per tenant.
ALTER TABLE "TenantInventorySettings"
  ADD COLUMN IF NOT EXISTS "reservationModeJob" JSONB;
