/**
 * Shared HR API contract — mock adapter and future `/hr/*` HTTP client use
 * the same TypeScript types so screens do not change when flipping live.
 */

export type HrSalaryPaymentType = 'monthly' | 'weekly' | 'per_task'

export type HrStaffKind = 'employee' | 'driver'

export type HrTaskEventType =
  | 'ORDER_CREATED'
  | 'ORDER_CONFIRMED'
  | 'ORDER_DELIVERED'
  | 'ORDER_SHIPPED'
  | 'ORDER_PACKED'
  | 'ORDER_CANCELLED'
  | 'DELIVERY_ATTEMPT_FAILED'
  | 'RETURN_HANDLED'

export type HrTaskEarningStatus = 'PENDING' | 'PAID' | 'VOID'

export type HrStaffRow = {
  id: string
  userId: string
  fullName: string
  email: string
  phone: string | null
  jobTitle: string
  kind: HrStaffKind
  salaryTnd: number | null
  salaryPaymentType: HrSalaryPaymentType
  roleLabel: string
  active: boolean
  createdAt: string
}

export type HrTaskRow = {
  id: string
  name: string
  priceTnd: number
}

export type HrTaskRuleRow = {
  id: string
  staffId: string
  hrTaskId: string
  eventType: HrTaskEventType
  priceTnd: number
  isActive: boolean
  createdAt: string
  updatedAt: string
  taskName: string
  staffName: string
}

export type HrTaskEarningRow = {
  id: string
  userId: string
  staffId: string
  hrTaskId: string
  hrTaskRuleId: string
  orderId: string
  orderLabel: string
  eventType: HrTaskEventType
  amountTnd: number
  status: HrTaskEarningStatus
  earnedAt: string
  paidAt: string | null
}

export type TeamPerformanceMember = {
  userId: string
  staffId: string
  fullName: string
  email: string
  roleLabel: string
  tasksCount: number
  successRatePercent: number
  earningsTnd: number
  pendingTnd: number
}

export type TeamPerformanceResponse = {
  period: { from: string; to: string }
  members: TeamPerformanceMember[]
  totalEarningsTnd: number
  pendingTnd: number
}

export type HrUserPerformanceResponse = {
  period: { from: string; to: string }
  byEvent: Array<{ eventType: HrTaskEventType; count: number; totalTnd: number }>
  pendingTnd: number
  paidTnd: number
  timeline: Array<{
    id: string
    earnedAt: string
    eventType: HrTaskEventType
    amountTnd: number
    status: HrTaskEarningStatus
    orderLabel: string
  }>
}

export type UpsertHrStaffInput = {
  fullName: string
  email: string
  phone?: string | null
  jobTitle: string
  kind: HrStaffKind
  salaryTnd: number | null
  salaryPaymentType: HrSalaryPaymentType
  roleLabel?: string
  active?: boolean
}

export type UpsertHrTaskInput = {
  name: string
  priceTnd: number
}

export type UpsertHrTaskRuleInput = {
  staffId: string
  hrTaskId: string
  eventType: HrTaskEventType
  priceTnd: number
  isActive?: boolean
}

export type HrPeriodParams = {
  from?: string
  to?: string
}
