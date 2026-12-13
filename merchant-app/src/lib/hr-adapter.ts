import { HR_USE_MOCK } from '@/lib/hr-features'
import { bindHrApiToken, createHrApiAdapter } from '@/lib/hr-api-adapter'
import { createHrMockAdapter } from '@/lib/hr-mock-adapter'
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

/** Same surface for mock (memory) and live HTTP — pages never branch on transport. */
export type HrAdapter = {
  readonly mode: 'mock' | 'api'
  listStaff(): Promise<HrStaffRow[]>
  upsertStaff(id: string | null, input: UpsertHrStaffInput): Promise<HrStaffRow>
  setStaffActive(id: string, active: boolean): Promise<HrStaffRow>
  listTasks(): Promise<HrTaskRow[]>
  upsertTask(id: string | null, input: UpsertHrTaskInput): Promise<HrTaskRow>
  deleteTask(id: string): Promise<void>
  listTaskRules(): Promise<HrTaskRuleRow[]>
  upsertTaskRule(id: string | null, input: UpsertHrTaskRuleInput): Promise<HrTaskRuleRow>
  setTaskRuleActive(id: string, isActive: boolean): Promise<HrTaskRuleRow>
  getTeamPerformance(params?: HrPeriodParams): Promise<TeamPerformanceResponse>
  getUserPerformance(userId: string, params?: HrPeriodParams): Promise<HrUserPerformanceResponse>
  markEarningsPaid(userIds: string[], month?: string): Promise<{ updated: number }>
}

let cached: HrAdapter | null = null

/** Singleton adapter for the session (mock store survives navigations). */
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
