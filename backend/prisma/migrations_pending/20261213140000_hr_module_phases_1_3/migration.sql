-- HR module (phases 1–3). Additive only. Not applied until product OK + deploy.
-- Money = millimes (Int): 1 TND = 1000.
-- CIN / CNSS / RIB: ciphertext BYTEA (AES-256-GCM in the API, same as OrderScanToken)
--   + mask columns for list/payslip display. Never store those identifiers in plaintext.
-- CREATE TYPE is guarded (idempotent on re-run). Enum ADD VALUE also guarded.

-- ── Enums ───────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'HrContractType') THEN
    CREATE TYPE "HrContractType" AS ENUM (
      'CDI', 'CDD', 'INTERNSHIP', 'FREELANCE', 'SIVP', 'KARAMA', 'OTHER'
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'HrEmployeeStatus') THEN
    CREATE TYPE "HrEmployeeStatus" AS ENUM ('ACTIVE', 'ON_LEAVE', 'SUSPENDED', 'LEFT');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'HrWorkRegime') THEN
    CREATE TYPE "HrWorkRegime" AS ENUM ('H40', 'H48');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'HrLeaveRequestStatus') THEN
    CREATE TYPE "HrLeaveRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'HrLeaveLedgerKind') THEN
    CREATE TYPE "HrLeaveLedgerKind" AS ENUM (
      'ACCRUAL', 'USAGE', 'ADJUSTMENT', 'CANCEL', 'CARRY_OVER', 'EXPIRY'
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'HrTaskPayEventType') THEN
    CREATE TYPE "HrTaskPayEventType" AS ENUM (
      'ORDER_CREATED', 'ORDER_CONFIRMED', 'ORDER_PACKED', 'ORDER_SHIPPED',
      'ORDER_DELIVERED', 'ORDER_CANCELLED', 'DELIVERY_ATTEMPT_FAILED', 'RETURN_HANDLED'
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'HrTaskEarningStatus') THEN
    CREATE TYPE "HrTaskEarningStatus" AS ENUM ('PENDING', 'INCLUDED', 'PAID', 'VOID');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'HrPayrollRunStatus') THEN
    CREATE TYPE "HrPayrollRunStatus" AS ENUM (
      'DRAFT', 'CALCULATED', 'VERIFIED', 'VALIDATED', 'PAID'
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'HrPayrollParamStatus') THEN
    CREATE TYPE "HrPayrollParamStatus" AS ENUM ('PENDING_ACCOUNTANT', 'VALIDATED');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'HrPaymentMode') THEN
    CREATE TYPE "HrPaymentMode" AS ENUM ('TRANSFER', 'CASH', 'CHEQUE');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'HrPayRegime') THEN
    CREATE TYPE "HrPayRegime" AS ENUM ('SALARIE', 'SIVP', 'STAGE', 'PRESTATAIRE');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'HrAdvanceKind') THEN
    CREATE TYPE "HrAdvanceKind" AS ENUM ('ADVANCE', 'LOAN');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'HrAdvanceStatus') THEN
    CREATE TYPE "HrAdvanceStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'ACTIVE', 'CLOSED');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'HrDocumentKind') THEN
    CREATE TYPE "HrDocumentKind" AS ENUM ('CIN', 'CNSS', 'CONTRACT', 'RIB', 'OTHER');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'HrPayrollExportKind') THEN
    CREATE TYPE "HrPayrollExportKind" AS ENUM ('TRANSFER_FILE', 'CNSS', 'WITHHOLDING');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'HrPresenceEventKind') THEN
    CREATE TYPE "HrPresenceEventKind" AS ENUM ('CLOCK_IN', 'CLOCK_OUT', 'BREAK_START', 'BREAK_END');
  END IF;
END $$;

-- Extra enum values if an older CREATE TYPE already ran without them.
ALTER TYPE "HrContractType" ADD VALUE IF NOT EXISTS 'SIVP';
ALTER TYPE "HrContractType" ADD VALUE IF NOT EXISTS 'KARAMA';
ALTER TYPE "HrLeaveLedgerKind" ADD VALUE IF NOT EXISTS 'CARRY_OVER';
ALTER TYPE "HrLeaveLedgerKind" ADD VALUE IF NOT EXISTS 'EXPIRY';
-- HrPayRegime created above when missing; no extra ADD VALUE needed for a new enum.

