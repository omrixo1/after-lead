-- Additive: kit assembly instructions on a handout (« À monter : N × Pack 2 »).
-- Components stay on WmsHandoutLine; this JSON is [{ "templateId": "...", "parcels": N }, ...].

ALTER TABLE "WmsHandout" ADD COLUMN IF NOT EXISTS "packPlanMixed" JSONB;
