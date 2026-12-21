-- Kit component « gratuit » flag: cost counts toward kit COGS, the component
-- carries no share of kit revenue. Additive. Default false keeps existing kits unchanged.
-- DO NOT APPLY until explicitly approved.

ALTER TABLE "BundleComponent" ADD COLUMN IF NOT EXISTS "free" BOOLEAN NOT NULL DEFAULT false;