-- ── Settings ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "TenantHrSettings" (
    "tenantId" TEXT NOT NULL,
    "leaveYearStartMonth" INTEGER NOT NULL DEFAULT 1,
    "defaultAnnualLeaveDays" INTEGER NOT NULL DEFAULT 18,
    "taskPayEnabled" BOOLEAN NOT NULL DEFAULT false,
    "payrollVisibleToAdmins" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TenantHrSettings_pkey" PRIMARY KEY ("tenantId")
);

ALTER TABLE "TenantHrSettings"
  DROP CONSTRAINT IF EXISTS "TenantHrSettings_tenantId_fkey";
ALTER TABLE "TenantHrSettings"
  ADD CONSTRAINT "TenantHrSettings_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── Employees (identity; contract lives on HrEmploymentContract) ────
CREATE TABLE IF NOT EXISTS "HrEmployee" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT,
    "managerEmployeeId" TEXT,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "birthDate" DATE,
    "hireDate" DATE,
    "seniorityDate" DATE,
    "leftAt" DATE,
    "leftReason" TEXT,
    "address" TEXT,
    "photoUrl" TEXT,
    "cinEncrypted" BYTEA,
    "cinMask" TEXT,
    "cnssEncrypted" BYTEA,
    "cnssMask" TEXT,
    "ribEncrypted" BYTEA,
    "ribMask" TEXT,
    "bankName" TEXT,
    "familySituation" TEXT,
    "isHeadOfHousehold" BOOLEAN NOT NULL DEFAULT false,
    "childrenCount" INTEGER NOT NULL DEFAULT 0,
    "emergencyName" TEXT,
    "emergencyPhone" TEXT,
    "status" "HrEmployeeStatus" NOT NULL DEFAULT 'ACTIVE',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HrEmployee_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "HrEmployee_tenantId_deletedAt_idx" ON "HrEmployee"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "HrEmployee_tenantId_userId_idx" ON "HrEmployee"("tenantId", "userId");
CREATE INDEX IF NOT EXISTS "HrEmployee_tenantId_active_idx" ON "HrEmployee"("tenantId", "active");
CREATE INDEX IF NOT EXISTS "HrEmployee_managerEmployeeId_idx" ON "HrEmployee"("managerEmployeeId");

ALTER TABLE "HrEmployee" DROP CONSTRAINT IF EXISTS "HrEmployee_tenantId_fkey";
ALTER TABLE "HrEmployee"
  ADD CONSTRAINT "HrEmployee_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrEmployee" DROP CONSTRAINT IF EXISTS "HrEmployee_userId_fkey";
ALTER TABLE "HrEmployee"
  ADD CONSTRAINT "HrEmployee_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "HrEmployee" DROP CONSTRAINT IF EXISTS "HrEmployee_managerEmployeeId_fkey";
ALTER TABLE "HrEmployee"
  ADD CONSTRAINT "HrEmployee_managerEmployeeId_fkey"
  FOREIGN KEY ("managerEmployeeId") REFERENCES "HrEmployee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Contracts (one current + history) ───────────────────────────────
CREATE TABLE IF NOT EXISTS "HrEmploymentContract" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "contractType" "HrContractType" NOT NULL DEFAULT 'CDI',
    "payRegime" "HrPayRegime" NOT NULL DEFAULT 'SALARIE',
    "paymentMode" "HrPaymentMode" NOT NULL DEFAULT 'TRANSFER',
    "jobTitle" TEXT NOT NULL DEFAULT '',
    "roleLabel" TEXT,
    "warehouseId" TEXT,
    "workTeamId" TEXT,
    "category" TEXT NOT NULL DEFAULT 'Non-cadre',
    "workRegime" "HrWorkRegime" NOT NULL DEFAULT 'H40',
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "trialEndDate" DATE,
    "baseSalaryMillimes" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'TND',
    -- Prestataire: matricule fiscal / patente + optional withholding override (bps).
    "fiscalId" TEXT,
    "feeWithholdingBps" INTEGER,
    "current" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HrEmploymentContract_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "HrEmploymentContract_tenantId_employeeId_idx"
  ON "HrEmploymentContract"("tenantId", "employeeId");
CREATE UNIQUE INDEX IF NOT EXISTS "HrEmploymentContract_one_current"
  ON "HrEmploymentContract"("employeeId") WHERE "current" = true;
CREATE INDEX IF NOT EXISTS "HrEmploymentContract_warehouseId_idx"
  ON "HrEmploymentContract"("warehouseId");
CREATE INDEX IF NOT EXISTS "HrEmploymentContract_workTeamId_idx"
  ON "HrEmploymentContract"("workTeamId");

