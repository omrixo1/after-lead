/** Shared HR API contract (mock + future `/hr/*`). Money = millimes (Int). */

export type HrContractType = 'CDI' | 'CDD' | 'INTERNSHIP' | 'FREELANCE' | 'OTHER'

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
  fullName: string
  email: string | null
  phone: string | null
  jobTitle: string
  roleLabel: string | null
  contractType: HrContractType
  startDate: string
  endDate: string | null
  baseSalaryMillimes: number
  currency: string
  active: boolean
  notes: string | null
  createdAt: string
}

export type UpsertHrEmployeeInput = {
  fullName: string
  email?: string | null
  phone?: string | null
  jobTitle: string
  roleLabel?: string | null
  contractType: HrContractType
  startDate: string
  endDate?: string | null
  baseSalaryMillimes: number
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
  taskPayEnabled: boolean
  payrollVisibleToAdmins: boolean
}

export type PatchHrSettingsInput = Partial<HrSettings>
