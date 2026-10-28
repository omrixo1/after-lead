-- Vérification contenu obligatoire à l'enlèvement + horodatage sur le lot
ALTER TABLE "TenantShippingSettings"
  ADD COLUMN IF NOT EXISTS "lotsVerifyRequiredOnPickup" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "ShipmentLot"
  ADD COLUMN IF NOT EXISTS "contentsVerifiedAt" TIMESTAMP(3);
