-- HR module (phases 1–3). Additive only. Not applied until product OK + deploy.
-- Money columns are millimes (Int): 1 TND = 1000.
-- Phase 1: directory, leave, settings, task-pay rules + earnings.
-- Phase 2: payslip periods / lines (fed by task earnings + base salary).
-- Phase 3: presence / attendance clocks.

-- ── Enums ───────────────────────────────────────────────────────────
CREATE TYPE "HrContractType" AS ENUM ('CDI', 'CDD', 'INTERNSHIP', 'FREELANCE', 'OTHER');
CREATE TYPE "HrLeaveRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');
CREATE TYPE "HrTaskPayEventType" AS ENUM (
  'ORDER_CREATED',
  'ORDER_CONFIRMED',
  'ORDER_PACKED',
  'ORDER_SHIPPED',
  'ORDER_DELIVERED',
  'ORDER_CANCELLED',
  'DELIVERY_ATTEMPT_FAILED',
  'RETURN_HANDLED'
);
CREATE TYPE "HrTaskEarningStatus" AS ENUM ('PENDING', 'INCLUDED', 'PAID', 'VOID');
CREATE TYPE "HrPayslipStatus" AS ENUM ('DRAFT', 'APPROVED', 'PAID', 'VOID');
CREATE TYPE "HrPresenceEventKind" AS ENUM ('CLOCK_IN', 'CLOCK_OUT', 'BREAK_START', 'BREAK_END');

-- ── Phase 1: settings ───────────────────────────────────────────────
CREATE TABLE "TenantHrSettings" (
    "tenantId" TEXT NOT NULL,
    "leaveYearStartMonth" INTEGER NOT NULL DEFAULT 1,
    "defaultAnnualLeaveDays" INTEGER NOT NULL DEFAULT 18,
    "taskPayEnabled" BOOLEAN NOT NULL DEFAULT true,
    "payrollVisibleToAdmins" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TenantHrSettings_pkey" PRIMARY KEY ("tenantId")
);

ALTER TABLE "TenantHrSettings"
  ADD CONSTRAINT "TenantHrSettings_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── Phase 1: employees ──────────────────────────────────────────────
CREATE TABLE "HrEmployee" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT,
    "fullName" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "jobTitle" TEXT NOT NULL DEFAULT '',
    "roleLabel" TEXT,
    "contractType" "HrContractType" NOT NULL DEFAULT 'CDI',
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "baseSalaryMillimes" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'TND',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HrEmployee_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "HrEmployee_tenantId_deletedAt_idx" ON "HrEmployee"("tenantId", "deletedAt");
CREATE INDEX "HrEmployee_tenantId_userId_idx" ON "HrEmployee"("tenantId", "userId");
CREATE INDEX "HrEmployee_tenantId_active_idx" ON "HrEmployee"("tenantId", "active");

ALTER TABLE "HrEmployee"
  ADD CONSTRAINT "HrEmployee_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "HrEmployee"
  ADD CONSTRAINT "HrEmployee_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Phase 1: leave types / balances / requests ──────────────────────
