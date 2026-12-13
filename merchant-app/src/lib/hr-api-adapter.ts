import { apiFetch } from '@/lib/api'
import type { HrAdapter } from '@/lib/hr-adapter'
import type {
  CreateHrLeaveRequestInput,
  HrEmployee,
  HrLeaveBalance,
  HrLeaveRequest,
  HrLeaveType,
  HrSettings,
  HrTaskEarning,
  HrTaskPayRule,
  PatchHrSettingsInput,
  UpsertHrEmployeeInput,
  UpsertHrTaskPayRuleInput,
} from '@/lib/hr-types'

/** Live HTTP — only when `VITE_HR_API_LIVE=true`. */
export function createHrApiAdapter(): HrAdapter {
  let token: string | null = null
  const auth = () => {
    if (!token) throw new Error('Not authenticated')
    return token
  }

  const adapter: HrAdapter & { setToken(t: string | null): void } = {
    mode: 'api',
    setToken(t) {
      token = t
    },

    getSettings: () => apiFetch<HrSettings>('/hr/settings', { token: auth() }),
    patchSettings: (input: PatchHrSettingsInput) =>
      apiFetch<HrSettings>('/hr/settings', {
        method: 'PATCH',
        token: auth(),
        body: JSON.stringify(input),
      }),

    listEmployees: () => apiFetch<HrEmployee[]>('/hr/employees', { token: auth() }),
    upsertEmployee: (id, input: UpsertHrEmployeeInput) =>
      id
        ? apiFetch<HrEmployee>(`/hr/employees/${id}`, {
            method: 'PATCH',
            token: auth(),
            body: JSON.stringify(input),
          })
        : apiFetch<HrEmployee>('/hr/employees', {
            method: 'POST',
            token: auth(),
            body: JSON.stringify(input),
          }),
    setEmployeeActive: (id, active) =>
      apiFetch<HrEmployee>(`/hr/employees/${id}`, {
        method: 'PATCH',
        token: auth(),
        body: JSON.stringify({ active }),
      }),

    listLeaveTypes: () => apiFetch<HrLeaveType[]>('/hr/leave-types', { token: auth() }),
    listLeaveBalances: (year) => {
      const q = year != null ? `?year=${year}` : ''
      return apiFetch<HrLeaveBalance[]>(`/hr/leave-balances${q}`, { token: auth() })
    },
    listLeaveRequests: () => apiFetch<HrLeaveRequest[]>('/hr/leave-requests', { token: auth() }),
    createLeaveRequest: (input: CreateHrLeaveRequestInput) =>
      apiFetch<HrLeaveRequest>('/hr/leave-requests', {
        method: 'POST',
        token: auth(),
        body: JSON.stringify(input),
      }),
    decideLeaveRequest: (id, status, note) =>
      apiFetch<HrLeaveRequest>(`/hr/leave-requests/${id}/decide`, {
        method: 'POST',
        token: auth(),
        body: JSON.stringify({ status, note }),
      }),

    listTaskPayRules: () => apiFetch<HrTaskPayRule[]>('/hr/task-pay/rules', { token: auth() }),
    upsertTaskPayRule: (id, input: UpsertHrTaskPayRuleInput) =>
      id
        ? apiFetch<HrTaskPayRule>(`/hr/task-pay/rules/${id}`, {
            method: 'PATCH',
            token: auth(),
            body: JSON.stringify(input),
          })
        : apiFetch<HrTaskPayRule>('/hr/task-pay/rules', {
            method: 'POST',
            token: auth(),
            body: JSON.stringify(input),
          }),
    setTaskPayRuleActive: (id, active) =>
      apiFetch<HrTaskPayRule>(`/hr/task-pay/rules/${id}`, {
        method: 'PATCH',
        token: auth(),
        body: JSON.stringify({ active }),
      }),
    listTaskEarnings: () => apiFetch<HrTaskEarning[]>('/hr/task-pay/earnings', { token: auth() }),
  }

  return adapter
}

export function bindHrApiToken(adapter: HrAdapter, token: string | null) {
  if (
    adapter.mode === 'api' &&
    'setToken' in adapter &&
    typeof (adapter as { setToken?: unknown }).setToken === 'function'
  ) {
    ;(adapter as { setToken: (t: string | null) => void }).setToken(token)
  }
}
