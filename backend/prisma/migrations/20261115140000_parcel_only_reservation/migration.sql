-- Parcel-only reservation (workspace setting). Additive only — no data backfill.
-- Backfill runs per-tenant when switching Réglages → Mode de réservation → Colis prêts.

-- 1) New order status: Attente colis
ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'AWAITING_PARCEL';

-- 2) Reservation mode on inventory settings (default = classic shelf)
DO $$ BEGIN
  CREATE TYPE "ReservationMode" AS ENUM ('SHELF', 'PARCEL_ONLY');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "TenantInventorySettings"
  ADD COLUMN IF NOT EXISTS "reservationMode" "ReservationMode" NOT NULL DEFAULT 'SHELF';

-- 3) Wait metadata for Attente colis UI
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "parcelWaitJson" JSONB;

-- 4) Multi-parcel allocations: drop single-live-per-order unique
DROP INDEX IF EXISTS "WmsPrepackAllocation_order_live_uidx";

CREATE INDEX IF NOT EXISTS "WmsPrepackAllocation_warehouseId_templateId_status_idx"
  ON "WmsPrepackAllocation" ("warehouseId", "templateId", "status");