CREATE TABLE "HrLeaveType" (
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

CREATE UNIQUE INDEX "HrLeaveType_tenantId_key_key" ON "HrLeaveType"("tenantId", "key");
CREATE INDEX "HrLeaveType_tenantId_deletedAt_idx" ON "HrLeaveType"("tenantId", "deletedAt");

ALTER TABLE "HrLeaveType"
  ADD CONSTRAINT "HrLeaveType_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "HrLeaveBalance" (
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

CREATE UNIQUE INDEX "HrLeaveBalance_employee_type_year_key"
  ON "HrLeaveBalance"("employeeId", "leaveTypeId", "year");
CREATE INDEX "HrLeaveBalance_tenantId_year_idx" ON "HrLeaveBalance"("tenantId", "year");

ALTER TABLE "HrLeaveBalance"
  ADD CONSTRAINT "HrLeaveBalance_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrLeaveBalance"
  ADD CONSTRAINT "HrLeaveBalance_employeeId_fkey"
  FOREIGN KEY ("employeeId") REFERENCES "HrEmployee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrLeaveBalance"
  ADD CONSTRAINT "HrLeaveBalance_leaveTypeId_fkey"
  FOREIGN KEY ("leaveTypeId") REFERENCES "HrLeaveType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "HrLeaveRequest" (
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

CREATE INDEX "HrLeaveRequest_tenantId_status_idx" ON "HrLeaveRequest"("tenantId", "status");
CREATE INDEX "HrLeaveRequest_tenantId_employeeId_idx" ON "HrLeaveRequest"("tenantId", "employeeId");
CREATE INDEX "HrLeaveRequest_tenantId_startDate_idx" ON "HrLeaveRequest"("tenantId", "startDate");

ALTER TABLE "HrLeaveRequest"
  ADD CONSTRAINT "HrLeaveRequest_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrLeaveRequest"
  ADD CONSTRAINT "HrLeaveRequest_employeeId_fkey"
  FOREIGN KEY ("employeeId") REFERENCES "HrEmployee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrLeaveRequest"
  ADD CONSTRAINT "HrLeaveRequest_leaveTypeId_fkey"
  FOREIGN KEY ("leaveTypeId") REFERENCES "HrLeaveType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "HrLeaveRequest"
  ADD CONSTRAINT "HrLeaveRequest_decidedByUserId_fkey"
  FOREIGN KEY ("decidedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Phase 1: task pay (feeds phase-2 payslips) ──────────────────────
CREATE TABLE "HrTaskPayRule" (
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

CREATE INDEX "HrTaskPayRule_tenantId_active_idx" ON "HrTaskPayRule"("tenantId", "active");
CREATE INDEX "HrTaskPayRule_tenantId_eventType_idx" ON "HrTaskPayRule"("tenantId", "eventType");

ALTER TABLE "HrTaskPayRule"
  ADD CONSTRAINT "HrTaskPayRule_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrTaskPayRule"
  ADD CONSTRAINT "HrTaskPayRule_employeeId_fkey"
  FOREIGN KEY ("employeeId") REFERENCES "HrEmployee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "HrTaskEarning" (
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

CREATE INDEX "HrTaskEarning_tenantId_status_idx" ON "HrTaskEarning"("tenantId", "status");
CREATE INDEX "HrTaskEarning_tenantId_employeeId_earnedAt_idx" ON "HrTaskEarning"("tenantId", "employeeId", "earnedAt");
CREATE INDEX "HrTaskEarning_tenantId_payslipId_idx" ON "HrTaskEarning"("tenantId", "payslipId");

ALTER TABLE "HrTaskEarning"
  ADD CONSTRAINT "HrTaskEarning_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrTaskEarning"
  ADD CONSTRAINT "HrTaskEarning_employeeId_fkey"
  FOREIGN KEY ("employeeId") REFERENCES "HrEmployee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrTaskEarning"
  ADD CONSTRAINT "HrTaskEarning_ruleId_fkey"
  FOREIGN KEY ("ruleId") REFERENCES "HrTaskPayRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Phase 2: payslips ───────────────────────────────────────────────
CREATE TABLE "HrPayslipPeriod" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "periodMonth" DATE NOT NULL,
    "status" "HrPayslipStatus" NOT NULL DEFAULT 'DRAFT',
    "lockedAt" TIMESTAMP(3),
    "note" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    CONSTRAINT "HrPayslipPeriod_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "HrPayslipPeriod_tenantId_periodMonth_key"
  ON "HrPayslipPeriod"("tenantId", "periodMonth");
CREATE INDEX "HrPayslipPeriod_tenantId_deletedAt_idx" ON "HrPayslipPeriod"("tenantId", "deletedAt");

ALTER TABLE "HrPayslipPeriod"
  ADD CONSTRAINT "HrPayslipPeriod_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "HrPayslip" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "status" "HrPayslipStatus" NOT NULL DEFAULT 'DRAFT',
    "baseSalaryMillimes" INTEGER NOT NULL DEFAULT 0,
    "taskPayMillimes" INTEGER NOT NULL DEFAULT 0,
    "bonusMillimes" INTEGER NOT NULL DEFAULT 0,
    "deductionMillimes" INTEGER NOT NULL DEFAULT 0,
    "netMillimes" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'TND',
    "paidAt" TIMESTAMP(3),
    "breakdownJson" JSONB,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HrPayslip_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "HrPayslip_periodId_employeeId_key" ON "HrPayslip"("periodId", "employeeId");
CREATE INDEX "HrPayslip_tenantId_status_idx" ON "HrPayslip"("tenantId", "status");

ALTER TABLE "HrPayslip"
  ADD CONSTRAINT "HrPayslip_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrPayslip"
  ADD CONSTRAINT "HrPayslip_periodId_fkey"
  FOREIGN KEY ("periodId") REFERENCES "HrPayslipPeriod"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrPayslip"
  ADD CONSTRAINT "HrPayslip_employeeId_fkey"
  FOREIGN KEY ("employeeId") REFERENCES "HrEmployee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Optional link from earnings → payslip (phase 2 include).
ALTER TABLE "HrTaskEarning"
  ADD CONSTRAINT "HrTaskEarning_payslipId_fkey"
  FOREIGN KEY ("payslipId") REFERENCES "HrPayslip"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "HrPayslipLine" (
    "id" TEXT NOT NULL,
    "payslipId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "amountMillimes" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HrPayslipLine_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "HrPayslipLine_payslipId_idx" ON "HrPayslipLine"("payslipId");

ALTER TABLE "HrPayslipLine"
  ADD CONSTRAINT "HrPayslipLine_payslipId_fkey"
  FOREIGN KEY ("payslipId") REFERENCES "HrPayslip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── Phase 3: presence ───────────────────────────────────────────────
CREATE TABLE "HrPresenceDay" (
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

CREATE UNIQUE INDEX "HrPresenceDay_employeeId_day_key" ON "HrPresenceDay"("employeeId", "day");
CREATE INDEX "HrPresenceDay_tenantId_day_idx" ON "HrPresenceDay"("tenantId", "day");

ALTER TABLE "HrPresenceDay"
  ADD CONSTRAINT "HrPresenceDay_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrPresenceDay"
  ADD CONSTRAINT "HrPresenceDay_employeeId_fkey"
  FOREIGN KEY ("employeeId") REFERENCES "HrEmployee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "HrPresenceEvent" (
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

CREATE INDEX "HrPresenceEvent_tenantId_employeeId_at_idx"
  ON "HrPresenceEvent"("tenantId", "employeeId", "at");

ALTER TABLE "HrPresenceEvent"
  ADD CONSTRAINT "HrPresenceEvent_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HrPresenceEvent"
  ADD CONSTRAINT "HrPresenceEvent_employeeId_fkey"
  FOREIGN KEY ("employeeId") REFERENCES "HrEmployee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
