import { describe, expect, it } from 'vitest'

import { adjustHrWorkingDaysForHalfDays, countHrWorkingDays } from './hr-working-days'
import type { HrWorkingDay } from './hr-payroll-params'

const MON_SAT: HrWorkingDay[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat']

describe('countHrWorkingDays', () => {
  it('counts Sun→Thu 20–24 Dec 2026 as 4 (Mon–Thu) under Mon–Sat', () => {
    // 20 Sun, 21 Mon, 22 Tue, 23 Wed, 24 Thu
    expect(countHrWorkingDays('2026-12-20', '2026-12-24', MON_SAT)).toBe(4)
  })

  it('starts on Sunday and only counts working days after', () => {
    expect(countHrWorkingDays('2026-12-20', '2026-12-21', MON_SAT)).toBe(1)
    expect(countHrWorkingDays('2026-12-20', '2026-12-20', MON_SAT)).toBe(0)
  })

  it('subtracts public holidays that fall on working days', () => {
    // 21–24 Dec = Mon–Thu = 4; holiday on Tue 22 → 3
    expect(
      countHrWorkingDays('2026-12-20', '2026-12-24', MON_SAT, ['2026-12-22']),
    ).toBe(3)
  })

  it('does not subtract a holiday on a non-working day (already excluded)', () => {
    expect(
      countHrWorkingDays('2026-12-20', '2026-12-24', MON_SAT, ['2026-12-20']),
    ).toBe(4)
  })

  it('returns 0 for inverted or empty ranges', () => {
    expect(countHrWorkingDays('2026-12-24', '2026-12-20', MON_SAT)).toBe(0)
    expect(countHrWorkingDays('', '2026-12-24', MON_SAT)).toBe(0)
  })
})

describe('adjustHrWorkingDaysForHalfDays', () => {
  it('subtracts half days', () => {
    expect(adjustHrWorkingDaysForHalfDays(4, { startHalfDay: true })).toBe(3.5)
    expect(adjustHrWorkingDaysForHalfDays(4, { startHalfDay: true, endHalfDay: true })).toBe(3)
  })
})
