-- Nouveaux tenants : lots activés par défaut (opt-out).
-- Les lignes existantes de TenantShippingSettings ne sont pas modifiées.
ALTER TABLE "TenantShippingSettings"
  ALTER COLUMN "lotsEnabled" SET DEFAULT true;
