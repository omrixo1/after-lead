-- The label shows « T.HT | TVA | T.TTC » only for workspaces that say they are VAT-registered: off for new workspaces.
-- Default of future rows only: existing settings are untouched.
ALTER TABLE "TenantShippingSettings" ALTER COLUMN "showHtVat" SET DEFAULT false;
