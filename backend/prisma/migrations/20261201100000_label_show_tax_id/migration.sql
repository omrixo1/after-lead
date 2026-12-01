-- Shipping label: the matricule fiscal (MF) is hidden from the Expéditeur block unless the workspace turns it on.
-- Additive only. IF NOT EXISTS: the column may already have been added by hand before this migration is deployed.
ALTER TABLE "TenantShippingSettings" ADD COLUMN IF NOT EXISTS "showTaxIdOnLabel" BOOLEAN NOT NULL DEFAULT false;
