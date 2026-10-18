-- Flux livraison unique (Entrepôt) : plus de mode Simple / Entrepôt.
ALTER TABLE "TenantShippingSettings" DROP COLUMN IF EXISTS "mode";
DROP TYPE IF EXISTS "ShippingMode";
