-- Intigo (transporteur TN) : réglages par compte carrier, frais de livraison
-- et délégation déduite sur la commande, table des régions du transporteur.
-- Idempotent (IF NOT EXISTS) pour application manuelle sûre.

ALTER TABLE "CarrierAccount" ADD COLUMN IF NOT EXISTS "settingsJson" JSONB;

ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "deliveryFee" DECIMAL(12,3);
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "carrierDistrictFallback" TEXT;

CREATE TABLE IF NOT EXISTS "CarrierRegion" (
    "id" TEXT NOT NULL,
    "carrierKey" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "externalId" INTEGER NOT NULL,
    "parentExternalId" INTEGER,
    "name" TEXT NOT NULL,
    "nameAr" TEXT,
    "matchedGov" TEXT,
    "matchedDelegation" TEXT,
    "matchKind" TEXT NOT NULL DEFAULT 'unmatched',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CarrierRegion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "CarrierRegion_carrierKey_level_externalId_key" ON "CarrierRegion"("carrierKey", "level", "externalId");
CREATE INDEX IF NOT EXISTS "CarrierRegion_carrierKey_level_matchKind_idx" ON "CarrierRegion"("carrierKey", "level", "matchKind");
CREATE INDEX IF NOT EXISTS "CarrierRegion_carrierKey_parentExternalId_idx" ON "CarrierRegion"("carrierKey", "parentExternalId");
