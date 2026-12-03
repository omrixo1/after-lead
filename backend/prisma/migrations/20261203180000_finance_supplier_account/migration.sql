-- Finance supplier account (Achats → Fournisseurs): identity, address, RIB, status,
-- documents, and expense → supplier link. Additive only.

-- ── Enums ──────────────────────────────────────────────────────────────
CREATE TYPE "FinanceSupplierType" AS ENUM ('SOCIETE', 'PERSONNE');
CREATE TYPE "FinanceSupplierStatus" AS ENUM ('ACTIVE', 'ARCHIVED');
CREATE TYPE "FinanceSupplierDocumentKind" AS ENUM ('INVOICE', 'CONTRACT', 'PATENTE', 'OTHER');

-- ── FinanceSupplier columns ────────────────────────────────────────────
ALTER TABLE "FinanceSupplier" ADD COLUMN "type" "FinanceSupplierType" NOT NULL DEFAULT 'SOCIETE';
ALTER TABLE "FinanceSupplier" ADD COLUMN "raisonSociale" TEXT;
ALTER TABLE "FinanceSupplier" ADD COLUMN "firstName" TEXT;
ALTER TABLE "FinanceSupplier" ADD COLUMN "lastName" TEXT;
ALTER TABLE "FinanceSupplier" ADD COLUMN "nomCommercial" TEXT;
ALTER TABLE "FinanceSupplier" ADD COLUMN "activite" TEXT;
ALTER TABLE "FinanceSupplier" ADD COLUMN "mf" TEXT;
ALTER TABLE "FinanceSupplier" ADD COLUMN "rne" TEXT;
ALTER TABLE "FinanceSupplier" ADD COLUMN "phone2" TEXT;
ALTER TABLE "FinanceSupplier" ADD COLUMN "whatsapp" TEXT;

-- Structured address (legacy "address" kept; backfilled into addressLine)
ALTER TABLE "FinanceSupplier" ADD COLUMN "governorate" TEXT;
ALTER TABLE "FinanceSupplier" ADD COLUMN "delegation" TEXT;
ALTER TABLE "FinanceSupplier" ADD COLUMN "locality" TEXT;
ALTER TABLE "FinanceSupplier" ADD COLUMN "addressLine" TEXT;
ALTER TABLE "FinanceSupplier" ADD COLUMN "landmark" TEXT;
ALTER TABLE "FinanceSupplier" ADD COLUMN "zip" TEXT;

ALTER TABLE "FinanceSupplier" ADD COLUMN "preferredPaymentMethod" "FinancePaymentMethod";
ALTER TABLE "FinanceSupplier" ADD COLUMN "rib" TEXT;
ALTER TABLE "FinanceSupplier" ADD COLUMN "status" "FinanceSupplierStatus" NOT NULL DEFAULT 'ACTIVE';

UPDATE "FinanceSupplier"
SET "addressLine" = "address"
WHERE "address" IS NOT NULL AND "addressLine" IS NULL;

UPDATE "FinanceSupplier"
SET "status" = 'ARCHIVED'
WHERE "deletedAt" IS NOT NULL AND "status" = 'ACTIVE';

-- Soft identity backfill: treat current name as raisonSociale for SOCIETE defaults
UPDATE "FinanceSupplier"
SET "raisonSociale" = "name"
WHERE "raisonSociale" IS NULL AND "type" = 'SOCIETE';

-- MF unique per workspace when set; archived rows do not block reuse
CREATE UNIQUE INDEX "FinanceSupplier_tenantId_mf_active_key"
  ON "FinanceSupplier" ("tenantId", "mf")
  WHERE "mf" IS NOT NULL AND "deletedAt" IS NULL;

CREATE INDEX "FinanceSupplier_tenantId_status_idx"
  ON "FinanceSupplier" ("tenantId", "status");

CREATE INDEX "FinanceSupplier_tenantId_activite_idx"
  ON "FinanceSupplier" ("tenantId", "activite");

CREATE INDEX "FinanceSupplier_tenantId_governorate_idx"
  ON "FinanceSupplier" ("tenantId", "governorate");

-- ── Documents (facture / contrat / patente) ────────────────────────────
-- supplierId ON DELETE RESTRICT: never cascade-delete documents with a supplier
CREATE TABLE "FinanceSupplierDocument" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "supplierId" TEXT NOT NULL,
  "kind" "FinanceSupplierDocumentKind" NOT NULL,
  "attachmentId" TEXT NOT NULL,
  "note" TEXT,
  "deletedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT,
  CONSTRAINT "FinanceSupplierDocument_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "FinanceSupplierDocument_tenantId_supplierId_idx"
  ON "FinanceSupplierDocument" ("tenantId", "supplierId");

CREATE INDEX "FinanceSupplierDocument_tenantId_deletedAt_idx"
  ON "FinanceSupplierDocument" ("tenantId", "deletedAt");

ALTER TABLE "FinanceSupplierDocument"
  ADD CONSTRAINT "FinanceSupplierDocument_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "FinanceSupplierDocument"
  ADD CONSTRAINT "FinanceSupplierDocument_supplierId_fkey"
  FOREIGN KEY ("supplierId") REFERENCES "FinanceSupplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FinanceSupplierDocument"
  ADD CONSTRAINT "FinanceSupplierDocument_attachmentId_fkey"
  FOREIGN KEY ("attachmentId") REFERENCES "FinanceAttachment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ── Expenses: supplier picker (keep free-text label) ───────────────────
ALTER TABLE "FinanceExpense" ADD COLUMN "supplierId" TEXT;
ALTER TABLE "FinanceRecurringExpense" ADD COLUMN "supplierId" TEXT;

CREATE INDEX "FinanceExpense_tenantId_supplierId_idx"
  ON "FinanceExpense" ("tenantId", "supplierId");

CREATE INDEX "FinanceRecurringExpense_tenantId_supplierId_idx"
  ON "FinanceRecurringExpense" ("tenantId", "supplierId");

ALTER TABLE "FinanceExpense"
  ADD CONSTRAINT "FinanceExpense_supplierId_fkey"
  FOREIGN KEY ("supplierId") REFERENCES "FinanceSupplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "FinanceRecurringExpense"
  ADD CONSTRAINT "FinanceRecurringExpense_supplierId_fkey"
  FOREIGN KEY ("supplierId") REFERENCES "FinanceSupplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill by exact name match (trim + case-insensitive), non-deleted suppliers only
UPDATE "FinanceExpense" e
SET "supplierId" = s."id"
FROM "FinanceSupplier" s
WHERE e."supplierId" IS NULL
  AND e."supplier" IS NOT NULL
  AND btrim(e."supplier") <> ''
  AND e."tenantId" = s."tenantId"
  AND s."deletedAt" IS NULL
  AND lower(btrim(e."supplier")) = lower(btrim(s."name"));

UPDATE "FinanceRecurringExpense" e
SET "supplierId" = s."id"
FROM "FinanceSupplier" s
WHERE e."supplierId" IS NULL
  AND e."supplier" IS NOT NULL
  AND btrim(e."supplier") <> ''
  AND e."tenantId" = s."tenantId"
  AND s."deletedAt" IS NULL
  AND lower(btrim(e."supplier")) = lower(btrim(s."name"));
