CREATE TABLE IF NOT EXISTS "DeliveryFailureReason" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "label" VARCHAR(200) NOT NULL,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DeliveryFailureReason_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'DeliveryFailureReason_tenantId_fkey'
  ) THEN
    ALTER TABLE "DeliveryFailureReason"
      ADD CONSTRAINT "DeliveryFailureReason_tenantId_fkey"
      FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "DeliveryFailureReason_tenantId_label_key"
  ON "DeliveryFailureReason"("tenantId", "label");
CREATE INDEX IF NOT EXISTS "DeliveryFailureReason_tenantId_idx"
  ON "DeliveryFailureReason"("tenantId");
CREATE INDEX IF NOT EXISTS "DeliveryFailureReason_updatedAt_idx"
  ON "DeliveryFailureReason"("updatedAt");

INSERT INTO "DeliveryFailureReason" ("id", "tenantId", "label", "createdAt", "updatedAt")
SELECT
  concat('dfr_', substr(md5(t."id" || reason.label), 1, 20)),
  t."id",
  reason.label,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Tenant" t
CROSS JOIN (
  VALUES
    ('Injoignable'),
    ('Client a changé d''avis'),
    ('Produit non conforme'),
    ('Client non sérieux'),
    ('Client ne répond pas à la date prévue de livraison')
) AS reason(label)
ON CONFLICT ("tenantId", "label") DO NOTHING;
