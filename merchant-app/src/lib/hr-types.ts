/** Shared HR API contract (mock + future `/hr/*`). Money = millimes (Int). */

import type { HrPayrollParameterSet } from './hr-payroll-params'

export type HrContractType =
  | 'CDI'
  | 'CDD'
  | 'INTERNSHIP'
  | 'FREELANCE'
  | 'CIVP'
  | 'KARAMA'
  | 'OTHER'

export type HrWorkRegime = 40 | 48

/** How the worker is paid / declared (independent of contract type). */
export type HrPayRegime = 'SALARIE' | 'CIVP' | 'STAGE' | 'PRESTATAIRE'

export type HrPaymentMode = 'TRANSFER' | 'CASH' | 'CHEQUE'

/** Employment lifecycle shown on the employee sheet (Shopify-style badge). */
export type HrEmployeeStatus = 'ACTIVE' | 'ON_LEAVE' | 'SUSPENDED' | 'LEFT'

export type HrIndemnity = {
  id: string
  label: string
  amountMillimes: number
  cnssSubject: boolean
  taxable: boolean
}

export type HrContractHistoryEntry = {
  id: string
  contractType: HrContractType
  jobTitle: string
  startDate: string
  endDate: string | null
}

export type HrLeaveRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'

export type HrTaskPayEventType =
  | 'ORDER_CREATED'
  | 'ORDER_CONFIRMED'
  | 'ORDER_PACKED'
  | 'ORDER_SHIPPED'
  | 'ORDER_DELIVERED'
  | 'ORDER_CANCELLED'
  | 'DELIVERY_ATTEMPT_FAILED'
  | 'RETURN_HANDLED'

export type HrTaskEarningStatus = 'PENDING' | 'INCLUDED' | 'PAID' | 'VOID'

/** App membership role (same set as Réglages › Équipe). */
export type HrAppAccessRole = 'OWNER' | 'TENANT_ADMIN' | 'AGENT' | 'PREPARATEUR' | 'COURIER'

export type HrAppAccessState = 'NONE' | 'LINKED' | 'INVITED' | 'DISABLED'

/** Linked / invited / disabled app account on an HR employee sheet. */
export type HrAppAccess = {
  state: HrAppAccessState
  userId: string | null
  membershipId: string | null
  fullName: string | null
  email: string | null
  avatarUrl: string | null
  role: HrAppAccessRole | null
  /** true = toutes les boutiques (admins always all). */
  allBrands: boolean
  boutiqueIds: string[]
  boutiqueLabels: string[]
  lastActiveAt: string | null
  invitedAt: string | null
  invitationId: string | null
  disabledAt: string | null
}

export type HrLinkableMember = {
  userId: string
  membershipId: string
  fullName: string
  email: string
  avatarUrl: string | null
  role: HrAppAccessRole
  allBrands: boolean
  boutiqueIds: string[]
  boutiqueLabels: string[]
  lastActiveAt: string | null
}

export type HrInviteAppAccessInput = {
  email: string
  role: Exclude<HrAppAccessRole, 'OWNER'>
  allBrands: boolean
  boutiqueIds: string[]
}

export type HrUpdateAppAccessInput = {
  role: Exclude<HrAppAccessRole, 'OWNER'>
  allBrands: boolean
  boutiqueIds: string[]
}

export type HrEmployeeActivityKind =
  | 'APP_LINKED'
  | 'APP_UNLINKED'
  | 'APP_INVITED'
  | 'APP_INVITE_RESENT'
  | 'APP_INVITE_CANCELLED'
  | 'APP_ROLE_CHANGED'
  | 'APP_BRANDS_CHANGED'
  | 'APP_DISABLED'
  | 'APP_ENABLED'
  | 'STATUS_CHANGED'
  | 'CREATED'
  | 'UPDATED'

export type HrEmployeeActivityEntry = {
  id: string
  at: string
  kind: HrEmployeeActivityKind
  actorName: string
  /** Interpolation for `hr.employees.activity.<kind>`. */
  meta?: Record<string, string | number>
}

