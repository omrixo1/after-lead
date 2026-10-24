-- Approvisionnement : BC, réceptions, paiements fournisseurs, Entrant / QC à réception.

-- Paramètre inventaire : inspection à réception
ALTER TABLE "TenantInventorySettings" ADD COLUMN IF NOT EXISTS "inspectOnReceive" BOOLEAN NOT NULL DEFAULT false;

-- Fournisseur enrichi
ALTER TABLE "FinanceSupplier" ADD COLUMN IF NOT EXISTS "contactName" TEXT;
ALTER TABLE "FinanceSupplier" ADD COLUMN IF NOT EXISTS "address" TEXT;
ALTER TABLE "FinanceSupplier" ADD COLUMN IF NOT EXISTS "paymentTerms" TEXT;
ALTER TABLE "FinanceSupplier" ADD COLUMN IF NOT EXISTS "currency" TEXT NOT NULL DEFAULT 'TND';
ALTER TABLE "FinanceSupplier" ADD COLUMN IF NOT EXISTS "avgLeadDays" INTEGER;

-- Statuts & allocation BC
CREATE TYPE "FinancePurchaseStatus" AS ENUM (
  'DRAFT', 'SENT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED', 'CANCELLED'
);
CREATE TYPE "FinanceCostAllocation" AS ENUM ('BY_QTY', 'BY_VALUE');

ALTER TABLE "FinancePurchase" ADD COLUMN IF NOT EXISTS "number" TEXT;
ALTER TABLE "FinancePurchase" ADD COLUMN IF NOT EXISTS "warehouseId" TEXT;
ALTER TABLE "FinancePurchase" ADD COLUMN IF NOT EXISTS "status" "FinancePurchaseStatus" NOT NULL DEFAULT 'DRAFT';
ALTER TABLE "FinancePurchase" ADD COLUMN IF NOT EXISTS "expectedAt" TIMESTAMP(3);
ALTER TABLE "FinancePurchase" ADD COLUMN IF NOT EXISTS "transportCostMillimes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "FinancePurchase" ADD COLUMN IF NOT EXISTS "customsCostMillimes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "FinancePurchase" ADD COLUMN IF NOT EXISTS "otherCostMillimes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "FinancePurchase" ADD COLUMN IF NOT EXISTS "allocationMethod" "FinanceCostAllocation" NOT NULL DEFAULT 'BY_VALUE';
ALTER TABLE "FinancePurchase" ADD COLUMN IF NOT EXISTS "sentAt" TIMESTAMP(3);
ALTER TABLE "FinancePurchase" ADD COLUMN IF NOT EXISTS "closedAt" TIMESTAMP(3);
ALTER TABLE "FinancePurchase" ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3);

-- Rétrocompat : achats déjà reçus → RECEIVED
UPDATE "FinancePurchase"
SET "status" = 'RECEIVED',
    "extraCostMillimes" = COALESCE("extraCostMillimes", 0),
    "transportCostMillimes" = CASE
      WHEN "extraCostMillimes" > 0 AND "transportCostMillimes" = 0 THEN "extraCostMillimes"
      ELSE "transportCostMillimes"
    END
WHERE "receivedAt" IS NOT NULL AND "status" = 'DRAFT';

CREATE UNIQUE INDEX IF NOT EXISTS "FinancePurchase_tenantId_number_key"
  ON "FinancePurchase"("tenantId", "number");
CREATE INDEX IF NOT EXISTS "FinancePurchase_tenantId_status_idx"
  ON "FinancePurchase"("tenantId", "status");

ALTER TABLE "FinancePurchaseLine" ADD COLUMN IF NOT EXISTS "qtyReceived" INTEGER NOT NULL DEFAULT 0;
UPDATE "FinancePurchaseLine" pl
SET "qtyReceived" = pl."qty"
FROM "FinancePurchase" p
WHERE pl."purchaseId" = p."id" AND p."receivedAt" IS NOT NULL;

-- Lien fournisseur ↔ variante
CREATE TABLE IF NOT EXISTS "FinanceSupplierVariant" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "supplierId" TEXT NOT NULL,
  "variantId" TEXT NOT NULL,
  "isPreferred" BOOLEAN NOT NULL DEFAULT true,
  "lastUnitCostMillimes" INTEGER,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinanceSupplierVariant_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "FinanceSupplierVariant_tenantId_variantId_supplierId_key"
  ON "FinanceSupplierVariant"("tenantId", "variantId", "supplierId");
CREATE INDEX IF NOT EXISTS "FinanceSupplierVariant_tenantId_variantId_idx"
  ON "FinanceSupplierVariant"("tenantId", "variantId");
CREATE INDEX IF NOT EXISTS "FinanceSupplierVariant_supplierId_idx"
  ON "FinanceSupplierVariant"("supplierId");
ALTER TABLE "FinanceSupplierVariant"
  ADD CONSTRAINT "FinanceSupplierVariant_supplierId_fkey"
  FOREIGN KEY ("supplierId") REFERENCES "FinanceSupplier"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Réceptions
