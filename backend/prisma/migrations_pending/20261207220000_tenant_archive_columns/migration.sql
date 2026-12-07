-- Workspace archive state as real columns (merge script).
-- Additive only. Backfills from appearanceDefaults JSON when present.
-- DO NOT APPLY until explicitly approved.

ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "archivedAt" TIMESTAMP(3);
ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "mergedIntoTenantId" TEXT;
ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "mergedIntoSlug" TEXT;

UPDATE "Tenant"
SET
  "archivedAt" = CASE
    WHEN NULLIF(BTRIM(COALESCE("appearanceDefaults"->>'archivedAt', '')), '') IS NOT NULL
      THEN ("appearanceDefaults"->>'archivedAt')::timestamptz
    ELSE NULL
  END,
  "mergedIntoTenantId" = NULLIF(BTRIM(COALESCE("appearanceDefaults"->>'mergedIntoTenantId', '')), ''),
  "mergedIntoSlug" = NULLIF(BTRIM(COALESCE("appearanceDefaults"->>'mergedIntoSlug', '')), '')
WHERE "appearanceDefaults" IS NOT NULL
  AND NULLIF(BTRIM(COALESCE("appearanceDefaults"->>'archivedAt', '')), '') IS NOT NULL
  AND "archivedAt" IS NULL;

CREATE INDEX IF NOT EXISTS "Tenant_archivedAt_idx" ON "Tenant" ("archivedAt");
