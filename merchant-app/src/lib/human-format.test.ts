import { formatDuration, formatMoney } from '@afterlead/shared'
import { describe, expect, it } from 'vitest'

import { formatAppDateTime, formatAppTime } from './date-format'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

describe('formatDuration — human durations, never seconds', () => {
  it('rounds sub-minute values to « < 1 min »', () => {
    expect(formatDuration(42_000, 'en')).toBe('< 1 min')
  })
  it('minutes, hours + minutes, days + hours, then days only', () => {
    expect(formatDuration(45 * MIN, 'en')).toBe('45 min')
    expect(formatDuration(5 * HOUR + 20 * MIN + 59_000, 'en')).toBe('5 h 20 min')
    expect(formatDuration(2 * DAY + 8 * HOUR, 'en')).toBe('2 d 8 h')
    expect(formatDuration(12 * DAY + 3 * HOUR, 'en')).toBe('12 d')
  })
  it('localizes units', () => {
    expect(formatDuration(12 * DAY, 'fr')).toBe('12 j')
    expect(formatDuration(5 * HOUR, 'ar')).toBe('5 س')
  })
  it('missing or negative values read as a dash', () => {
    expect(formatDuration(null, 'fr')).toBe('—')
    expect(formatDuration(-1, 'fr')).toBe('—')
  })
})

describe('formatAppDateTime / formatAppTime — no seconds', () => {
  const at = '2026-11-12T13:05:47Z'
  it('date + time keeps hours and minutes only', () => {
    const out = formatAppDateTime(at)
    expect(out).toMatch(/\d{1,2}:05/)
    expect(out).not.toMatch(/:47/)
  })
  it('time of day has no seconds', () => {
    expect(formatAppTime(at)).not.toMatch(/:47/)
  })
  it('missing or invalid values read as a dash', () => {
    expect(formatAppDateTime(null)).toBe('—')
    expect(formatAppDateTime('not a date')).toBe('—')
  })
})

describe('formatMoney — TND, trimmed decimals, grouped thousands', () => {
  it('formats « 28 090,75 TND » (trailing zeros dropped)', () => {
    expect(formatMoney(28090.75).replace(/\s/g, ' ')).toBe('28 090,75 TND')
    expect(formatMoney(0).replace(/\s/g, ' ')).toBe('0 TND')
  })
})
