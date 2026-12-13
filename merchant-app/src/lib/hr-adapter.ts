import { HR_USE_MOCK } from '@/lib/hr-features'
import { bindHrApiToken, createHrApiAdapter } from '@/lib/hr-api-adapter'
import { createHrMockAdapter } from '@/lib/hr-mock-adapter'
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

export type HrAdapter = {
  readonly mode: 'mock' | 'api'
  getSettings(): Promise<HrSettings>
  patchSettings(input: PatchHrSettingsInput): Promise<HrSettings>
  listEmployees(): Promise<HrEmployee[]>
  upsertEmployee(id: string | null, input: UpsertHrEmployeeInput): Promise<HrEmployee>
  setEmployeeActive(id: string, active: boolean): Promise<HrEmployee>
  listLeaveTypes(): Promise<HrLeaveType[]>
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
  listTaskEarnings(): Promise<HrTaskEarning[]>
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
