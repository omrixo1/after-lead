/** Shared HR API contract (mock + future `/hr/*`). Money = millimes (Int). */

export type HrContractType =
  | 'CDI'
  | 'CDD'
  | 'INTERNSHIP'
  | 'FREELANCE'
  | 'SIVP'
  | 'KARAMA'
  | 'OTHER'

export type HrWorkRegime = 40 | 48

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
  /** Soft status for the sheet badge; `active` stays the list toggle. */
  status: HrEmployeeStatus
  active: boolean
  notes: string | null
  createdAt: string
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
  paid: boolean
  requiresApproval: boolean
  sortOrder: number
  active: boolean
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
}

export type PatchHrSettingsInput = Partial<HrSettings>

/** Monthly payroll run lifecycle (employee salary, not per-order earnings). */
export type HrPayrollRunStatus =
  | 'DRAFT'
  | 'CALCULATED'
  | 'VERIFIED'
  | 'VALIDATED'
  | 'PAID'

export type HrPayslipLineStatus = 'DRAFT' | 'CALCULATED' | 'VERIFIED' | 'VALIDATED' | 'PAID'

export type HrPaymentMode = 'TRANSFER' | 'CASH' | 'CHEQUE'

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
  paidAt: string | null
  paymentMode: HrPaymentMode | null
  createdAt: string
  updatedAt: string
}

export type HrPayslipLine = {
  id: string
  runId: string
  employeeId: string
  employeeName: string
  contractType: HrContractType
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
  grossMillimes: number
  taxableMillimes: number
  statutoryNetMillimes: number
  netMillimes: number
  employerChargesMillimes: number
  /** Ordered bulletin rows for PDF / drawer (GAIN | RETENUE | PATRONAL). */
  linesJson: Array<{
    code: string
    label: string
    base: number | null
    rate: number | null
    amount: number
    kind: 'GAIN' | 'RETENUE' | 'PATRONAL'
    cnssSubject: boolean
    taxable: boolean
  }>
  parameterSnapshot: import('@/lib/hr-payroll-params').HrPayrollParameterSet
  status: HrPayslipLineStatus
}

export type HrPayrollRunDetail = HrPayrollRun & {
  lines: HrPayslipLine[]
  summary: {
    grossMillimes: number
    cnssEmployeeMillimes: number
    irppCssMillimes: number
    employerChargesMillimes: number
    netMillimes: number
  }
}

export type MarkHrPayrollPaidInput = {
  paidAt: string
  paymentMode: HrPaymentMode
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
