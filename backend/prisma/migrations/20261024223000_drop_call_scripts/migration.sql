-- Retrait complet des scripts d’appel / upsell (réglages + carte agent).
ALTER TABLE "TenantConfirmationSettings" DROP COLUMN IF EXISTS "callScript";
ALTER TABLE "TenantConfirmationSettings" DROP COLUMN IF EXISTS "callScriptsByConnection";
ALTER TABLE "TenantConfirmationSettings" DROP COLUMN IF EXISTS "upsellScriptEnabled";
ALTER TABLE "TenantConfirmationSettings" DROP COLUMN IF EXISTS "upsellScript";
