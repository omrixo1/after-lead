import { describe, expect, it } from 'vitest'

import { createHrMockAdapter } from '@/lib/hr-mock-adapter'
import { resetHrAdapterForTests } from '@/lib/hr-adapter'

describe('hr mock adapter', () => {
  it('lists seed employees and leave data without a token', async () => {
    resetHrAdapterForTests()
    const hr = createHrMockAdapter()
    expect(hr.mode).toBe('mock')
    const employees = await hr.listEmployees()
    expect(employees.length).toBeGreaterThanOrEqual(3)
    expect(employees.every((e) => Number.isInteger(e.baseSalaryMillimes))).toBe(true)
    const balances = await hr.listLeaveBalances()
    expect(balances.length).toBeGreaterThan(0)
  })

  it('lists three payroll runs with millimes totals', async () => {
    const hr = createHrMockAdapter()
    const runs = await hr.listPayrollRuns()
    expect(runs.length).toBe(3)
    expect(runs.map((r) => r.status).sort()).toEqual(['DRAFT', 'PAID', 'VALIDATED'].sort())
    const paid = await hr.getPayrollRun(runs.find((r) => r.status === 'PAID')!.id)
    expect(paid.lines.length).toBeGreaterThanOrEqual(3)
    expect(paid.summary.netMillimes).toBeGreaterThan(0)
    expect(Number.isInteger(paid.summary.grossMillimes)).toBe(true)
    expect(paid.lines.some((l) => l.payRegime === 'PRESTATAIRE')).toBe(true)
    expect(paid.summary.byPaymentMode.CASH).toBeGreaterThan(0)
  })

  it('patches a draft payslip and reopens a validated run with versioning', async () => {
    const hr = createHrMockAdapter()
    const employees = await hr.listEmployees()
    expect(employees.some((e) => e.payRegime === 'SIVP')).toBe(true)
    expect(employees.some((e) => e.payRegime === 'PRESTATAIRE' && e.paymentMode === 'CASH')).toBe(
      true,
    )

    const draft = await hr.getPayrollRun('run_2026_12')
    const target = draft.lines.find((l) => l.payRegime === 'SALARIE')!
    const before = target.netMillimes
    const patched = await hr.patchPayslip(draft.id, target.id, {
      exceptionalBonusMillimes: 80_000,
    })
    const afterLine = patched.lines.find((l) => l.id === target.id)!
    expect(afterLine.lastRecalc).toBeTruthy()
    expect(afterLine.netMillimes).not.toBe(before)
    expect(patched.activityLog.length).toBeGreaterThan(0)

    const validated = await hr.getPayrollRun('run_2026_11')
    const reopened = await hr.reopenPayrollRun(validated.id, { reason: 'Correction heures' })
    expect(reopened.status).toBe('CALCULATED')
    expect(reopened.lines.every((l) => l.version === 2)).toBe(true)
    const first = reopened.lines[0]!
    expect(reopened.versionHistory[first.id]?.length).toBeGreaterThanOrEqual(1)
  })

  it('upserts employees and task-pay rules in millimes', async () => {
    const hr = createHrMockAdapter()
    const created = await hr.upsertEmployee(null, {
      firstName: 'Test',
      lastName: 'Agent',
      email: 'test@vea.test',
      jobTitle: 'Agent confirmation',
      contractType: 'CDI',
      startDate: '2026-01-01',
      baseSalaryMillimes: 1_000_000,
      roleLabel: 'Agent',
    })
    expect(created.id).toBeTruthy()
    expect(created.baseSalaryMillimes).toBe(1_000_000)

    const rule = await hr.upsertTaskPayRule(null, {
      name: 'Confirm bonus',
      eventType: 'ORDER_CONFIRMED',
      amountMillimes: 350,
      roleLabel: 'Agent',
    })
    expect(rule.amountMillimes).toBe(350)
    expect(Number.isInteger(rule.amountMillimes)).toBe(true)

    const earnings = await hr.listTaskEarnings()
    expect(earnings.length).toBeGreaterThan(0)
    expect(earnings.every((e) => Number.isInteger(e.amountMillimes))).toBe(true)
  })

  it('approves leave and updates balance used days', async () => {
    const hr = createHrMockAdapter()
    const pending = (await hr.listLeaveRequests()).find((r) => r.status === 'PENDING')
    expect(pending).toBeTruthy()
    const before = (await hr.listLeaveBalances()).find((b) => b.employeeId === pending!.employeeId)
    expect(before).toBeTruthy()
    await hr.decideLeaveRequest(pending!.id, 'APPROVED')
    const after = (await hr.listLeaveBalances()).find((b) => b.employeeId === pending!.employeeId)
    expect(after!.usedDays).toBeGreaterThan(before!.usedDays)
  })

  it('links, invites, unlinks and disables app access in memory', async () => {
    const { HR_MOCK_OTHER_COMPANY_EMAIL } = await import('@/lib/hr-mock-access')
    const { HrAccessError } = await import('@/lib/hr-types')
    const hr = createHrMockAdapter()
    const nour = (await hr.listEmployees()).find((e) => e.id === 'emp_nour')!
    expect(nour.appAccess.state).toBe('NONE')

    const linkable = await hr.listLinkableMembers()
    expect(linkable.some((m) => m.userId === 'user_hedi')).toBe(true)

    const linked = await hr.linkEmployeeUser('emp_nour', 'user_hedi')
    expect(linked.userId).toBe('user_hedi')
    expect(linked.appAccess.state).toBe('LINKED')
    expect(linked.activityLog[0]?.kind).toBe('APP_LINKED')
    expect((await hr.listLinkableMembers()).some((m) => m.userId === 'user_hedi')).toBe(false)

    await expect(hr.linkEmployeeUser('emp_youssef', 'user_hedi')).rejects.toBeInstanceOf(HrAccessError)

    const unlinked = await hr.unlinkEmployeeUser('emp_nour')
    expect(unlinked.userId).toBeNull()
    expect(unlinked.appAccess.state).toBe('NONE')

    await expect(
      hr.inviteEmployeeAppAccess('emp_nour', {
        email: HR_MOCK_OTHER_COMPANY_EMAIL,
        role: 'AGENT',
        allBrands: true,
        boutiqueIds: [],
      }),
    ).rejects.toMatchObject({ code: 'team.belongsToOtherCompany' })

    const invited = await hr.inviteEmployeeAppAccess('emp_nour', {
      email: 'nour@vea.test',
      role: 'PREPARATEUR',
      allBrands: false,
      boutiqueIds: ['boutique_vea'],
    })
    expect(invited.appAccess.state).toBe('INVITED')
    expect(invited.appAccess.role).toBe('PREPARATEUR')

    const cancelled = await hr.cancelEmployeeInvite('emp_nour')
    expect(cancelled.appAccess.state).toBe('NONE')

    const sara = await hr.linkEmployeeUser('emp_nour', 'user_rim')
    expect(sara.appAccess.state).toBe('LINKED')
    const disabled = await hr.disableEmployeeAppAccess('emp_nour')
    expect(disabled.appAccess.state).toBe('DISABLED')
  })
})
