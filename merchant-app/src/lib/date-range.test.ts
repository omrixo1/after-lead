import { describe, expect, it } from 'vitest'
import {
  dmyToYmd,
  inclusiveDayCount,
  rangeForPreset,
  ymdInTimeZone,
  ymdToDmy,
} from '@afterlead/ui'

import {
  applyDateRangeToParams,
  readDateRangeFromParams,
} from '@/components/charts/use-date-range-url'

describe('date range helpers', () => {
  it('23:30 Africa/Tunis still counts as today', () => {
    // 22:30 UTC = 23:30 in Africa/Tunis (UTC+1).
    const instant = new Date('2026-12-24T22:30:00.000Z')
    expect(ymdInTimeZone(instant, 'Africa/Tunis')).toBe('2026-12-24')
    expect(ymdInTimeZone(new Date('2026-12-24T23:30:00.000Z'), 'Africa/Tunis')).toBe('2026-12-25')
  })

  it('does not use the browser zone for today', () => {
    const instant = new Date('2026-12-24T22:30:00.000Z')
    expect(ymdInTimeZone(instant, 'UTC')).toBe('2026-12-24')
    expect(ymdInTimeZone(instant, 'Pacific/Auckland')).toBe('2026-12-25')
  })

  it('parses typed dd/mm/yyyy and rejects invalid days', () => {
    expect(dmyToYmd('08/12/2026')).toBe('2026-12-08')
    expect(dmyToYmd('31/02/2026')).toBeNull()
    expect(ymdToDmy('2026-12-08')).toBe('08/12/2026')
  })

  it('counts inclusive days', () => {
    expect(inclusiveDayCount('2026-12-08', '2026-12-17')).toBe(10)
  })

  it('URL round-trip keeps from/to', () => {
    const today = '2026-12-24'
    const written = applyDateRangeToParams(new URLSearchParams('tab=list'), {
      preset: 'custom',
      from: '2026-12-08',
      to: '2026-12-17',
    })
    expect(written.get('from')).toBe('2026-12-08')
    expect(written.get('to')).toBe('2026-12-17')
    expect(written.get('tab')).toBe('list')
    const read = readDateRangeFromParams(written, today, 'today')
    expect(read).toEqual({ preset: 'custom', from: '2026-12-08', to: '2026-12-17' })
  })

  it('infers a preset from a matching URL range', () => {
    const today = '2026-12-24'
    const params = applyDateRangeToParams(new URLSearchParams(), {
      preset: '7d',
      ...rangeForPreset('7d', today),
    })
    expect(readDateRangeFromParams(params, today).preset).toBe('7d')
  })
})
