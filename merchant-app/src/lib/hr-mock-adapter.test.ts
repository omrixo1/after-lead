import { describe, expect, it } from 'vitest'

import { createHrMockAdapter } from '@/lib/hr-mock-adapter'
import { resetHrAdapterForTests } from '@/lib/hr-adapter'

describe('hr mock adapter', () => {
  it('lists seed staff and never needs a token', async () => {
    resetHrAdapterForTests()
    const hr = createHrMockAdapter()
    expect(hr.mode).toBe('mock')
    const staff = await hr.listStaff()
    expect(staff.length).toBeGreaterThanOrEqual(3)
    expect(staff.some((s) => s.salaryPaymentType === 'per_task')).toBe(true)
  })

  it('upserts staff in memory and marks earnings paid', async () => {
    const hr = createHrMockAdapter()
    const created = await hr.upsertStaff(null, {
      fullName: 'Test Agent',
      email: 'test@vea.test',
      jobTitle: 'Agent confirmation',
      kind: 'employee',
      salaryTnd: 0.4,
      salaryPaymentType: 'per_task',
    })
    expect(created.id).toBeTruthy()
    const team = await hr.getTeamPerformance()
    expect(team.members.length).toBeGreaterThan(0)
    const withPending = team.members.find((m) => m.pendingTnd > 0)
    expect(withPending).toBeTruthy()
    const before = withPending!.pendingTnd
    const res = await hr.markEarningsPaid([withPending!.userId])
    expect(res.updated).toBeGreaterThan(0)
    const after = await hr.getUserPerformance(withPending!.userId)
    expect(after.pendingTnd).toBeLessThan(before)
  })
})
