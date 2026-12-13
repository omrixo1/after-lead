import { apiFetch } from '@/lib/api'
import type { HrAdapter } from '@/lib/hr-adapter'
import type {
  HrPeriodParams,
  HrStaffRow,
  HrTaskRow,
  HrTaskRuleRow,
  HrUserPerformanceResponse,
  TeamPerformanceResponse,
  UpsertHrStaffInput,
  UpsertHrTaskInput,
  UpsertHrTaskRuleInput,
} from '@/lib/hr-types'

/**
 * Live HTTP adapter — used only when `VITE_HR_API_LIVE=true`.
 * Requires the HR migration + Nest `/hr/*` routes. Never selected in mock mode.
 */
export function createHrApiAdapter(): HrAdapter {
  // Token is bound per-call via closures from page hooks; we read the latest
  // from a small setter so getHrAdapter(token) can refresh it.
  let token: string | null = null

  const auth = () => {
    if (!token) throw new Error('Not authenticated')
    return token
  }

  const qs = (params?: HrPeriodParams) => {
    const q = new URLSearchParams()
    if (params?.from) q.set('from', params.from)
    if (params?.to) q.set('to', params.to)
    const s = q.toString()
    return s ? `?${s}` : ''
  }

  const adapter: HrAdapter & { setToken(t: string | null): void } = {
    mode: 'api',
    setToken(t) {
      token = t
    },

    listStaff: () => apiFetch<HrStaffRow[]>('/hr/staff', { token: auth() }),

    upsertStaff: (id, input: UpsertHrStaffInput) =>
      id
        ? apiFetch<HrStaffRow>(`/hr/staff/${id}`, {
            method: 'PATCH',
            token: auth(),
            body: JSON.stringify(input),
          })
        : apiFetch<HrStaffRow>('/hr/staff', {
            method: 'POST',
            token: auth(),
            body: JSON.stringify(input),
          }),

    setStaffActive: (id, active) =>
      apiFetch<HrStaffRow>(`/hr/staff/${id}`, {
        method: 'PATCH',
        token: auth(),
        body: JSON.stringify({ active }),
      }),

    listTasks: () => apiFetch<HrTaskRow[]>('/hr/tasks', { token: auth() }),

    upsertTask: (id, input: UpsertHrTaskInput) =>
      id
        ? apiFetch<HrTaskRow>(`/hr/tasks/${id}`, {
            method: 'PATCH',
            token: auth(),
            body: JSON.stringify(input),
          })
        : apiFetch<HrTaskRow>('/hr/tasks', {
            method: 'POST',
            token: auth(),
            body: JSON.stringify(input),
          }),

    deleteTask: (id) => apiFetch<void>(`/hr/tasks/${id}`, { method: 'DELETE', token: auth() }),

    listTaskRules: () => apiFetch<HrTaskRuleRow[]>('/hr/task-rules', { token: auth() }),

    upsertTaskRule: (id, input: UpsertHrTaskRuleInput) =>
      id
        ? apiFetch<HrTaskRuleRow>(`/hr/task-rules/${id}`, {
            method: 'PATCH',
            token: auth(),
            body: JSON.stringify(input),
          })
        : apiFetch<HrTaskRuleRow>('/hr/task-rules', {
            method: 'POST',
            token: auth(),
            body: JSON.stringify(input),
          }),

    setTaskRuleActive: (id, isActive) =>
      apiFetch<HrTaskRuleRow>(`/hr/task-rules/${id}`, {
        method: 'PATCH',
        token: auth(),
        body: JSON.stringify({ isActive }),
      }),

    getTeamPerformance: (params) =>
      apiFetch<TeamPerformanceResponse>(`/hr/team-performance${qs(params)}`, { token: auth() }),

    getUserPerformance: (userId, params) =>
      apiFetch<HrUserPerformanceResponse>(`/hr/user-performance/${userId}${qs(params)}`, {
        token: auth(),
      }),

    markEarningsPaid: (userIds, month) =>
      apiFetch<{ updated: number }>('/hr/earnings/mark-paid', {
        method: 'POST',
        token: auth(),
        body: JSON.stringify({ userIds, month }),
      }),
  }

  return adapter
}

/** Bind the session token onto the live adapter (no-op for mock). */
export function bindHrApiToken(adapter: HrAdapter, token: string | null) {
  if (adapter.mode === 'api' && 'setToken' in adapter && typeof (adapter as { setToken?: unknown }).setToken === 'function') {
    ;(adapter as { setToken: (t: string | null) => void }).setToken(token)
  }
}
