-- Additive: language of printed documents (labels, manifests, picking lists, lot labels, receipts).
ALTER TABLE "TenantCompany" ADD COLUMN IF NOT EXISTS "documentLocale" TEXT NOT NULL DEFAULT 'fr';
