import { describe, expect, it } from 'vitest'

import {
  applySmartTitlePatch,
  formatDurationLabel,
  hmToMinutes,
  minutesToHm,
  parseSmartTitle,
} from '@/lib/calendar-smart-title'

/** Fixed: Friday 11 Dec 2026 12:00 local. */
const NOW = new Date(2026, 11, 11, 12, 0, 0)

describe('parseSmartTitle', () => {
  it('parses demain + time', () => {
    const p = parseSmartTitle('Appeler demain 10h', NOW)
    expect(p.dateYmd).toBe('2026-12-12')
    expect(p.startHm).toBe('10:00')
    expect(p.cleanTitle).toBe('Appeler')
    expect(p.highlight).not.toBeNull()
  })

  it('parses weekday + time with minutes', () => {
    const p = parseSmartTitle('Standup lundi 14h30', NOW)
    // 11 Dec 2026 is Friday → next Monday = 14 Dec
    expect(p.dateYmd).toBe('2026-12-14')
    expect(p.startHm).toBe('14:30')
    expect(p.cleanTitle).toBe('Standup')
  })

  it('parses dd/mm date + time', () => {
    const p = parseSmartTitle('Livraison 15/12 9h', NOW)
    expect(p.dateYmd).toBe('2026-12-15')
    expect(p.startHm).toBe('09:00')
    expect(p.cleanTitle).toBe('Livraison')
  })

  it('parses duration 1h after a time', () => {
    const p = parseSmartTitle('Call demain 10h 1h', NOW)
    expect(p.dateYmd).toBe('2026-12-12')
    expect(p.startHm).toBe('10:00')
    expect(p.durationMinutes).toBe(60)
    expect(p.cleanTitle).toBe('Call')
  })

  it('parses bare 30 min as duration', () => {
    const p = parseSmartTitle('Sync 30 min', NOW)
    expect(p.durationMinutes).toBe(30)
    expect(p.startHm).toBeUndefined()
    expect(p.cleanTitle).toBe('Sync')
  })

  it('parses toute la journée', () => {
    const p = parseSmartTitle('Off toute la journée', NOW)
    expect(p.allDay).toBe(true)
    expect(p.cleanTitle).toBe('Off')
  })

  it('leaves titles without hints alone', () => {
    const p = parseSmartTitle('Appeler Intigo', NOW)
    expect(p.cleanTitle).toBe('Appeler Intigo')
    expect(p.dateYmd).toBeUndefined()
    expect(p.startHm).toBeUndefined()
    expect(p.highlight).toBeNull()
  })
})

describe('applySmartTitlePatch', () => {
  it('keeps duration when start time changes', () => {
    const next = applySmartTitlePatch(
      { cleanTitle: '', highlight: null, startHm: '19:15' },
      { dateYmd: '2026-12-11', startHm: '10:00', endHm: '11:00', allDay: false },
    )
    expect(next.startHm).toBe('19:15')
    expect(next.endHm).toBe('20:15')
  })

  it('applies duration onto current start', () => {
    const next = applySmartTitlePatch(
      { cleanTitle: '', highlight: null, durationMinutes: 90 },
      { dateYmd: '2026-12-11', startHm: '19:15', endHm: '20:15', allDay: false },
    )
    expect(next.endHm).toBe('20:45')
  })
})

describe('time helpers', () => {
  it('round-trips hm', () => {
    expect(minutesToHm(hmToMinutes('20:15'))).toBe('20:15')
  })
  it('formats duration', () => {
    expect(formatDurationLabel(15)).toBe('15 min')
    expect(formatDurationLabel(60)).toBe('1 h')
    expect(formatDurationLabel(90)).toBe('1 h 30')
  })
})
