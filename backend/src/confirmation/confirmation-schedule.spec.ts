import {
  addMinutesClampedToWorkday,
  clampToWorkingHours,
  isWithinCallHours,
  resolveRecallAt,
  zonedDateTime,
  zonedParts,
} from './confirmation-schedule'
import { DEFAULT_CONFIRMATION_SETTINGS } from './confirmation.types'

const settings = {
  ...DEFAULT_CONFIRMATION_SETTINGS,
  workdayStart: '09:00',
  workdayEnd: '18:00',
  timezone: 'Africa/Tunis',
}

describe('confirmation schedule', () => {
  it('keeps callback inside working hours', () => {
    const mid = zonedDateTime('Africa/Tunis', 2026, 6, 15, 12, 0)
    const next = addMinutesClampedToWorkday(mid, 30, settings)
    const p = zonedParts(next, 'Africa/Tunis')
    expect(p.hour).toBe(12)
    expect(p.minute).toBe(30)
  })

  it('rolls after workday end to next morning', () => {
    const late = zonedDateTime('Africa/Tunis', 2026, 6, 15, 17, 45)
    const next = addMinutesClampedToWorkday(late, 60, settings)
    const p = zonedParts(next, 'Africa/Tunis')
    expect(p.day).toBe(16)
    expect(p.hour).toBe(9)
    expect(p.minute).toBe(0)
  })

  it('clamps before workday start to morning', () => {
    const early = zonedDateTime('Africa/Tunis', 2026, 6, 15, 7, 0)
    const clamped = clampToWorkingHours(early, settings)
    const p = zonedParts(clamped, 'Africa/Tunis')
    expect(p.hour).toBe(9)
    expect(p.minute).toBe(0)
  })

  it('skips clamping when workday is all day', () => {
    const allDay = { ...settings, workdayStart: '00:00', workdayEnd: '24:00' }
    const late = zonedDateTime('Africa/Tunis', 2026, 6, 15, 23, 30)
    const clamped = clampToWorkingHours(late, allDay)
    expect(clamped.getTime()).toBe(late.getTime())
  })

  it('resolveRecallAt 15m preset adds 15 minutes inside the workday', () => {
    const now = zonedDateTime('Africa/Tunis', 2026, 6, 15, 12, 0)
    const next = resolveRecallAt('15m', undefined, now, settings)
    const p = zonedParts(next, 'Africa/Tunis')
    expect(p.hour).toBe(12)
    expect(p.minute).toBe(15)
  })

  it('resolveRecallAt tonight = 1h before end of call hours', () => {
    const custom = { ...settings, workdayStart: '08:30', workdayEnd: '19:00' }
    const noon = zonedDateTime('Africa/Tunis', 2026, 6, 15, 12, 0)
    const tonight = resolveRecallAt('tonight_18', undefined, noon, custom)
    const t = zonedParts(tonight, 'Africa/Tunis')
    expect(t.day).toBe(15)
    expect(t.hour).toBe(18)
    expect(t.minute).toBe(0)
    // Après l’heure cible, on vise le lendemain à la même heure.
    const later = zonedDateTime('Africa/Tunis', 2026, 6, 15, 18, 30)
    const rolled = resolveRecallAt('tonight_18', undefined, later, custom)
    const r = zonedParts(rolled, 'Africa/Tunis')
    expect(r.day).toBe(16)
    expect(r.hour).toBe(18)
    // Horaires par défaut 09:00–18:00 → ce soir à 17:00.
    const dflt = resolveRecallAt('tonight_18', undefined, noon, settings)
    const d = zonedParts(dflt, 'Africa/Tunis')
    expect(d.hour).toBe(17)
    expect(d.minute).toBe(0)
  })

  it('resolveRecallAt tomorrow morning = start of call hours (also legacy tomorrow_10)', () => {
    const custom = { ...settings, workdayStart: '08:30', workdayEnd: '19:00' }
    const now = zonedDateTime('Africa/Tunis', 2026, 6, 15, 14, 0)
    for (const preset of ['tomorrow_morning', 'tomorrow_10'] as const) {
      const next = resolveRecallAt(preset, undefined, now, custom)
      const p = zonedParts(next, 'Africa/Tunis')
      expect(p.day).toBe(16)
      expect(p.hour).toBe(8)
      expect(p.minute).toBe(30)
    }
  })

  it('resolveRecallAt tomorrow morning / afternoon', () => {
    const now = zonedDateTime('Africa/Tunis', 2026, 6, 15, 14, 0)
    const morning = resolveRecallAt('tomorrow_morning', undefined, now, settings)
    const afternoon = resolveRecallAt('tomorrow_afternoon', undefined, now, settings)
    const m = zonedParts(morning, 'Africa/Tunis')
    const a = zonedParts(afternoon, 'Africa/Tunis')
    expect(m.day).toBe(16)
    expect(m.hour).toBe(9)
    expect(a.day).toBe(16)
    expect(a.hour).toBe(14)
  })

  describe('isWithinCallHours', () => {
    it('true inside weekday window', () => {
      // 2026-06-15 = Monday
      const noon = zonedDateTime('Africa/Tunis', 2026, 6, 15, 12, 0)
      expect(isWithinCallHours(noon, settings)).toBe(true)
    })

    it('false before start / after end', () => {
      const early = zonedDateTime('Africa/Tunis', 2026, 6, 15, 8, 0)
      const late = zonedDateTime('Africa/Tunis', 2026, 6, 15, 18, 0)
      expect(isWithinCallHours(early, settings)).toBe(false)
      expect(isWithinCallHours(late, settings)).toBe(false)
    })

    it('false on non-work day', () => {
      const monOnly = { ...settings, workDays: ['mon' as const] }
      // 2026-06-16 = Tuesday
      const tue = zonedDateTime('Africa/Tunis', 2026, 6, 16, 12, 0)
      expect(isWithinCallHours(tue, monOnly)).toBe(false)
    })

    it('false on closed date', () => {
      const closed = { ...settings, closedDates: ['2026-06-15'] }
      const noon = zonedDateTime('Africa/Tunis', 2026, 6, 15, 12, 0)
      expect(isWithinCallHours(noon, closed)).toBe(false)
    })

    it('exception opening overrides closed / off day', () => {
      const base = {
        ...settings,
        workDays: ['mon' as const],
        closedDates: ['2026-06-16'],
        exceptionOpenings: [{ date: '2026-06-16', start: '10:00', end: '12:00' }],
      }
      const open = zonedDateTime('Africa/Tunis', 2026, 6, 16, 11, 0)
      const after = zonedDateTime('Africa/Tunis', 2026, 6, 16, 13, 0)
      expect(isWithinCallHours(open, base)).toBe(true)
      expect(isWithinCallHours(after, base)).toBe(false)
    })
  })
})
