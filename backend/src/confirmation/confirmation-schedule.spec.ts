import {
  addMinutesClampedToWorkday,
  clampToWorkingHours,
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
})
