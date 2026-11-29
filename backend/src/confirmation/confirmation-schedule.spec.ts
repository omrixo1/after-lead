import {
  addMinutesClampedToWorkday,
  clampToWorkingHours,
  isWithinCallHours,
  nextCallWindowOpenAt,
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

  describe('recall presets respect call hours', () => {
    const tz = 'Africa/Tunis'
    const at = (d: Date) => {
      const p = zonedParts(d, tz)
      return `${p.year}-${p.month}-${p.day} ${p.hour}:${String(p.minute).padStart(2, '0')}`
    }
    const allDay = { ...settings, workdayStart: '00:00', workdayEnd: '24:00' }
    const weekdays = { ...settings, workDays: ['mon', 'tue', 'wed', 'thu', 'fri'] as typeof settings.workDays }

    it('tomorrow morning is 09:00 for a 24h workspace, never midnight', () => {
      const now = zonedDateTime(tz, 2026, 6, 15, 22, 0)
      expect(at(resolveRecallAt('tomorrow_morning', undefined, now, allDay))).toBe('2026-6-16 9:00')
    })

    it('tomorrow morning skips non-working and closed days', () => {
      // Vendredi 19/06 → lundi 22/06 ; lundi fermé → mardi 23/06
      const fri = zonedDateTime(tz, 2026, 6, 19, 15, 0)
      expect(at(resolveRecallAt('tomorrow_morning', undefined, fri, weekdays))).toBe('2026-6-22 9:00')
      expect(
        at(resolveRecallAt('tomorrow_morning', undefined, fri, { ...weekdays, closedDates: ['2026-06-22'] })),
      ).toBe('2026-6-23 9:00')
    })

    it('relative presets past closing move to the next opening', () => {
      const fri = zonedDateTime(tz, 2026, 6, 19, 17, 30)
      expect(at(resolveRecallAt('1h', undefined, fri, weekdays))).toBe('2026-6-22 9:00')
      expect(at(resolveRecallAt('2h', undefined, zonedDateTime(tz, 2026, 6, 15, 17, 0), settings))).toBe('2026-6-16 9:00')
    })

    it('tonight on a 24h workspace is 20:00', () => {
      const noon = zonedDateTime(tz, 2026, 6, 15, 12, 0)
      expect(at(resolveRecallAt('tonight_18', undefined, noon, allDay))).toBe('2026-6-15 20:00')
    })

    it('new workspaces get 09:00–21:00 → tonight 20:00', () => {
      const newTenant = { ...settings, workdayStart: '09:00', workdayEnd: '21:00' }
      const noon = zonedDateTime(tz, 2026, 6, 15, 12, 0)
      expect(at(resolveRecallAt('tonight_18', undefined, noon, newTenant))).toBe('2026-6-15 20:00')
    })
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

  describe('nextCallWindowOpenAt', () => {
    const tz = 'Africa/Tunis'
    const at = (d: Date | null) => {
      const p = zonedParts(d!, tz)
      return `${p.year}-${p.month}-${p.day} ${p.hour}:${String(p.minute).padStart(2, '0')}`
    }

    it('avant l’ouverture → ce matin', () => {
      expect(at(nextCallWindowOpenAt(zonedDateTime(tz, 2026, 6, 15, 7, 0), settings))).toBe('2026-6-15 9:00')
    })

    it('après la fermeture → lendemain (y compris changement de mois)', () => {
      expect(at(nextCallWindowOpenAt(zonedDateTime(tz, 2026, 6, 15, 19, 0), settings))).toBe('2026-6-16 9:00')
      expect(at(nextCallWindowOpenAt(zonedDateTime(tz, 2026, 6, 30, 19, 0), settings))).toBe('2026-7-1 9:00')
    })

    it('saute week-end et jours fermés, respecte les ouvertures exceptionnelles', () => {
      const weekdays = { ...settings, workDays: ['mon', 'tue', 'wed', 'thu', 'fri'] as typeof settings.workDays }
      // Samedi 20/06 soir → lundi 22/06
      expect(at(nextCallWindowOpenAt(zonedDateTime(tz, 2026, 6, 20, 19, 0), weekdays))).toBe('2026-6-22 9:00')
      // Lundi fermé → mardi
      expect(
        at(nextCallWindowOpenAt(zonedDateTime(tz, 2026, 6, 20, 19, 0), { ...weekdays, closedDates: ['2026-06-22'] })),
      ).toBe('2026-6-23 9:00')
      // Dimanche ouvert exceptionnellement à 10:30
      expect(
        at(
          nextCallWindowOpenAt(zonedDateTime(tz, 2026, 6, 20, 19, 0), {
            ...weekdays,
            exceptionOpenings: [{ date: '2026-06-21', start: '10:30' }],
          }),
        ),
      ).toBe('2026-6-21 10:30')
    })

    it('null si aucune ouverture sous 14 jours', () => {
      const closedAll = Array.from({ length: 16 }, (_, i) => {
        const d = new Date(Date.UTC(2026, 5, 15 + i))
        return d.toISOString().slice(0, 10)
      })
      expect(nextCallWindowOpenAt(zonedDateTime(tz, 2026, 6, 15, 19, 0), { ...settings, closedDates: closedAll })).toBeNull()
    })
  })
})
