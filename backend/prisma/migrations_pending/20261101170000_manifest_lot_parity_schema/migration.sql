-- =============================================================================
-- ADDITIVE SCHEMA ONLY: ShippingManifest lot-parity (enum + columns + indexes).
-- DO NOT APPLY until reviewed. No DROP / no RENAME of existing lot tables.
-- Split from data copy: PG cannot safely use a new enum value in the same
-- transaction that adds it — run 20261101170001_copy_lots_into_manifests after.
-- =============================================================================

-- 1) Extend ShippingManifestStatus (Draft = OPEN in app layer).
ALTER TYPE "ShippingManifestStatus" ADD VALUE IF NOT EXISTS 'HANDED_OVER';
ALTER TYPE "ShippingManifestStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';

-- 2) Lot-parity columns on ShippingManifest (nullable / defaults — additive).
ALTER TABLE "ShippingManifest"
  ADD COLUMN IF NOT EXISTS "capacity" INTEGER,
  ADD COLUMN IF NOT EXISTS "boxCount" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "governorate" TEXT,
  ADD COLUMN IF NOT EXISTS "createdById" TEXT,
  ADD COLUMN IF NOT EXISTS "handedOverAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "contentsVerifiedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "labelNeedsReprintAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "sourceLotId" TEXT;

-- Unique link back to source lot (one manifest copy per lot).
CREATE UNIQUE INDEX IF NOT EXISTS "ShippingManifest_sourceLotId_key"
  ON "ShippingManifest" ("sourceLotId");

CREATE INDEX IF NOT EXISTS "ShippingManifest_tenantId_sourceLotId_idx"
  ON "ShippingManifest" ("tenantId", "sourceLotId");