export type HrEmployee = {
  id: string
  userId: string | null
  firstName: string
  lastName: string
  /** Derived display name (`firstName lastName`). */
  fullName: string
  email: string | null
  phone: string | null
  birthDate: string | null
  /** Raw CIN; UI masks until « Afficher ». */
  cin: string | null
  address: string | null
  photoUrl: string | null
  jobTitle: string
  roleLabel: string | null
  /** Display label until live API resolves WorkTeam. */
  teamLabel: string | null
  /** Display label until live API resolves Warehouse. */
  warehouseLabel: string | null
  warehouseId: string | null
  workTeamId: string | null
  contractType: HrContractType
  payRegime: HrPayRegime
  paymentMode: HrPaymentMode
  startDate: string
  endDate: string | null
  trialEndDate: string | null
  hireDate: string | null
  seniorityDate: string | null
  leftAt: string | null
  leftReason: string | null
  managerEmployeeId: string | null
  category: string
  workRegimeHours: HrWorkRegime
  baseSalaryMillimes: number
  currency: string
  indemnities: HrIndemnity[]
  contractHistory: HrContractHistoryEntry[]
  isHeadOfHousehold: boolean
  childrenCount: number
  emergencyName: string | null
  emergencyPhone: string | null
  bankName: string | null
  iban: string | null
  /** Prestataire: matricule fiscal / patente. */
  fiscalId: string | null
  feeWithholdingBps: number | null
  /** Soft status for the sheet badge; `active` stays the list toggle. */
  status: HrEmployeeStatus
  active: boolean
  notes: string | null
  /** App account link / invite (Réglages › Équipe membership). */
  appAccess: HrAppAccess
  /** Employee sheet Historique tab (access + profile events). */
  activityLog: HrEmployeeActivityEntry[]
  createdAt: string
}

/** Thrown by HR access mutations (mock + future API). */
export class HrAccessError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.name = 'HrAccessError'
    this.code = code
  }
}

export type UpsertHrEmployeeInput = {
  firstName: string
  lastName: string
  email?: string | null
  phone?: string | null
  birthDate?: string | null
  cin?: string | null
  address?: string | null
  photoUrl?: string | null
  jobTitle: string
  roleLabel?: string | null
  teamLabel?: string | null
  warehouseLabel?: string | null
  warehouseId?: string | null
  workTeamId?: string | null
  contractType: HrContractType
  payRegime?: HrPayRegime
  paymentMode?: HrPaymentMode
  startDate: string
  endDate?: string | null
  trialEndDate?: string | null
  hireDate?: string | null
  seniorityDate?: string | null
  leftAt?: string | null
  leftReason?: string | null
  managerEmployeeId?: string | null
  category?: string
  workRegimeHours?: HrWorkRegime
  baseSalaryMillimes: number
  indemnities?: HrIndemnity[]
  isHeadOfHousehold?: boolean
  childrenCount?: number
  emergencyName?: string | null
  emergencyPhone?: string | null
  bankName?: string | null
  iban?: string | null
  fiscalId?: string | null
  feeWithholdingBps?: number | null
  status?: HrEmployeeStatus
  active?: boolean
  notes?: string | null
}

export type HrLeaveType = {
  id: string
  key: string
  nameFr: string
  nameEn: string | null
  nameAr: string | null
  /** Hex or CSS color for calendar bars. */
  color: string
  paid: boolean
  /** When true, approved days reduce the leave balance. */
  deductsBalance: boolean
  requiresApproval: boolean
  /** When true, new request UI asks for a document. */
  requiresDocument: boolean
  sortOrder: number
  active: boolean
}

export type UpsertHrLeaveTypeInput = {
  key: string
  nameFr: string
  nameEn?: string | null
  nameAr?: string | null
  color: string
  paid: boolean
  deductsBalance: boolean
  requiresApproval: boolean
  requiresDocument: boolean
  sortOrder?: number
  active?: boolean
}

export type HrPublicHolidayKind = 'FIXED' | 'RELIGIOUS'

