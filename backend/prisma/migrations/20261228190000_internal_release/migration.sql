-- Internal releases (« Sortie interne »): samples, UGC, agencies, staff.
-- Additive only. Separate from customer Order rows.
-- DO NOT APPLY until explicitly approved.
-- Signature / signed-scan files are private storage keys (same idea as FinanceAttachment).

-- ── Enums ───────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'InternalReleaseStatus') THEN
    CREATE TYPE "InternalReleaseStatus" AS ENUM (
      'DRAFT',
      'PENDING_APPROVAL',
      'APPROVED',
      'HANDED_OVER',
      'SIGNED',
      'RETURNED',
      'OVERDUE',
      'CANCELLED'
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'InternalReleaseBeneficiaryType') THEN
    CREATE TYPE "InternalReleaseBeneficiaryType" AS ENUM (
      'UGC',
      'AGENCY',
      'STAFF',
      'SAMPLE',
      'OTHER'
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'InternalReleaseHandoverMode') THEN
    CREATE TYPE "InternalReleaseHandoverMode" AS ENUM ('PICKUP', 'CARRIER');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'InternalReleaseKind') THEN
    CREATE TYPE "InternalReleaseKind" AS ENUM ('GIFT', 'LOAN');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'InternalReleaseReturnCondition') THEN
    CREATE TYPE "InternalReleaseReturnCondition" AS ENUM ('RESTOCK', 'DAMAGED');
  END IF;
END $$;

ALTER TYPE "InventoryMovementType" ADD VALUE IF NOT EXISTS 'INTERNAL_RELEASE';
ALTER TYPE "InventoryMovementType" ADD VALUE IF NOT EXISTS 'INTERNAL_RETURN';

-- ── Sequence + movement / expense links ─────────────────────────────
ALTER TABLE "TenantInventorySettings"
  ADD COLUMN IF NOT EXISTS "internalReleaseSeq" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "InventoryMovement"
  ADD COLUMN IF NOT EXISTS "internalReleaseId" TEXT;

CREATE INDEX IF NOT EXISTS "InventoryMovement_internalReleaseId_idx"
  ON "InventoryMovement" ("internalReleaseId");

ALTER TABLE "FinanceExpense"
  ADD COLUMN IF NOT EXISTS "internalReleaseId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "FinanceExpense_internalReleaseId_key"
  ON "FinanceExpense" ("internalReleaseId")
  WHERE "internalReleaseId" IS NOT NULL;

-- ── InternalRelease ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "InternalRelease" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "seq" INTEGER NOT NULL,
  "number" TEXT NOT NULL,
  "status" "InternalReleaseStatus" NOT NULL DEFAULT 'DRAFT',
  "beneficiaryType" "InternalReleaseBeneficiaryType" NOT NULL,
  "beneficiaryName" TEXT NOT NULL,
  "beneficiaryPhone" TEXT NOT NULL,
  "organisation" TEXT,
  "requestedByUserId" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "campaign" TEXT,
  "handoverMode" "InternalReleaseHandoverMode" NOT NULL,
  "kind" "InternalReleaseKind" NOT NULL,
  "returnDueAt" TIMESTAMP(3),
  "note" TEXT,
  "warehouseId" TEXT NOT NULL,
  "carrierAccountId" TEXT,
  -- Carrier delivery only (COD stays 0). Pickup leaves these empty.
  "shippingGov" TEXT,
  "shippingCity" TEXT,
  "shippingAddress" TEXT,
  "deliveryCost" DECIMAL(12, 3) NOT NULL DEFAULT 0,
  "approvedByUserId" TEXT,
  "approvedAt" TIMESTAMP(3),
  "reservedAt" TIMESTAMP(3),
  "handedOverByUserId" TEXT,
  "handedOverAt" TIMESTAMP(3),
  "stockOutAt" TIMESTAMP(3),
  "shippedAt" TIMESTAMP(3),
  "trackingNumber" TEXT,
  "signerName" TEXT,
  "signedAt" TIMESTAMP(3),
  "signatureStorageKey" TEXT,
  "signatureMime" TEXT,
  "documentStorageKey" TEXT,
  "documentFileName" TEXT,
  "documentMime" TEXT,
  "documentUploadedAt" TIMESTAMP(3),
  "documentUploadedByUserId" TEXT,
  "returnedAt" TIMESTAMP(3),
  "returnCondition" "InternalReleaseReturnCondition",
  "cancelledAt" TIMESTAMP(3),
  "cancelledByUserId" TEXT,
  "cogsAmount" DECIMAL(12, 3),
  "expenseId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InternalRelease_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "InternalRelease_tenantId_seq_key"
  ON "InternalRelease" ("tenantId", "seq");
CREATE UNIQUE INDEX IF NOT EXISTS "InternalRelease_tenantId_number_key"
  ON "InternalRelease" ("tenantId", "number");
