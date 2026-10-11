import { apiFetch } from '@/lib/api'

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

export type HrTaskRuleRow = {
  id: string
  roleId: string
  hrTaskId: string
  eventType: HrTaskEventType
  priceTnd: number
  isActive: boolean
  createdAt: string
  updatedAt: string
  role: { id: string; name: string; slug: string }
  hrTask: { id: string; name: string; priceTnd: number }
}

export type HrTaskEarningRow = {
  id: string
  userId: string
  roleId: string
  hrTaskId: string
  hrTaskRuleId: string
  universalOrderId: string
  eventType: HrTaskEventType
  amountTnd: number
  status: HrTaskEarningStatus
  earnedAt: string
  paidAt: string | null
  user: { id: string; email: string; fullName: string | null }
  role: { id: string; name: string; slug: string }
  hrTask: { id: string; name: string }
  order: { id: string; sourceOrderNumber: string | null; sourceOrderId: string; totalPrice: number; currency: string }
}

export type HrTaskEarningsResponse = {
  items: HrTaskEarningRow[]
  totalTnd: number
}

export function listHrTaskRules(token: string, params?: { tenantId?: string }) {
  const q = new URLSearchParams()
  if (params?.tenantId) q.set('tenantId', params.tenantId)
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<HrTaskRuleRow[]>(`/hr-earnings/rules${suffix}`, { token })
}

export function createHrTaskRule(
  token: string,
  body: { roleId: string; hrTaskId: string; eventType: HrTaskEventType; priceTnd: number; isActive?: boolean },
  params?: { tenantId?: string },
) {
  const q = new URLSearchParams()
  if (params?.tenantId) q.set('tenantId', params.tenantId)
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<HrTaskRuleRow>(`/hr-earnings/rules${suffix}`, {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function updateHrTaskRule(token: string, id: string, body: { isActive?: boolean; priceTnd?: number }) {
  return apiFetch<HrTaskRuleRow>(`/hr-earnings/rules/${id}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function deleteHrTaskRule(token: string, id: string) {
  return apiFetch<void>(`/hr-earnings/rules/${id}`, { method: 'DELETE', token })
}

export function listHrTaskEarnings(
  token: string,
  params: {
    userId?: string
    status?: HrTaskEarningStatus
    from?: string
    to?: string
    tenantId?: string
  } = {},
) {
  const qs = new URLSearchParams()
  if (params.userId) qs.set('userId', params.userId)
  if (params.status) qs.set('status', params.status)
  if (params.from) qs.set('from', params.from)
  if (params.to) qs.set('to', params.to)
  if (params.tenantId) qs.set('tenantId', params.tenantId)
  const query = qs.toString()
  return apiFetch<HrTaskEarningsResponse>(`/hr-earnings${query ? `?${query}` : ''}`, { token })
}
