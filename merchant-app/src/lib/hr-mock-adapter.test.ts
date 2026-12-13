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
})