export type HrPublicHoliday = {
  id: string
  /** YYYY-MM-DD */
  date: string
  year: number
  nameFr: string
  nameEn: string | null
  nameAr: string | null
  kind: HrPublicHolidayKind
}

export type UpsertHrPublicHolidayInput = {
  date: string
  nameFr: string
  nameEn?: string | null
  nameAr?: string | null
  kind: HrPublicHolidayKind
}

export type HrLeaveBalance = {
  id: string
  employeeId: string
  leaveTypeId: string
  year: number
  entitledDays: number
  usedDays: number
  remainingDays: number
  leaveTypeKey: string
  employeeName: string
}

export type HrLeaveRequest = {
  id: string
  employeeId: string
  employeeName: string
  leaveTypeId: string
  leaveTypeKey: string
  startDate: string
  endDate: string
  days: number
  status: HrLeaveRequestStatus
  reason: string | null
  createdAt: string
}

export type CreateHrLeaveRequestInput = {
  employeeId: string
  leaveTypeId: string
  startDate: string
  endDate: string
  days: number
  reason?: string | null
}

export type HrTaskPayRule = {
  id: string
  name: string
  eventType: HrTaskPayEventType
  amountMillimes: number
  roleLabel: string | null
  employeeId: string | null
  employeeName: string | null
  active: boolean
  createdAt: string
}

export type UpsertHrTaskPayRuleInput = {
  name: string
  eventType: HrTaskPayEventType
  amountMillimes: number
  roleLabel?: string | null
  employeeId?: string | null
  active?: boolean
}

export type HrTaskEarning = {
  id: string
  employeeId: string
  employeeName: string
  ruleId: string | null
  eventType: HrTaskPayEventType
  amountMillimes: number
  status: HrTaskEarningStatus
  orderId: string | null
  orderLabel: string | null
  earnedAt: string
  payslipId: string | null
}

export type HrSettings = {
  leaveYearStartMonth: number
  defaultAnnualLeaveDays: number
  /** « Primes variables » (ex-task pay). Off by default in product; mock may seed on. */
  taskPayEnabled: boolean
  payrollVisibleToAdmins: boolean
  /** App roles that can open Paie (in addition to owner / RH). */
  payrollViewerRoles: HrAppAccessRole[]
}

export type PatchHrSettingsInput = Partial<HrSettings>

export type CreateHrPayrollParameterSetInput = {
  /** YYYY-MM-DD — clones the latest set as a new PENDING draft. */
  effectiveFrom: string
}

export type PatchHrPayrollParameterSetInput = Partial<
  Omit<HrPayrollParameterSet, 'id' | 'status' | 'validatedBy' | 'validatedAt' | 'disclaimer'>
>

export type { HrPayrollParameterSet }

/** Monthly payroll run lifecycle (employee salary, not per-order earnings). */
export type HrPayrollRunStatus =
  | 'DRAFT'
  | 'CALCULATED'
  | 'VERIFIED'
  | 'VALIDATED'
  | 'PAID'

export type HrPayslipLineStatus = 'DRAFT' | 'CALCULATED' | 'VERIFIED' | 'VALIDATED' | 'PAID'

export type HrPayslipLineKind = 'GAIN' | 'RETENUE' | 'PATRONAL'

export type HrPayslipJsonLine = {
  code: string
  label: string
  base: number | null
  rate: number | null
  amount: number
  kind: HrPayslipLineKind
  cnssSubject: boolean
  taxable: boolean
  /** Manual lines added in an editable run. */
  manual?: boolean
}

export type HrPayrollEmployeeProfile = {
  cinMasked: string
  cnssMasked: string
  category: string
  workRegimeHours: HrWorkRegime
  transportIndemnityMillimes: number
  presenceBonusMillimes: number
}

export type HrPayrollRun = {
  id: string
  /** YYYY-MM */
  periodMonth: string
  status: HrPayrollRunStatus
  employeeCount: number
  grossTotalMillimes: number
  employerChargesMillimes: number
  netTotalMillimes: number
  salariedNetMillimes: number
  prestataireNetMillimes: number
  byPaymentMode: Record<HrPaymentMode, number>
  paidAt: string | null
  paymentMode: HrPaymentMode | null
  lockedAt: string | null
  lockedByName: string | null
  createdAt: string
  updatedAt: string
}