ALTER TABLE "HrEmploymentContract" DROP CONSTRAINT IF EXISTS "HrEmploymentContract_tenantId_fkey";
ALTER TABLE "HrEmploymentContract"
  ADD CONSTRAINT "HrEmploymentContract_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrEmploymentContract" DROP CONSTRAINT IF EXISTS "HrEmploymentContract_employeeId_fkey";
ALTER TABLE "HrEmploymentContract"
  ADD CONSTRAINT "HrEmploymentContract_employeeId_fkey"
  FOREIGN KEY ("employeeId") REFERENCES "HrEmployee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "HrEmploymentContract" DROP CONSTRAINT IF EXISTS "HrEmploymentContract_warehouseId_fkey";
ALTER TABLE "HrEmploymentContract"
  ADD CONSTRAINT "HrEmploymentContract_warehouseId_fkey"
  FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "HrEmploymentContract" DROP CONSTRAINT IF EXISTS "HrEmploymentContract_workTeamId_fkey";
ALTER TABLE "HrEmploymentContract"
  ADD CONSTRAINT "HrEmploymentContract_workTeamId_fkey"
  FOREIGN KEY ("workTeamId") REFERENCES "WorkTeam"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "HrContractIndemnity" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "amountMillimes" INTEGER NOT NULL DEFAULT 0,
    "cnssSubject" BOOLEAN NOT NULL DEFAULT true,
    "taxable" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "HrContractIndemnity_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "HrContractIndemnity_contractId_idx" ON "HrContractIndemnity"("contractId");
ALTER TABLE "HrContractIndemnity" DROP CONSTRAINT IF EXISTS "HrContractIndemnity_contractId_fkey";
ALTER TABLE "HrContractIndemnity"
  ADD CONSTRAINT "HrContractIndemnity_contractId_fkey"
  FOREIGN KEY ("contractId") REFERENCES "HrEmploymentContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── Documents ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "HrEmployeeDocument" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "kind" "HrDocumentKind" NOT NULL,
    "label" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "HrEmployeeDocument_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "HrEmployeeDocument_employeeId_idx" ON "HrEmployeeDocument"("employeeId");
ALTER TABLE "HrEmployeeDocument" DROP CONSTRAINT IF EXISTS "HrEmployeeDocument_tenantId_fkey";
ALTER TABLE "HrEmployeeDocument"
  ADD CONSTRAINT "HrEmployeeDocument_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrEmployeeDocument" DROP CONSTRAINT IF EXISTS "HrEmployeeDocument_employeeId_fkey";
ALTER TABLE "HrEmployeeDocument"
  ADD CONSTRAINT "HrEmployeeDocument_employeeId_fkey"
  FOREIGN KEY ("employeeId") REFERENCES "HrEmployee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ── Payroll parameter sets (unique per tenant + effectiveFrom) ──────
-- overtimeRulesJson: bands + majorations (bps).
-- leaveAccrualJson: days/month by age band, max/year, carry-over cap, expiry month.
-- workingDaysJson: default Mon–Sat.
CREATE TABLE IF NOT EXISTS "HrPayrollParameterSet" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "status" "HrPayrollParamStatus" NOT NULL DEFAULT 'PENDING_ACCOUNTANT',
    "disclaimer" TEXT NOT NULL DEFAULT 'À valider par votre comptable',
    "validatedAt" TIMESTAMP(3),
    "validatedByUserId" TEXT,
    "cnssEmployeeBps" INTEGER NOT NULL,
    "cnssEmployerBps" INTEGER NOT NULL,
    "accidentBps" INTEGER NOT NULL,
    "tfpBps" INTEGER NOT NULL,
    "foprolosBps" INTEGER NOT NULL,
    "cssBps" INTEGER NOT NULL,
    "cssExemptAnnualNetMillimes" INTEGER NOT NULL,
    "professionalExpensesBps" INTEGER NOT NULL,
    "professionalExpensesAnnualCapMillimes" INTEGER NOT NULL,
    "headOfFamilyDeductionAnnualMillimes" INTEGER NOT NULL,
    "perChildDeductionAnnualMillimes" INTEGER NOT NULL,
    "irppBracketsJson" JSONB NOT NULL,
    "overtimeRulesJson" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "leaveAccrualJson" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "workingDaysJson" JSONB NOT NULL DEFAULT '["mon","tue","wed","thu","fri","sat"]'::jsonb,
    "sivpRulesJson" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "stageRulesJson" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "feeWithholdingDefaultBps" INTEGER NOT NULL DEFAULT 0,
    "smig40Millimes" INTEGER NOT NULL,
    "smig48Millimes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HrPayrollParameterSet_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "HrPayrollParameterSet_tenantId_effectiveFrom_key"
  ON "HrPayrollParameterSet"("tenantId", "effectiveFrom");
