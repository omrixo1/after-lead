import { apiFetch } from '@/lib/api'
import type { HrAdapter } from '@/lib/hr-adapter'
import type {
  CreateHrLeaveRequestInput,
  CreateHrPayrollParameterSetInput,
  HrAdvance,
  HrEmployee,
  HrInviteAppAccessInput,
  HrLeaveBalance,
  HrLeaveRequest,
  HrLeaveType,
  HrLinkableMember,
  HrPayrollParameterSet,
  HrPayrollRun,
  HrPayrollRunDetail,
  HrPublicHoliday,
  HrUpdateAppAccessInput,
  MarkHrPayrollPaidInput,
  PatchHrPayrollParameterSetInput,
  PatchHrPayslipInput,
  ReopenHrPayrollInput,
  HrSettings,
  HrTaskEarning,
  HrTaskPayRule,
  PatchHrSettingsInput,
  UpsertHrEmployeeInput,
  UpsertHrLeaveTypeInput,
  UpsertHrPublicHolidayInput,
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

    listLinkableMembers: () =>
      apiFetch<HrLinkableMember[]>('/hr/employees/linkable-members', { token: auth() }),
    linkEmployeeUser: (employeeId, userId) =>
      apiFetch<HrEmployee>(`/hr/employees/${employeeId}/link-user`, {
        method: 'POST',
        token: auth(),
        body: JSON.stringify({ userId }),
      }),
    unlinkEmployeeUser: (employeeId) =>
      apiFetch<HrEmployee>(`/hr/employees/${employeeId}/unlink-user`, {
        method: 'POST',
        token: auth(),
      }),
    inviteEmployeeAppAccess: (employeeId, input: HrInviteAppAccessInput) =>
      apiFetch<HrEmployee>(`/hr/employees/${employeeId}/invite`, {
        method: 'POST',
        token: auth(),
        body: JSON.stringify(input),
      }),
    resendEmployeeInvite: (employeeId) =>
      apiFetch<HrEmployee>(`/hr/employees/${employeeId}/invite/resend`, {
        method: 'POST',
        token: auth(),
      }),
    cancelEmployeeInvite: (employeeId) =>
      apiFetch<HrEmployee>(`/hr/employees/${employeeId}/invite/cancel`, {
        method: 'POST',
        token: auth(),
      }),
    updateEmployeeAppAccess: (employeeId, input: HrUpdateAppAccessInput) =>
      apiFetch<HrEmployee>(`/hr/employees/${employeeId}/app-access`, {
        method: 'PATCH',
        token: auth(),
        body: JSON.stringify(input),
      }),
    disableEmployeeAppAccess: (employeeId) =>
      apiFetch<HrEmployee>(`/hr/employees/${employeeId}/disable-access`, {
        method: 'POST',
        token: auth(),
      }),

    listLeaveTypes: () => apiFetch<HrLeaveType[]>('/hr/leave-types', { token: auth() }),
    upsertLeaveType: (id, input: UpsertHrLeaveTypeInput) =>
      id
        ? apiFetch<HrLeaveType>(`/hr/leave-types/${id}`, {
            method: 'PATCH',
            token: auth(),
            body: JSON.stringify(input),
          })
        : apiFetch<HrLeaveType>('/hr/leave-types', {
            method: 'POST',
            token: auth(),
            body: JSON.stringify(input),
          }),
    setLeaveTypeActive: (id, active) =>
      apiFetch<HrLeaveType>(`/hr/leave-types/${id}`, {
        method: 'PATCH',
        token: auth(),
        body: JSON.stringify({ active }),
      }),
    listPublicHolidays: (year) => {
      const q = year != null ? `?year=${year}` : ''
      return apiFetch<HrPublicHoliday[]>(`/hr/holidays${q}`, { token: auth() })
    },
    upsertPublicHoliday: (id, input: UpsertHrPublicHolidayInput) =>
      id
        ? apiFetch<HrPublicHoliday>(`/hr/holidays/${id}`, {
            method: 'PATCH',
            token: auth(),
            body: JSON.stringify(input),
          })
        : apiFetch<HrPublicHoliday>('/hr/holidays', {
            method: 'POST',
            token: auth(),
            body: JSON.stringify(input),
          }),
    deletePublicHoliday: (id) =>
      apiFetch<void>(`/hr/holidays/${id}`, { method: 'DELETE', token: auth() }),
    importPublicHolidaysNextYear: (fromYear) =>
      apiFetch<HrPublicHoliday[]>('/hr/holidays/import-next-year', {
        method: 'POST',
        token: auth(),
        body: JSON.stringify({ fromYear }),
      }),
    listPayrollParameterSets: () =>
      apiFetch<HrPayrollParameterSet[]>('/hr/payroll-params', { token: auth() }),
    getPayrollParameterSet: (id) =>
      apiFetch<HrPayrollParameterSet>(`/hr/payroll-params/${id}`, { token: auth() }),
    createPayrollParameterSet: (input: CreateHrPayrollParameterSetInput) =>
      apiFetch<HrPayrollParameterSet>('/hr/payroll-params', {
        method: 'POST',
        token: auth(),
        body: JSON.stringify(input),
      }),
    updatePayrollParameterSet: (id, input: PatchHrPayrollParameterSetInput) =>
      apiFetch<HrPayrollParameterSet>(`/hr/payroll-params/${id}`, {
        method: 'PATCH',
        token: auth(),
        body: JSON.stringify(input),
      }),
    validatePayrollParameterSet: (id, validatedBy) =>
      apiFetch<HrPayrollParameterSet>(`/hr/payroll-params/${id}/validate`, {
        method: 'POST',
        token: auth(),
        body: JSON.stringify({ validatedBy }),
      }),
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
    listTaskEarnings: (employeeId) => {
      const q = employeeId ? `?employeeId=${encodeURIComponent(employeeId)}` : ''
      return apiFetch<HrTaskEarning[]>(`/hr/task-pay/earnings${q}`, { token: auth() })
    },

    listPayrollRuns: () => apiFetch<HrPayrollRun[]>('/hr/payroll/runs', { token: auth() }),
    getPayrollRun: (id) => apiFetch<HrPayrollRunDetail>(`/hr/payroll/runs/${id}`, { token: auth() }),
    preparePayrollRun: (periodMonth) =>
      apiFetch<HrPayrollRunDetail>('/hr/payroll/runs', {
        method: 'POST',
        token: auth(),
        body: JSON.stringify({ periodMonth }),
      }),
    calculatePayrollRun: (id) =>
      apiFetch<HrPayrollRunDetail>(`/hr/payroll/runs/${id}/calculate`, {
        method: 'POST',
        token: auth(),
      }),
    reviewPayrollRun: (id) =>
      apiFetch<HrPayrollRunDetail>(`/hr/payroll/runs/${id}/review`, {
        method: 'POST',
        token: auth(),
      }),
    validatePayrollRun: (id) =>
      apiFetch<HrPayrollRunDetail>(`/hr/payroll/runs/${id}/validate`, {
        method: 'POST',
        token: auth(),
      }),
    reopenPayrollRun: (id, input: ReopenHrPayrollInput) =>
      apiFetch<HrPayrollRunDetail>(`/hr/payroll/runs/${id}/reopen`, {
        method: 'POST',
        token: auth(),
        body: JSON.stringify(input),
      }),
    deletePayrollRun: (id) =>
      apiFetch<void>(`/hr/payroll/runs/${id}`, {
        method: 'DELETE',
        token: auth(),
      }),
    patchPayslip: (runId, payslipId, input: PatchHrPayslipInput) =>
      apiFetch<HrPayrollRunDetail>(`/hr/payroll/runs/${runId}/payslips/${payslipId}`, {
        method: 'PATCH',
        token: auth(),
        body: JSON.stringify(input),
      }),
    addEmployeeToPayrollRun: (runId, employeeId) =>
      apiFetch<HrPayrollRunDetail>(`/hr/payroll/runs/${runId}/employees`, {
        method: 'POST',
        token: auth(),
        body: JSON.stringify({ employeeId }),
      }),
    markPayrollRunPaid: (id, input: MarkHrPayrollPaidInput) =>
      apiFetch<HrPayrollRunDetail>(`/hr/payroll/runs/${id}/mark-paid`, {
        method: 'POST',
        token: auth(),
        body: JSON.stringify(input),
      }),
    listAdvances: () => apiFetch<HrAdvance[]>('/hr/advances', { token: auth() }),
    decideAdvance: (id, status) =>
      apiFetch<HrAdvance>(`/hr/advances/${id}/decide`, {
        method: 'POST',
        token: auth(),
        body: JSON.stringify({ status }),
      }),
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