export type HrPayslipLine = {
  id: string
  runId: string
  employeeId: string
  employeeName: string
  contractType: HrContractType
  payRegime: HrPayRegime
  paymentMode: HrPaymentMode
  jobTitle: string
  profile: HrPayrollEmployeeProfile
  startDate: string
  daysWorked: number
  absenceDays: number
  baseSalaryMillimes: number
  transportMillimes: number
  presenceMillimes: number
  overtimeMillimes: number
  /** Sum of variable primes (task pay) for the month — one line on the bulletin. */
  variablePrimesMillimes: number
  exceptionalBonusMillimes: number
  unpaidAbsenceMillimes: number
  advancesMillimes: number
  loanRepayMillimes: number
  cnssEmployeeMillimes: number
  irppMillimes: number
  cssMillimes: number
  cnssEmployerMillimes: number
  workplaceAccidentMillimes: number
  tfpMillimes: number
  foprolosMillimes: number
  feeWithholdingMillimes: number
  fiscalId: string | null
  invoiceRef: string | null
  grossMillimes: number
  taxableMillimes: number
  statutoryNetMillimes: number
  netMillimes: number
  employerChargesMillimes: number
  excluded: boolean
  version: number
  previousVersionId: string | null
  reopenReason: string | null
  isRegularisation: boolean
  paidAt: string | null
  paidByName: string | null
  chequeNumber: string | null
  /** Last edit banner: net before → after. */
  lastRecalc: { beforeNet: number; afterNet: number; at: string } | null
  linesJson: HrPayslipJsonLine[]
  parameterSnapshot: import('@/lib/hr-payroll-params').HrPayrollParameterSet
  status: HrPayslipLineStatus
}

export type HrPayrollRunDetail = HrPayrollRun & {
  lines: HrPayslipLine[]
  /** Older versions kept read-only (keyed by current payslip id). */
  versionHistory: Record<string, HrPayslipLine[]>
  activityLog: HrPayrollActivityEntry[]
  summary: {
    grossMillimes: number
    cnssEmployeeMillimes: number
    irppCssMillimes: number
    employerChargesMillimes: number
    netMillimes: number
    salariedNetMillimes: number
    prestataireNetMillimes: number
    byPaymentMode: Record<HrPaymentMode, number>
  }
}

export type HrPayrollActivityEntry = {
  id: string
  payslipId: string | null
  field: string
  before: string
  after: string
  userName: string
  at: string
}

export type PatchHrPayslipInput = {
  daysWorked?: number
  absenceDays?: number
  unpaidAbsenceMillimes?: number
  overtimeMillimes?: number
  exceptionalBonusMillimes?: number
  variablePrimesMillimes?: number
  advancesMillimes?: number
  loanRepayMillimes?: number
  paymentMode?: HrPaymentMode
  invoiceRef?: string | null
  excluded?: boolean
  manualLine?: { label: string; kind: 'GAIN' | 'RETENUE'; amountMillimes: number; cnssSubject: boolean; taxable: boolean }
}

export type MarkHrPayrollPaidInput = {
  paidAt: string
  paymentMode?: HrPaymentMode
  /** Pay a subset of lines (partial). */
  payslipIds?: string[]
  chequeNumber?: string | null
}

export type ReopenHrPayrollInput = {
  reason: string
}

export type HrAdvanceStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'ACTIVE' | 'CLOSED'

export type HrAdvanceKind = 'ADVANCE' | 'LOAN'

export type HrAdvance = {
  id: string
  employeeId: string
  employeeName: string
  kind: HrAdvanceKind
  status: HrAdvanceStatus
  principalMillimes: number
  remainingMillimes: number
  monthlyRepayMillimes: number
  approvedAt: string | null
  note: string | null
  createdAt: string
  schedule: Array<{ month: string; amountMillimes: number; paid: boolean }>
}
