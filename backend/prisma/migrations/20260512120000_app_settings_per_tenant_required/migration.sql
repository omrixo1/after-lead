-- Per-tenant AppSettings: backfill from legacy global row, enforce NOT NULL + unique tenantId.

INSERT INTO "AppSettings" (
  "id",
  "tenantId",
  "codMaxCallAttempts",
  "codEnabledMarkStatuses",
  "codDisqualificationReasonSlugs",
  "codPurchaseReasons",
  "codManualOrderSources",
  "shopifyClientId",
  "shopifyClientSecret",
  "fulfillmentActiveModes",
  "fulfillmentCenterPartner",
  "fulfillmentCenterConfirmationMode",
  "deliveryCompanyPartner",
  "developerApiCredentials",
  "updatedAt"
)
SELECT
  gen_random_uuid()::text,
  t."id",
  s."codMaxCallAttempts",
  s."codEnabledMarkStatuses",
  s."codDisqualificationReasonSlugs",
  s."codPurchaseReasons",
  s."codManualOrderSources",
  s."shopifyClientId",
  s."shopifyClientSecret",
  s."fulfillmentActiveModes",
  s."fulfillmentCenterPartner",
  s."fulfillmentCenterConfirmationMode",
  s."deliveryCompanyPartner",
  s."developerApiCredentials",
  CURRENT_TIMESTAMP
FROM "Tenant" t
CROSS JOIN LATERAL (
  SELECT *
  FROM "AppSettings"
  WHERE "id" = 'default'
  LIMIT 1
) s
WHERE NOT EXISTS (
  SELECT 1 FROM "AppSettings" a WHERE a."tenantId" = t."id"
);

INSERT INTO "AppSettings" (
  "id",
  "tenantId",
  "codMaxCallAttempts",
  "codEnabledMarkStatuses",
  "codDisqualificationReasonSlugs",
  "codPurchaseReasons",
  "codManualOrderSources",
  "fulfillmentActiveModes",
  "developerApiCredentials",
  "updatedAt"
)
SELECT
  gen_random_uuid()::text,
  t."id",
  5,
  '["called","callback_scheduled","unreachable","busy","wrong_number","other","disqualified","duplicate"]'::jsonb,
  '["contre_indication","commande_test","client_annule_commande","produit_hors_stock","client_non_serieux","client_change_davis","produit_non_conforme","tentatives_appel_max"]'::jsonb,
  '[]'::jsonb,
  '["Instagram","Facebook","WhatsApp","TikTok","Téléphone"]'::jsonb,
  '["LIVRAISON_EXTERNE"]'::jsonb,
  '[]'::jsonb,
  CURRENT_TIMESTAMP
FROM "Tenant" t
WHERE NOT EXISTS (
  SELECT 1 FROM "AppSettings" a WHERE a."tenantId" = t."id"
);

DELETE FROM "AppSettings" WHERE "tenantId" IS NULL OR "id" = 'default';

ALTER TABLE "AppSettings" ALTER COLUMN "id" DROP DEFAULT;

ALTER TABLE "AppSettings" ALTER COLUMN "tenantId" SET NOT NULL;

ALTER TABLE "AppSettings" DROP CONSTRAINT IF EXISTS "AppSettings_tenantId_fkey";

ALTER TABLE "AppSettings" ADD CONSTRAINT "AppSettings_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS "AppSettings_tenantId_key" ON "AppSettings"("tenantId");