CREATE INDEX IF NOT EXISTS "InternalRelease_tenantId_createdAt_idx"
  ON "InternalRelease" ("tenantId", "createdAt");
CREATE INDEX IF NOT EXISTS "InternalRelease_tenantId_status_idx"
  ON "InternalRelease" ("tenantId", "status");
CREATE INDEX IF NOT EXISTS "InternalRelease_tenantId_requestedByUserId_idx"
  ON "InternalRelease" ("tenantId", "requestedByUserId");
CREATE INDEX IF NOT EXISTS "InternalRelease_warehouseId_idx"
  ON "InternalRelease" ("warehouseId");
CREATE INDEX IF NOT EXISTS "InternalRelease_carrierAccountId_idx"
  ON "InternalRelease" ("carrierAccountId");
-- Unsigned handed-over / signed-pending rows older than 48h.
CREATE INDEX IF NOT EXISTS "InternalRelease_unsigned_handedOverAt_idx"
  ON "InternalRelease" ("tenantId", "handedOverAt")
  WHERE "status" IN ('HANDED_OVER', 'OVERDUE')
    AND "signedAt" IS NULL
    AND "documentStorageKey" IS NULL;

-- ── InternalReleaseLine ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "InternalReleaseLine" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "releaseId" TEXT NOT NULL,
  "variantId" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL,
  "title" TEXT NOT NULL,
  "sku" TEXT,
  "isBundle" BOOLEAN NOT NULL DEFAULT false,
  -- Kit explosion snapshot: [{ "variantId", "quantity" }]
  "components" JSONB,
  "unitCost" DECIMAL(12, 3),
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "InternalReleaseLine_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "InternalReleaseLine_quantity_positive" CHECK ("quantity" > 0)
);

CREATE INDEX IF NOT EXISTS "InternalReleaseLine_releaseId_idx"
  ON "InternalReleaseLine" ("releaseId");
CREATE INDEX IF NOT EXISTS "InternalReleaseLine_tenantId_variantId_idx"
  ON "InternalReleaseLine" ("tenantId", "variantId");

-- ── Foreign keys ────────────────────────────────────────────────────
ALTER TABLE "InternalRelease"
  DROP CONSTRAINT IF EXISTS "InternalRelease_tenantId_fkey";
ALTER TABLE "InternalRelease"
  ADD CONSTRAINT "InternalRelease_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "InternalRelease"
  DROP CONSTRAINT IF EXISTS "InternalRelease_warehouseId_fkey";
ALTER TABLE "InternalRelease"
  ADD CONSTRAINT "InternalRelease_warehouseId_fkey"
  FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "InternalRelease"
  DROP CONSTRAINT IF EXISTS "InternalRelease_carrierAccountId_fkey";
ALTER TABLE "InternalRelease"
  ADD CONSTRAINT "InternalRelease_carrierAccountId_fkey"
  FOREIGN KEY ("carrierAccountId") REFERENCES "CarrierAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "InternalRelease"
  DROP CONSTRAINT IF EXISTS "InternalRelease_expenseId_fkey";
ALTER TABLE "InternalRelease"
  ADD CONSTRAINT "InternalRelease_expenseId_fkey"
  FOREIGN KEY ("expenseId") REFERENCES "FinanceExpense"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "InternalReleaseLine"
  DROP CONSTRAINT IF EXISTS "InternalReleaseLine_tenantId_fkey";
ALTER TABLE "InternalReleaseLine"
  ADD CONSTRAINT "InternalReleaseLine_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "InternalReleaseLine"
  DROP CONSTRAINT IF EXISTS "InternalReleaseLine_releaseId_fkey";
ALTER TABLE "InternalReleaseLine"
  ADD CONSTRAINT "InternalReleaseLine_releaseId_fkey"
  FOREIGN KEY ("releaseId") REFERENCES "InternalRelease"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "InternalReleaseLine"
  DROP CONSTRAINT IF EXISTS "InternalReleaseLine_variantId_fkey";
ALTER TABLE "InternalReleaseLine"
  ADD CONSTRAINT "InternalReleaseLine_variantId_fkey"
  FOREIGN KEY ("variantId") REFERENCES "Variant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "InventoryMovement"
  DROP CONSTRAINT IF EXISTS "InventoryMovement_internalReleaseId_fkey";
ALTER TABLE "InventoryMovement"
  ADD CONSTRAINT "InventoryMovement_internalReleaseId_fkey"
  FOREIGN KEY ("internalReleaseId") REFERENCES "InternalRelease"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "FinanceExpense"
  DROP CONSTRAINT IF EXISTS "FinanceExpense_internalReleaseId_fkey";
ALTER TABLE "FinanceExpense"
  ADD CONSTRAINT "FinanceExpense_internalReleaseId_fkey"
  FOREIGN KEY ("internalReleaseId") REFERENCES "InternalRelease"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "InternalRelease" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "InternalReleaseLine" ENABLE ROW LEVEL SECURITY;
