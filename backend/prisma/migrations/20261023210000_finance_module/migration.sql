-- Finance module: millimes, soft-delete, attachments, remittances, payroll, purchases.

CREATE TYPE "FinancePaymentMethod" AS ENUM ('CASH', 'BANK_TRANSFER', 'CHECK', 'CARD', 'OTHER');
CREATE TYPE "FinanceRecurrence" AS ENUM ('WEEKLY', 'MONTHLY');
CREATE TYPE "FinanceRemittanceSource" AS ENUM ('MANUAL', 'INTIGO', 'SHIPPER', 'CSV');
CREATE TYPE "FinanceMatchStatus" AS ENUM ('UNMATCHED', 'PARTIAL', 'MATCHED');

CREATE TABLE "TenantFinanceSettings" (
    "tenantId" TEXT NOT NULL,
    "payrollVisibleToAdmins" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TenantFinanceSettings_pkey" PRIMARY KEY ("tenantId")
);

CREATE TABLE "FinanceExpenseCategory" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "nameFr" TEXT NOT NULL,
    "nameEn" TEXT,
    "nameAr" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FinanceExpenseCategory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinanceAttachment" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,
    CONSTRAINT "FinanceAttachment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinanceRecurringExpense" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "amountMillimes" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'TND',
    "boutiqueId" TEXT,
    "paymentMethod" "FinancePaymentMethod" NOT NULL DEFAULT 'CASH',
    "supplier" TEXT,
    "note" TEXT,
    "recurrence" "FinanceRecurrence" NOT NULL,
    "nextRunAt" TIMESTAMP(3) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FinanceRecurringExpense_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinancePayrollRun" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "periodMonth" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "paidAt" TIMESTAMP(3),
    "note" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    CONSTRAINT "FinancePayrollRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinanceExpense" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "categoryId" TEXT NOT NULL,
    "amountMillimes" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'TND',
    "boutiqueId" TEXT,
    "paymentMethod" "FinancePaymentMethod" NOT NULL DEFAULT 'CASH',
    "supplier" TEXT,
    "note" TEXT,
    "attachmentId" TEXT,
    "recurringId" TEXT,
    "payrollRunId" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    CONSTRAINT "FinanceExpense_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinanceRemittance" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "carrierAccountId" TEXT,
    "fulfillmentAccountId" TEXT,
    "scopeKey" TEXT,
    "date" TIMESTAMP(3) NOT NULL,
    "amountMillimes" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'TND',
    "reference" TEXT,
    "externalId" TEXT,
    "source" "FinanceRemittanceSource" NOT NULL DEFAULT 'MANUAL',
    "feesMillimes" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "matchStatus" "FinanceMatchStatus" NOT NULL DEFAULT 'UNMATCHED',
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    CONSTRAINT "FinanceRemittance_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinanceRemittanceMatch" (
    "id" TEXT NOT NULL,
    "remittanceId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "amountMillimes" INTEGER NOT NULL,
    "autoMatched" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FinanceRemittanceMatch_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinanceEmployee" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT,
    "fullName" TEXT NOT NULL,
    "roleLabel" TEXT,
    "monthlySalaryMillimes" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'TND',
    "startDate" TIMESTAMP(3) NOT NULL,
    "paymentMethod" "FinancePaymentMethod" NOT NULL DEFAULT 'BANK_TRANSFER',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FinanceEmployee_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinanceCommissionRule" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "employeeId" TEXT,
    "workTeamId" TEXT,
    "name" TEXT NOT NULL,
    "perConfirmedMillimes" INTEGER NOT NULL DEFAULT 0,
    "perDeliveredMillimes" INTEGER NOT NULL DEFAULT 0,
    "bonusTiersJson" JSONB,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FinanceCommissionRule_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinancePayrollLine" (
    "id" TEXT NOT NULL,
    "payrollRunId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "baseMillimes" INTEGER NOT NULL DEFAULT 0,
    "commissionsMillimes" INTEGER NOT NULL DEFAULT 0,
    "bonusMillimes" INTEGER NOT NULL DEFAULT 0,
    "advancesMillimes" INTEGER NOT NULL DEFAULT 0,
    "netMillimes" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'TND',
    "breakdownJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FinancePayrollLine_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinanceSalaryAdvance" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "amountMillimes" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'TND',
    "note" TEXT,
    "repaidInRunId" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FinanceSalaryAdvance_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinanceSupplier" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "note" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FinanceSupplier_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinancePurchase" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "extraCostMillimes" INTEGER NOT NULL DEFAULT 0,
    "paidMillimes" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'TND',
    "note" TEXT,
    "receivedAt" TIMESTAMP(3),
    "attachmentId" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    CONSTRAINT "FinancePurchase_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinancePurchaseLine" (
    "id" TEXT NOT NULL,
    "purchaseId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "unitCostMillimes" INTEGER NOT NULL,
    "landedUnitCostMillimes" INTEGER,
    CONSTRAINT "FinancePurchaseLine_pkey" PRIMARY KEY ("id")
);

-- FKs
ALTER TABLE "TenantFinanceSettings" ADD CONSTRAINT "TenantFinanceSettings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinanceExpenseCategory" ADD CONSTRAINT "FinanceExpenseCategory_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinanceAttachment" ADD CONSTRAINT "FinanceAttachment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinanceRecurringExpense" ADD CONSTRAINT "FinanceRecurringExpense_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinanceRecurringExpense" ADD CONSTRAINT "FinanceRecurringExpense_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "FinanceExpenseCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FinancePayrollRun" ADD CONSTRAINT "FinancePayrollRun_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinanceExpense" ADD CONSTRAINT "FinanceExpense_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinanceExpense" ADD CONSTRAINT "FinanceExpense_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "FinanceExpenseCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FinanceExpense" ADD CONSTRAINT "FinanceExpense_attachmentId_fkey" FOREIGN KEY ("attachmentId") REFERENCES "FinanceAttachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FinanceExpense" ADD CONSTRAINT "FinanceExpense_recurringId_fkey" FOREIGN KEY ("recurringId") REFERENCES "FinanceRecurringExpense"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FinanceExpense" ADD CONSTRAINT "FinanceExpense_payrollRunId_fkey" FOREIGN KEY ("payrollRunId") REFERENCES "FinancePayrollRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FinanceRemittance" ADD CONSTRAINT "FinanceRemittance_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinanceRemittanceMatch" ADD CONSTRAINT "FinanceRemittanceMatch_remittanceId_fkey" FOREIGN KEY ("remittanceId") REFERENCES "FinanceRemittance"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinanceEmployee" ADD CONSTRAINT "FinanceEmployee_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinanceCommissionRule" ADD CONSTRAINT "FinanceCommissionRule_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinanceCommissionRule" ADD CONSTRAINT "FinanceCommissionRule_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "FinanceEmployee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinancePayrollLine" ADD CONSTRAINT "FinancePayrollLine_payrollRunId_fkey" FOREIGN KEY ("payrollRunId") REFERENCES "FinancePayrollRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinancePayrollLine" ADD CONSTRAINT "FinancePayrollLine_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "FinanceEmployee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FinanceSalaryAdvance" ADD CONSTRAINT "FinanceSalaryAdvance_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinanceSalaryAdvance" ADD CONSTRAINT "FinanceSalaryAdvance_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "FinanceEmployee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinanceSupplier" ADD CONSTRAINT "FinanceSupplier_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinancePurchase" ADD CONSTRAINT "FinancePurchase_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinancePurchase" ADD CONSTRAINT "FinancePurchase_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "FinanceSupplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FinancePurchase" ADD CONSTRAINT "FinancePurchase_attachmentId_fkey" FOREIGN KEY ("attachmentId") REFERENCES "FinanceAttachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FinancePurchaseLine" ADD CONSTRAINT "FinancePurchaseLine_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "FinancePurchase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Indexes & uniques
CREATE UNIQUE INDEX "FinanceExpenseCategory_tenantId_key_key" ON "FinanceExpenseCategory"("tenantId", "key");
CREATE INDEX "FinanceExpenseCategory_tenantId_deletedAt_idx" ON "FinanceExpenseCategory"("tenantId", "deletedAt");
CREATE INDEX "FinanceAttachment_tenantId_deletedAt_idx" ON "FinanceAttachment"("tenantId", "deletedAt");
CREATE INDEX "FinanceRecurringExpense_tenantId_nextRunAt_active_idx" ON "FinanceRecurringExpense"("tenantId", "nextRunAt", "active");
CREATE UNIQUE INDEX "FinancePayrollRun_tenantId_periodMonth_key" ON "FinancePayrollRun"("tenantId", "periodMonth");
CREATE INDEX "FinancePayrollRun_tenantId_deletedAt_idx" ON "FinancePayrollRun"("tenantId", "deletedAt");
CREATE INDEX "FinanceExpense_tenantId_date_idx" ON "FinanceExpense"("tenantId", "date");
CREATE INDEX "FinanceExpense_tenantId_deletedAt_idx" ON "FinanceExpense"("tenantId", "deletedAt");
CREATE INDEX "FinanceExpense_tenantId_categoryId_idx" ON "FinanceExpense"("tenantId", "categoryId");
CREATE INDEX "FinanceRemittance_tenantId_date_idx" ON "FinanceRemittance"("tenantId", "date");
CREATE INDEX "FinanceRemittance_tenantId_carrierAccountId_idx" ON "FinanceRemittance"("tenantId", "carrierAccountId");
CREATE INDEX "FinanceRemittance_tenantId_fulfillmentAccountId_idx" ON "FinanceRemittance"("tenantId", "fulfillmentAccountId");
CREATE INDEX "FinanceRemittance_tenantId_deletedAt_idx" ON "FinanceRemittance"("tenantId", "deletedAt");
CREATE UNIQUE INDEX "FinanceRemittance_tenantId_source_externalId_key" ON "FinanceRemittance"("tenantId", "source", "externalId");
CREATE UNIQUE INDEX "FinanceRemittanceMatch_remittanceId_orderId_key" ON "FinanceRemittanceMatch"("remittanceId", "orderId");
CREATE INDEX "FinanceRemittanceMatch_orderId_idx" ON "FinanceRemittanceMatch"("orderId");
CREATE INDEX "FinanceEmployee_tenantId_deletedAt_idx" ON "FinanceEmployee"("tenantId", "deletedAt");
CREATE INDEX "FinanceEmployee_tenantId_userId_idx" ON "FinanceEmployee"("tenantId", "userId");
CREATE INDEX "FinanceCommissionRule_tenantId_deletedAt_idx" ON "FinanceCommissionRule"("tenantId", "deletedAt");
CREATE INDEX "FinanceCommissionRule_tenantId_employeeId_idx" ON "FinanceCommissionRule"("tenantId", "employeeId");
CREATE INDEX "FinanceCommissionRule_tenantId_workTeamId_idx" ON "FinanceCommissionRule"("tenantId", "workTeamId");
CREATE UNIQUE INDEX "FinancePayrollLine_payrollRunId_employeeId_key" ON "FinancePayrollLine"("payrollRunId", "employeeId");
CREATE INDEX "FinanceSalaryAdvance_tenantId_employeeId_idx" ON "FinanceSalaryAdvance"("tenantId", "employeeId");
CREATE INDEX "FinanceSalaryAdvance_tenantId_deletedAt_idx" ON "FinanceSalaryAdvance"("tenantId", "deletedAt");
CREATE INDEX "FinanceSupplier_tenantId_deletedAt_idx" ON "FinanceSupplier"("tenantId", "deletedAt");
CREATE INDEX "FinancePurchase_tenantId_date_idx" ON "FinancePurchase"("tenantId", "date");
CREATE INDEX "FinancePurchase_tenantId_supplierId_idx" ON "FinancePurchase"("tenantId", "supplierId");
CREATE INDEX "FinancePurchase_tenantId_deletedAt_idx" ON "FinancePurchase"("tenantId", "deletedAt");
CREATE INDEX "FinancePurchaseLine_purchaseId_idx" ON "FinancePurchaseLine"("purchaseId");
CREATE INDEX "FinancePurchaseLine_variantId_idx" ON "FinancePurchaseLine"("variantId");