CREATE TABLE IF NOT EXISTS "FinancePurchaseReceipt" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "purchaseId" TEXT NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "note" TEXT,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinancePurchaseReceipt_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "FinancePurchaseReceipt_tenantId_receivedAt_idx"
  ON "FinancePurchaseReceipt"("tenantId", "receivedAt");
CREATE INDEX IF NOT EXISTS "FinancePurchaseReceipt_purchaseId_idx"
  ON "FinancePurchaseReceipt"("purchaseId");
ALTER TABLE "FinancePurchaseReceipt"
  ADD CONSTRAINT "FinancePurchaseReceipt_purchaseId_fkey"
  FOREIGN KEY ("purchaseId") REFERENCES "FinancePurchase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "FinancePurchaseReceiptLine" (
  "id" TEXT NOT NULL,
  "receiptId" TEXT NOT NULL,
  "purchaseLineId" TEXT NOT NULL,
  "qtyReceived" INTEGER NOT NULL DEFAULT 0,
  "qtyDamaged" INTEGER NOT NULL DEFAULT 0,
  "qtyMissing" INTEGER NOT NULL DEFAULT 0,
  "qtyExtra" INTEGER NOT NULL DEFAULT 0,
  "note" TEXT,
  CONSTRAINT "FinancePurchaseReceiptLine_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "FinancePurchaseReceiptLine_receiptId_idx"
  ON "FinancePurchaseReceiptLine"("receiptId");
CREATE INDEX IF NOT EXISTS "FinancePurchaseReceiptLine_purchaseLineId_idx"
  ON "FinancePurchaseReceiptLine"("purchaseLineId");
ALTER TABLE "FinancePurchaseReceiptLine"
  ADD CONSTRAINT "FinancePurchaseReceiptLine_receiptId_fkey"
  FOREIGN KEY ("receiptId") REFERENCES "FinancePurchaseReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinancePurchaseReceiptLine"
  ADD CONSTRAINT "FinancePurchaseReceiptLine_purchaseLineId_fkey"
  FOREIGN KEY ("purchaseLineId") REFERENCES "FinancePurchaseLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Paiements fournisseurs
CREATE TABLE IF NOT EXISTS "FinanceSupplierPayment" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "supplierId" TEXT NOT NULL,
  "date" TIMESTAMP(3) NOT NULL,
  "amountMillimes" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'TND',
  "paymentMethod" "FinancePaymentMethod" NOT NULL DEFAULT 'BANK_TRANSFER',
  "reference" TEXT,
  "note" TEXT,
  "attachmentId" TEXT,
  "deletedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "createdById" TEXT,
  CONSTRAINT "FinanceSupplierPayment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "FinanceSupplierPayment_tenantId_date_idx"
  ON "FinanceSupplierPayment"("tenantId", "date");
CREATE INDEX IF NOT EXISTS "FinanceSupplierPayment_tenantId_supplierId_idx"
  ON "FinanceSupplierPayment"("tenantId", "supplierId");
CREATE INDEX IF NOT EXISTS "FinanceSupplierPayment_tenantId_deletedAt_idx"
  ON "FinanceSupplierPayment"("tenantId", "deletedAt");
ALTER TABLE "FinanceSupplierPayment"
  ADD CONSTRAINT "FinanceSupplierPayment_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinanceSupplierPayment"
  ADD CONSTRAINT "FinanceSupplierPayment_supplierId_fkey"
  FOREIGN KEY ("supplierId") REFERENCES "FinanceSupplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FinanceSupplierPayment"
  ADD CONSTRAINT "FinanceSupplierPayment_attachmentId_fkey"
  FOREIGN KEY ("attachmentId") REFERENCES "FinanceAttachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "FinanceSupplierPaymentAllocation" (
  "id" TEXT NOT NULL,
  "paymentId" TEXT NOT NULL,
  "purchaseId" TEXT NOT NULL,
  "amountMillimes" INTEGER NOT NULL,
  CONSTRAINT "FinanceSupplierPaymentAllocation_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "FinanceSupplierPaymentAllocation_paymentId_idx"
  ON "FinanceSupplierPaymentAllocation"("paymentId");
CREATE INDEX IF NOT EXISTS "FinanceSupplierPaymentAllocation_purchaseId_idx"
  ON "FinanceSupplierPaymentAllocation"("purchaseId");
ALTER TABLE "FinanceSupplierPaymentAllocation"
  ADD CONSTRAINT "FinanceSupplierPaymentAllocation_paymentId_fkey"
  FOREIGN KEY ("paymentId") REFERENCES "FinanceSupplierPayment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinanceSupplierPaymentAllocation"
  ADD CONSTRAINT "FinanceSupplierPaymentAllocation_purchaseId_fkey"
  FOREIGN KEY ("purchaseId") REFERENCES "FinancePurchase"("id") ON DELETE CASCADE ON UPDATE CASCADE;
