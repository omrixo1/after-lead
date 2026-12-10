// @vitest-environment node
import { describe, expect, it } from 'vitest'

import {
  defaultRelancePlan,
  formatRelancePreviewCompact,
  previewRelancePlan,
} from './relance-plan'

const settings = {
  workdayStart: '09:00',
  workdayEnd: '18:00',
  timezone: 'Africa/Tunis',
  workDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as Array<
    'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'
  >,
  closedDates: [] as string[],
  exceptionOpenings: [] as Array<{ date: string; start?: string; end?: string }>,
}

describe('relance plan preview', () => {
  it('builds a compact timeline with weekday then times', () => {
    const receivedAt = new Date('2026-03-10T10:00:00+01:00')
    const { points, afterLast } = previewRelancePlan({
      plan: defaultRelancePlan(),
      settings,
      receivedAt,
    })
    expect(points.length).toBe(5)
    expect(afterLast).toBe('UNREACHABLE')
    const line = formatRelancePreviewCompact({
      points,
      afterLast,
      timezone: 'Africa/Tunis',
      locale: 'fr-TN',
      finaleLabel: 'Injoignable',
    })
    expect(line).toMatch(/mardi/i)
    expect(line).toContain('→ Injoignable')
    expect(line).toMatch(/\d{2}:\d{2}/)
  })
})
