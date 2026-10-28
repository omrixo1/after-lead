-- Limite optionnelle de capacité par lot (null = illimité)
ALTER TABLE "TenantShippingSettings"
  ADD COLUMN IF NOT EXISTS "lotsCapacityLimited" BOOLEAN NOT NULL DEFAULT true;

-- Les tenants existants gardent leur capacité actuelle avec la limite ON (DEFAULT true).
-- Les lots existants gardent leur valeur ; on autorise NULL pour les nouveaux lots illimités.
ALTER TABLE "ShipmentLot" ALTER COLUMN "capacity" DROP NOT NULL;
ALTER TABLE "ShipmentLot" ALTER COLUMN "capacity" DROP DEFAULT;
