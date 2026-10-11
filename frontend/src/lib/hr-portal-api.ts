import { apiFetch } from '@/lib/api'

import type { HrTaskEventType, HrTaskRuleRow } from '@/lib/hr-earnings-api'

export type TeamPerformanceMember = {
  userId: string
  fullName: string | null
  email: string
  roleLabel: string
  tasksCount: number
  successRatePercent: number
  earningsTnd: number
}

export type TeamPerformanceResponse = {
  period: { from: string; to: string }
  members: TeamPerformanceMember[]
  totalEarningsTnd: number
}

export type HrTenantOption = { id: string; name: string; slug: string }

export type HrUserPerformanceResponse = {
  period: { from: string; to: string }
  byEvent: Array<{ eventType: HrTaskEventType; count: number; totalTnd: number }>
  pendingTnd: number
  timeline: Array<{
    id: string
    earnedAt: string
    eventType: HrTaskEventType
    amountTnd: number
    status: string
    orderLabel: string
  }>
}

export function listHrTenants(token: string) {
  return apiFetch<HrTenantOption[]>('/hr/tenants', { token })
}

export function listHrPortalTaskRules(token: string, params?: { tenantId?: string }) {
  const q = new URLSearchParams()
  if (params?.tenantId) q.set('tenantId', params.tenantId)
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<HrTaskRuleRow[]>(`/hr/task-rules${suffix}`, { token })
}

export function getHrTeamPerformance(
  token: string,
  params?: { tenantId?: string; from?: string; to?: string },
) {
  const q = new URLSearchParams()
  if (params?.tenantId) q.set('tenantId', params.tenantId)
  if (params?.from) q.set('from', params.from)
  if (params?.to) q.set('to', params.to)
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<TeamPerformanceResponse>(`/hr/team-performance${suffix}`, { token })
}

export function getHrUserPerformance(
  token: string,
  userId: string,
  params?: { tenantId?: string; from?: string; to?: string },
) {
  const q = new URLSearchParams()
  if (params?.tenantId) q.set('tenantId', params.tenantId)
  if (params?.from) q.set('from', params.from)
  if (params?.to) q.set('to', params.to)
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<HrUserPerformanceResponse>(`/hr/user-performance/${userId}${suffix}`, { token })
}

export function markHrEarningsPaid(
  token: string,
  body: { userIds: string[]; month?: string },
  params?: { tenantId?: string },
) {
  const q = new URLSearchParams()
  if (params?.tenantId) q.set('tenantId', params.tenantId)
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<{ updated: number }>(`/hr/earnings/mark-paid${suffix}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}
