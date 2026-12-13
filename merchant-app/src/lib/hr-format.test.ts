import { describe, expect, it } from 'vitest'

import { formatHrDate, formatHrPhone, hrSeniorityMonths } from '@/lib/hr-format'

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
})
