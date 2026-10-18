-- TenantCompany + warehouse useAsSender + manifest courierLabel
-- Migrate sender/VAT from shipping settings; map internal carrier → sans transporteur

CREATE TABLE IF NOT EXISTS "TenantCompany" (
    "tenantId" TEXT NOT NULL,
    "legalName" TEXT,
    "tradeName" TEXT,
    "logo" TEXT,
    "taxId" TEXT,
    "rne" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "website" TEXT,
    "address" TEXT,
    "city" TEXT,
    "governorate" TEXT,
    "postalCode" TEXT,
    "vatRate" DECIMAL(5,2) NOT NULL DEFAULT 19,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantCompany_pkey" PRIMARY KEY ("tenantId")
);

ALTER TABLE "TenantCompany"
  ADD CONSTRAINT "TenantCompany_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Warehouse"
  ADD COLUMN IF NOT EXISTS "useAsSender" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "ShippingManifest"
  ADD COLUMN IF NOT EXISTS "courierLabel" TEXT;

-- Backfill company from shipping sender + VAT
INSERT INTO "TenantCompany" (
  "tenantId", "tradeName", "phone", "address", "city", "governorate", "taxId", "vatRate", "updatedAt"
)
SELECT
  s."tenantId",
  NULLIF(TRIM(s."senderName"), ''),
  NULLIF(TRIM(s."senderPhone"), ''),
  NULLIF(TRIM(s."senderAddress"), ''),
  NULLIF(TRIM(s."senderCity"), ''),
  NULLIF(TRIM(s."senderGov"), ''),
  NULLIF(TRIM(s."senderMf"), ''),
  COALESCE(s."vatRate", 19),
  NOW()
FROM "TenantShippingSettings" s
ON CONFLICT ("tenantId") DO NOTHING;

-- Existing internal shipments → Sans transporteur (keep tracking numbers)
UPDATE "Order"
SET "carrier" = 'none',
    "carrierAccountId" = NULL
WHERE "carrier" = 'internal';

-- Deactivate internal carrier accounts (feature off by default)
UPDATE "CarrierAccount"
SET "active" = false,
    "isDefault" = false
WHERE "carrierKey" = 'internal';

UPDATE "TenantShippingSettings" tss
SET "defaultCarrierAccountId" = NULL
WHERE "defaultCarrierAccountId" IN (
  SELECT id FROM "CarrierAccount" WHERE "carrierKey" = 'internal'
);
