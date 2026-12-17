import { describe, expect, it } from 'vitest'

import { formatHrDate, formatHrPhone, formatHrSeniority, hrSeniorityMonths } from '@/lib/hr-format'

describe('HR display helpers', () => {
  it('formats dates with the year', () => {
    const d = formatHrDate('2024-06-15')
    expect(d).toMatch(/15/)
    expect(d).toMatch(/2024/)
    expect(formatHrDate('1995-11-03')).toMatch(/1995/)
  })

  it('formats Tunisia phones as +216 20 222 222', () => {
    expect(formatHrPhone('+21620222222')).toBe('+216 20 222 222')
    expect(formatHrPhone('20222222')).toBe('+216 20 222 222')
    expect(formatHrPhone('21620111111')).toBe('+216 20 111 111')
  })

  it('computes seniority in whole months', () => {
    expect(hrSeniorityMonths('2024-06-15', new Date(2026, 11, 13))).toBe(30)
  })

  it('formats seniority with French grammar keys', () => {
    const t = (key: string, vars?: Record<string, string | number>) => {
      if (key === 'hr.employees.seniorityYearsOne') return `1 an ${vars?.months} mois`
      if (key === 'hr.employees.seniorityMonths') return `${vars?.months} mois`
      if (key === 'hr.employees.seniorityMonthOne') return '1 mois'
      if (key === 'hr.employees.seniorityYearOnlyOne') return '1 an'
      return key
    }
    // 23 months from 2025-01-15 to 2026-12-15 → 1 an 11 mois
    expect(formatHrSeniority(t as never, '2025-01-15', new Date(2026, 11, 15))).toBe(
      '1 an 11 mois',
    )
    expect(formatHrSeniority(t as never, '2026-09-15', new Date(2026, 11, 15))).toBe('3 mois')
  })
})