ALTER TABLE "HrPayrollParameterSet" DROP CONSTRAINT IF EXISTS "HrPayrollParameterSet_tenantId_fkey";
ALTER TABLE "HrPayrollParameterSet"
  ADD CONSTRAINT "HrPayrollParameterSet_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrPayrollParameterSet" DROP CONSTRAINT IF EXISTS "HrPayrollParameterSet_validatedByUserId_fkey";
ALTER TABLE "HrPayrollParameterSet"
  ADD CONSTRAINT "HrPayrollParameterSet_validatedByUserId_fkey"
  FOREIGN KEY ("validatedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Public holidays ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "HrPublicHoliday" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "nameFr" TEXT NOT NULL,
    "nameEn" TEXT,
    "nameAr" TEXT,
    "paid" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "HrPublicHoliday_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "HrPublicHoliday_tenantId_day_key" ON "HrPublicHoliday"("tenantId", "day");
ALTER TABLE "HrPublicHoliday" DROP CONSTRAINT IF EXISTS "HrPublicHoliday_tenantId_fkey";
ALTER TABLE "HrPublicHoliday"
  ADD CONSTRAINT "HrPublicHoliday_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── Leave types / requests ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "HrLeaveType" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "nameFr" TEXT NOT NULL,
    "nameEn" TEXT,
    "nameAr" TEXT,
    "paid" BOOLEAN NOT NULL DEFAULT true,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HrLeaveType_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "HrLeaveType_tenantId_key_key" ON "HrLeaveType"("tenantId", "key");
ALTER TABLE "HrLeaveType" DROP CONSTRAINT IF EXISTS "HrLeaveType_tenantId_fkey";
ALTER TABLE "HrLeaveType"
  ADD CONSTRAINT "HrLeaveType_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "HrLeaveRequest" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "leaveTypeId" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "days" DECIMAL(6,2) NOT NULL,
    "status" "HrLeaveRequestStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decidedByUserId" TEXT,
    "decisionNote" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HrLeaveRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "HrLeaveRequest_tenantId_status_idx" ON "HrLeaveRequest"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "HrLeaveRequest_tenantId_employeeId_idx" ON "HrLeaveRequest"("tenantId", "employeeId");
ALTER TABLE "HrLeaveRequest" DROP CONSTRAINT IF EXISTS "HrLeaveRequest_tenantId_fkey";
ALTER TABLE "HrLeaveRequest"
  ADD CONSTRAINT "HrLeaveRequest_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrLeaveRequest" DROP CONSTRAINT IF EXISTS "HrLeaveRequest_employeeId_fkey";
ALTER TABLE "HrLeaveRequest"
  ADD CONSTRAINT "HrLeaveRequest_employeeId_fkey"
  FOREIGN KEY ("employeeId") REFERENCES "HrEmployee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "HrLeaveRequest" DROP CONSTRAINT IF EXISTS "HrLeaveRequest_leaveTypeId_fkey";
ALTER TABLE "HrLeaveRequest"
  ADD CONSTRAINT "HrLeaveRequest_leaveTypeId_fkey"
  FOREIGN KEY ("leaveTypeId") REFERENCES "HrLeaveType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "HrLeaveRequest" DROP CONSTRAINT IF EXISTS "HrLeaveRequest_decidedByUserId_fkey";
ALTER TABLE "HrLeaveRequest"
  ADD CONSTRAINT "HrLeaveRequest_decidedByUserId_fkey"
  FOREIGN KEY ("decidedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Cached remaining days (derived from ledger; not the source of truth).
CREATE TABLE IF NOT EXISTS "HrLeaveBalance" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "leaveTypeId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "entitledDays" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "usedDays" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HrLeaveBalance_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "HrLeaveBalance_employee_type_year_key"
  ON "HrLeaveBalance"("employeeId", "leaveTypeId", "year");
ALTER TABLE "HrLeaveBalance" DROP CONSTRAINT IF EXISTS "HrLeaveBalance_tenantId_fkey";
ALTER TABLE "HrLeaveBalance"
  ADD CONSTRAINT "HrLeaveBalance_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrLeaveBalance" DROP CONSTRAINT IF EXISTS "HrLeaveBalance_employeeId_fkey";
ALTER TABLE "HrLeaveBalance"
  ADD CONSTRAINT "HrLeaveBalance_employeeId_fkey"
  FOREIGN KEY ("employeeId") REFERENCES "HrEmployee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrLeaveBalance" DROP CONSTRAINT IF EXISTS "HrLeaveBalance_leaveTypeId_fkey";
ALTER TABLE "HrLeaveBalance"
  ADD CONSTRAINT "HrLeaveBalance_leaveTypeId_fkey"
  FOREIGN KEY ("leaveTypeId") REFERENCES "HrLeaveType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Append-only leave ledger (source of truth for balances).
CREATE TABLE IF NOT EXISTS "HrLeaveLedger" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "leaveTypeId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "kind" "HrLeaveLedgerKind" NOT NULL,
    "days" DECIMAL(6,2) NOT NULL,
    "requestId" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdByUserId" TEXT,
    CONSTRAINT "HrLeaveLedger_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "HrLeaveLedger_employee_type_year_idx"
  ON "HrLeaveLedger"("employeeId", "leaveTypeId", "year");
ALTER TABLE "HrLeaveLedger" DROP CONSTRAINT IF EXISTS "HrLeaveLedger_tenantId_fkey";
ALTER TABLE "HrLeaveLedger"
  ADD CONSTRAINT "HrLeaveLedger_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrLeaveLedger" DROP CONSTRAINT IF EXISTS "HrLeaveLedger_employeeId_fkey";
ALTER TABLE "HrLeaveLedger"
  ADD CONSTRAINT "HrLeaveLedger_employeeId_fkey"
  FOREIGN KEY ("employeeId") REFERENCES "HrEmployee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "HrLeaveLedger" DROP CONSTRAINT IF EXISTS "HrLeaveLedger_leaveTypeId_fkey";
ALTER TABLE "HrLeaveLedger"
  ADD CONSTRAINT "HrLeaveLedger_leaveTypeId_fkey"
  FOREIGN KEY ("leaveTypeId") REFERENCES "HrLeaveType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "HrLeaveLedger" DROP CONSTRAINT IF EXISTS "HrLeaveLedger_requestId_fkey";
ALTER TABLE "HrLeaveLedger"
  ADD CONSTRAINT "HrLeaveLedger_requestId_fkey"
  FOREIGN KEY ("requestId") REFERENCES "HrLeaveRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION hr_leave_ledger_append_only()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'HrLeaveLedger is append-only: DELETE not allowed';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'HrLeaveLedger is append-only: UPDATE not allowed';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS hr_leave_ledger_no_update ON "HrLeaveLedger";
DROP TRIGGER IF EXISTS hr_leave_ledger_no_delete ON "HrLeaveLedger";
CREATE TRIGGER hr_leave_ledger_no_update
  BEFORE UPDATE ON "HrLeaveLedger"
  FOR EACH ROW EXECUTE FUNCTION hr_leave_ledger_append_only();
CREATE TRIGGER hr_leave_ledger_no_delete
  BEFORE DELETE ON "HrLeaveLedger"
  FOR EACH ROW EXECUTE FUNCTION hr_leave_ledger_append_only();

-- ── Variable primes (task pay) ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS "HrTaskPayRule" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "eventType" "HrTaskPayEventType" NOT NULL,
    "amountMillimes" INTEGER NOT NULL,
    "roleLabel" TEXT,
    "employeeId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HrTaskPayRule_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "HrTaskPayRule_tenantId_active_idx" ON "HrTaskPayRule"("tenantId", "active");
ALTER TABLE "HrTaskPayRule" DROP CONSTRAINT IF EXISTS "HrTaskPayRule_tenantId_fkey";
ALTER TABLE "HrTaskPayRule"
  ADD CONSTRAINT "HrTaskPayRule_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrTaskPayRule" DROP CONSTRAINT IF EXISTS "HrTaskPayRule_employeeId_fkey";
ALTER TABLE "HrTaskPayRule"
  ADD CONSTRAINT "HrTaskPayRule_employeeId_fkey"
  FOREIGN KEY ("employeeId") REFERENCES "HrEmployee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "HrTaskEarning" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "ruleId" TEXT,
    "eventType" "HrTaskPayEventType" NOT NULL,
    "amountMillimes" INTEGER NOT NULL,
    "status" "HrTaskEarningStatus" NOT NULL DEFAULT 'PENDING',
    "orderId" TEXT,
    "orderLabel" TEXT,
    "earnedAt" TIMESTAMP(3) NOT NULL,
    "payslipId" TEXT,
    "paidAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HrTaskEarning_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "HrTaskEarning_tenantId_employeeId_earnedAt_idx"
  ON "HrTaskEarning"("tenantId", "employeeId", "earnedAt");
ALTER TABLE "HrTaskEarning" DROP CONSTRAINT IF EXISTS "HrTaskEarning_tenantId_fkey";
ALTER TABLE "HrTaskEarning"
  ADD CONSTRAINT "HrTaskEarning_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrTaskEarning" DROP CONSTRAINT IF EXISTS "HrTaskEarning_employeeId_fkey";
ALTER TABLE "HrTaskEarning"
  ADD CONSTRAINT "HrTaskEarning_employeeId_fkey"
  FOREIGN KEY ("employeeId") REFERENCES "HrEmployee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "HrTaskEarning" DROP CONSTRAINT IF EXISTS "HrTaskEarning_ruleId_fkey";
ALTER TABLE "HrTaskEarning"
  ADD CONSTRAINT "HrTaskEarning_ruleId_fkey"
  FOREIGN KEY ("ruleId") REFERENCES "HrTaskPayRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Payroll runs + payslips ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "HrPayrollRun" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "periodMonth" DATE NOT NULL,
    "status" "HrPayrollRunStatus" NOT NULL DEFAULT 'DRAFT',
    "parameterSetId" TEXT,
    "parameterSnapshot" JSONB,
    "employeeCount" INTEGER NOT NULL DEFAULT 0,
    "grossTotalMillimes" INTEGER NOT NULL DEFAULT 0,
    "employerChargesMillimes" INTEGER NOT NULL DEFAULT 0,
    "netTotalMillimes" INTEGER NOT NULL DEFAULT 0,
    "paidAt" TIMESTAMP(3),
    "paymentMode" "HrPaymentMode",
    "lockedAt" TIMESTAMP(3),
    "lockedByUserId" TEXT,
    "validatedAt" TIMESTAMP(3),
    "validatedByUserId" TEXT,
    "note" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    CONSTRAINT "HrPayrollRun_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "HrPayrollRun_tenantId_periodMonth_key"
  ON "HrPayrollRun"("tenantId", "periodMonth");
ALTER TABLE "HrPayrollRun" DROP CONSTRAINT IF EXISTS "HrPayrollRun_tenantId_fkey";
ALTER TABLE "HrPayrollRun"
  ADD CONSTRAINT "HrPayrollRun_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrPayrollRun" DROP CONSTRAINT IF EXISTS "HrPayrollRun_parameterSetId_fkey";
ALTER TABLE "HrPayrollRun"
  ADD CONSTRAINT "HrPayrollRun_parameterSetId_fkey"
  FOREIGN KEY ("parameterSetId") REFERENCES "HrPayrollParameterSet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- linesJson: ordered bulletin rows { code, label, base, rate, amount, kind GAIN|RETENUE|PATRONAL, cnssSubject, taxable }
CREATE TABLE IF NOT EXISTS "HrPayslip" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "contractId" TEXT,
    "status" "HrPayrollRunStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "previousVersionId" TEXT,
    "reopenReason" TEXT,
    "isRegularisation" BOOLEAN NOT NULL DEFAULT false,
    "excluded" BOOLEAN NOT NULL DEFAULT false,
    "payRegime" "HrPayRegime" NOT NULL DEFAULT 'SALARIE',
    "paymentMode" "HrPaymentMode" NOT NULL DEFAULT 'TRANSFER',
    "paidAt" TIMESTAMP(3),
    "paidByUserId" TEXT,
    "chequeNumber" TEXT,
    "daysWorked" INTEGER NOT NULL DEFAULT 0,
    "absenceDays" INTEGER NOT NULL DEFAULT 0,
    "gross" INTEGER NOT NULL DEFAULT 0,
    "cnssEmployee" INTEGER NOT NULL DEFAULT 0,
    "taxable" INTEGER NOT NULL DEFAULT 0,
    "irpp" INTEGER NOT NULL DEFAULT 0,
    "css" INTEGER NOT NULL DEFAULT 0,
    "net" INTEGER NOT NULL DEFAULT 0,
    "advances" INTEGER NOT NULL DEFAULT 0,
    "netToPay" INTEGER NOT NULL DEFAULT 0,
    "cnssEmployer" INTEGER NOT NULL DEFAULT 0,
    "accident" INTEGER NOT NULL DEFAULT 0,
    "tfp" INTEGER NOT NULL DEFAULT 0,
    "foprolos" INTEGER NOT NULL DEFAULT 0,
    -- Prestataire fee bulletin extras
    "feeWithholding" INTEGER NOT NULL DEFAULT 0,
    "fiscalId" TEXT,
    "invoiceRef" TEXT,
    "linesJson" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "contractSnapshot" JSONB,
    "parameterSnapshot" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "pdfFileId" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'TND',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HrPayslip_pkey" PRIMARY KEY ("id")
);

-- One *current* payslip per employee per run; older versions keep previousVersionId chain.
CREATE UNIQUE INDEX IF NOT EXISTS "HrPayslip_runId_employeeId_current_key"
  ON "HrPayslip"("runId", "employeeId")
  WHERE "previousVersionId" IS NULL AND "excluded" = false;
CREATE INDEX IF NOT EXISTS "HrPayslip_previousVersionId_idx" ON "HrPayslip"("previousVersionId");
CREATE INDEX IF NOT EXISTS "HrPayslip_paymentMode_idx" ON "HrPayslip"("runId", "paymentMode");
ALTER TABLE "HrPayslip" DROP CONSTRAINT IF EXISTS "HrPayslip_tenantId_fkey";
ALTER TABLE "HrPayslip"
  ADD CONSTRAINT "HrPayslip_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrPayslip" DROP CONSTRAINT IF EXISTS "HrPayslip_runId_fkey";
ALTER TABLE "HrPayslip"
  ADD CONSTRAINT "HrPayslip_runId_fkey"
  FOREIGN KEY ("runId") REFERENCES "HrPayrollRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "HrPayslip" DROP CONSTRAINT IF EXISTS "HrPayslip_employeeId_fkey";
ALTER TABLE "HrPayslip"
  ADD CONSTRAINT "HrPayslip_employeeId_fkey"
  FOREIGN KEY ("employeeId") REFERENCES "HrEmployee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "HrPayslip" DROP CONSTRAINT IF EXISTS "HrPayslip_contractId_fkey";
ALTER TABLE "HrPayslip"
  ADD CONSTRAINT "HrPayslip_contractId_fkey"
  FOREIGN KEY ("contractId") REFERENCES "HrEmploymentContract"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "HrPayslip" DROP CONSTRAINT IF EXISTS "HrPayslip_previousVersionId_fkey";
ALTER TABLE "HrPayslip"
  ADD CONSTRAINT "HrPayslip_previousVersionId_fkey"
  FOREIGN KEY ("previousVersionId") REFERENCES "HrPayslip"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "HrPayslip" DROP CONSTRAINT IF EXISTS "HrPayslip_paidByUserId_fkey";
ALTER TABLE "HrPayslip"
  ADD CONSTRAINT "HrPayslip_paidByUserId_fkey"
  FOREIGN KEY ("paidByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Payroll edit audit (field-level before → after).
CREATE TABLE IF NOT EXISTS "HrPayslipEditLog" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "payslipId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "beforeJson" JSONB,
    "afterJson" JSONB,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HrPayslipEditLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "HrPayslipEditLog_payslipId_idx" ON "HrPayslipEditLog"("payslipId");
CREATE INDEX IF NOT EXISTS "HrPayslipEditLog_runId_idx" ON "HrPayslipEditLog"("runId");
ALTER TABLE "HrPayslipEditLog" DROP CONSTRAINT IF EXISTS "HrPayslipEditLog_tenantId_fkey";
ALTER TABLE "HrPayslipEditLog"
  ADD CONSTRAINT "HrPayslipEditLog_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrPayslipEditLog" DROP CONSTRAINT IF EXISTS "HrPayslipEditLog_payslipId_fkey";
ALTER TABLE "HrPayslipEditLog"
  ADD CONSTRAINT "HrPayslipEditLog_payslipId_fkey"
  FOREIGN KEY ("payslipId") REFERENCES "HrPayslip"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrPayslipEditLog" DROP CONSTRAINT IF EXISTS "HrPayslipEditLog_runId_fkey";
ALTER TABLE "HrPayslipEditLog"
  ADD CONSTRAINT "HrPayslipEditLog_runId_fkey"
  FOREIGN KEY ("runId") REFERENCES "HrPayrollRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "HrTaskEarning" DROP CONSTRAINT IF EXISTS "HrTaskEarning_payslipId_fkey";
ALTER TABLE "HrTaskEarning"
  ADD CONSTRAINT "HrTaskEarning_payslipId_fkey"
  FOREIGN KEY ("payslipId") REFERENCES "HrPayslip"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Advances & loans ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "HrAdvance" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "kind" "HrAdvanceKind" NOT NULL,
    "status" "HrAdvanceStatus" NOT NULL DEFAULT 'PENDING',
    "principalMillimes" INTEGER NOT NULL,
    "remainingMillimes" INTEGER NOT NULL,
    "monthlyRepayMillimes" INTEGER NOT NULL DEFAULT 0,
    "approvedAt" TIMESTAMP(3),
    "approvedByUserId" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HrAdvance_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "HrAdvance_tenantId_employeeId_idx" ON "HrAdvance"("tenantId", "employeeId");
ALTER TABLE "HrAdvance" DROP CONSTRAINT IF EXISTS "HrAdvance_tenantId_fkey";
ALTER TABLE "HrAdvance"
  ADD CONSTRAINT "HrAdvance_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrAdvance" DROP CONSTRAINT IF EXISTS "HrAdvance_employeeId_fkey";
ALTER TABLE "HrAdvance"
  ADD CONSTRAINT "HrAdvance_employeeId_fkey"
  FOREIGN KEY ("employeeId") REFERENCES "HrEmployee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "HrAdvanceInstallment" (
    "id" TEXT NOT NULL,
    "advanceId" TEXT NOT NULL,
    "periodMonth" DATE NOT NULL,
    "amountMillimes" INTEGER NOT NULL,
    "paid" BOOLEAN NOT NULL DEFAULT false,
    "payslipId" TEXT,
    CONSTRAINT "HrAdvanceInstallment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "HrAdvanceInstallment_advanceId_idx" ON "HrAdvanceInstallment"("advanceId");
ALTER TABLE "HrAdvanceInstallment" DROP CONSTRAINT IF EXISTS "HrAdvanceInstallment_advanceId_fkey";
ALTER TABLE "HrAdvanceInstallment"
  ADD CONSTRAINT "HrAdvanceInstallment_advanceId_fkey"
  FOREIGN KEY ("advanceId") REFERENCES "HrAdvance"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrAdvanceInstallment" DROP CONSTRAINT IF EXISTS "HrAdvanceInstallment_payslipId_fkey";
ALTER TABLE "HrAdvanceInstallment"
  ADD CONSTRAINT "HrAdvanceInstallment_payslipId_fkey"
  FOREIGN KEY ("payslipId") REFERENCES "HrPayslip"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Exports (virement / CNSS / retenues) ────────────────────────────
CREATE TABLE IF NOT EXISTS "HrPayrollExport" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "kind" "HrPayrollExportKind" NOT NULL,
    "storageKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdByUserId" TEXT,
    CONSTRAINT "HrPayrollExport_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "HrPayrollExport_runId_idx" ON "HrPayrollExport"("runId");
ALTER TABLE "HrPayrollExport" DROP CONSTRAINT IF EXISTS "HrPayrollExport_tenantId_fkey";
ALTER TABLE "HrPayrollExport"
  ADD CONSTRAINT "HrPayrollExport_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrPayrollExport" DROP CONSTRAINT IF EXISTS "HrPayrollExport_runId_fkey";
ALTER TABLE "HrPayrollExport"
  ADD CONSTRAINT "HrPayrollExport_runId_fkey"
  FOREIGN KEY ("runId") REFERENCES "HrPayrollRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── Presence (phase 3) ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "HrPresenceDay" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "workedMinutes" INTEGER NOT NULL DEFAULT 0,
    "breakMinutes" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HrPresenceDay_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "HrPresenceDay_employeeId_day_key" ON "HrPresenceDay"("employeeId", "day");
ALTER TABLE "HrPresenceDay" DROP CONSTRAINT IF EXISTS "HrPresenceDay_tenantId_fkey";
ALTER TABLE "HrPresenceDay"
  ADD CONSTRAINT "HrPresenceDay_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrPresenceDay" DROP CONSTRAINT IF EXISTS "HrPresenceDay_employeeId_fkey";
ALTER TABLE "HrPresenceDay"
  ADD CONSTRAINT "HrPresenceDay_employeeId_fkey"
  FOREIGN KEY ("employeeId") REFERENCES "HrEmployee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "HrPresenceEvent" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "kind" "HrPresenceEventKind" NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HrPresenceEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "HrPresenceEvent_tenantId_employeeId_at_idx"
  ON "HrPresenceEvent"("tenantId", "employeeId", "at");
ALTER TABLE "HrPresenceEvent" DROP CONSTRAINT IF EXISTS "HrPresenceEvent_tenantId_fkey";
ALTER TABLE "HrPresenceEvent"
  ADD CONSTRAINT "HrPresenceEvent_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrPresenceEvent" DROP CONSTRAINT IF EXISTS "HrPresenceEvent_employeeId_fkey";
ALTER TABLE "HrPresenceEvent"
  ADD CONSTRAINT "HrPresenceEvent_employeeId_fkey"
  FOREIGN KEY ("employeeId") REFERENCES "HrEmployee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
