import { HR_USE_MOCK } from '@/lib/hr-features'
import { bindHrApiToken, createHrApiAdapter } from '@/lib/hr-api-adapter'
import { createHrMockAdapter } from '@/lib/hr-mock-adapter'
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

export type HrAdapter = {
  readonly mode: 'mock' | 'api'
  getSettings(): Promise<HrSettings>
  patchSettings(input: PatchHrSettingsInput): Promise<HrSettings>
  listEmployees(): Promise<HrEmployee[]>
  upsertEmployee(id: string | null, input: UpsertHrEmployeeInput): Promise<HrEmployee>
  setEmployeeActive(id: string, active: boolean): Promise<HrEmployee>
  /** Company members not yet linked to an HR employee. */
  listLinkableMembers(): Promise<HrLinkableMember[]>
  linkEmployeeUser(employeeId: string, userId: string): Promise<HrEmployee>
  unlinkEmployeeUser(employeeId: string): Promise<HrEmployee>
  inviteEmployeeAppAccess(employeeId: string, input: HrInviteAppAccessInput): Promise<HrEmployee>
  resendEmployeeInvite(employeeId: string): Promise<HrEmployee>
  cancelEmployeeInvite(employeeId: string): Promise<HrEmployee>
  updateEmployeeAppAccess(employeeId: string, input: HrUpdateAppAccessInput): Promise<HrEmployee>
  disableEmployeeAppAccess(employeeId: string): Promise<HrEmployee>
  listLeaveTypes(): Promise<HrLeaveType[]>
  upsertLeaveType(id: string | null, input: UpsertHrLeaveTypeInput): Promise<HrLeaveType>
  setLeaveTypeActive(id: string, active: boolean): Promise<HrLeaveType>
  listPublicHolidays(year?: number): Promise<HrPublicHoliday[]>
  upsertPublicHoliday(id: string | null, input: UpsertHrPublicHolidayInput): Promise<HrPublicHoliday>
  deletePublicHoliday(id: string): Promise<void>
  importPublicHolidaysNextYear(fromYear: number): Promise<HrPublicHoliday[]>
  listPayrollParameterSets(): Promise<HrPayrollParameterSet[]>
  getPayrollParameterSet(id: string): Promise<HrPayrollParameterSet>
  createPayrollParameterSet(input: CreateHrPayrollParameterSetInput): Promise<HrPayrollParameterSet>
  updatePayrollParameterSet(
    id: string,
    input: PatchHrPayrollParameterSetInput,
  ): Promise<HrPayrollParameterSet>
  validatePayrollParameterSet(id: string, validatedBy?: string): Promise<HrPayrollParameterSet>
  listLeaveBalances(year?: number): Promise<HrLeaveBalance[]>
  listLeaveRequests(): Promise<HrLeaveRequest[]>
  createLeaveRequest(input: CreateHrLeaveRequestInput): Promise<HrLeaveRequest>
  decideLeaveRequest(
    id: string,
    status: 'APPROVED' | 'REJECTED',
    note?: string | null,
  ): Promise<HrLeaveRequest>
  listTaskPayRules(): Promise<HrTaskPayRule[]>
  upsertTaskPayRule(id: string | null, input: UpsertHrTaskPayRuleInput): Promise<HrTaskPayRule>
  setTaskPayRuleActive(id: string, active: boolean): Promise<HrTaskPayRule>
  listTaskEarnings(employeeId?: string): Promise<HrTaskEarning[]>
  listPayrollRuns(): Promise<HrPayrollRun[]>
  getPayrollRun(id: string): Promise<HrPayrollRunDetail>
  preparePayrollRun(periodMonth: string): Promise<HrPayrollRunDetail>
  calculatePayrollRun(id: string): Promise<HrPayrollRunDetail>
  reviewPayrollRun(id: string): Promise<HrPayrollRunDetail>
  validatePayrollRun(id: string): Promise<HrPayrollRunDetail>
  reopenPayrollRun(id: string, input: ReopenHrPayrollInput): Promise<HrPayrollRunDetail>
  deletePayrollRun(id: string): Promise<void>
  patchPayslip(
    runId: string,
    payslipId: string,
    input: PatchHrPayslipInput,
  ): Promise<HrPayrollRunDetail>
  addEmployeeToPayrollRun(runId: string, employeeId: string): Promise<HrPayrollRunDetail>
  markPayrollRunPaid(id: string, input: MarkHrPayrollPaidInput): Promise<HrPayrollRunDetail>
  listAdvances(): Promise<HrAdvance[]>
  decideAdvance(id: string, status: 'APPROVED' | 'REJECTED'): Promise<HrAdvance>
}

let cached: HrAdapter | null = null

export function getHrAdapter(token: string | null): HrAdapter {
  const want: 'mock' | 'api' = HR_USE_MOCK ? 'mock' : 'api'
  if (!cached || cached.mode !== want) {
    cached = want === 'mock' ? createHrMockAdapter() : createHrApiAdapter()
  }
  bindHrApiToken(cached, token)
  return cached
}

export function resetHrAdapterForTests() {
  cached = null
}
