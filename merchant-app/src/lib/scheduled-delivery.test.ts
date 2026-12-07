import { describe, expect, it } from 'vitest'

import { addDays, isSunday, schedulePresets, validateScheduleDay } from './scheduled-delivery'

describe('scheduled delivery days', () => {
  // 2026-12-09 is a Wednesday.
  const today = '2026-12-09'

  it('accepts tomorrow up to 30 days ahead, never today, the past or a Sunday', () => {
    expect(validateScheduleDay('2026-12-10', today)).toBeNull()
    expect(validateScheduleDay(today, today)).toBe('past')
    expect(validateScheduleDay('2026-12-01', today)).toBe('past')
    expect(validateScheduleDay(addDays(today, 30), today)).toBeNull()
    expect(validateScheduleDay(addDays(today, 31), today)).toBe('tooFar')
    expect(validateScheduleDay('2026-12-13', today)).toBe('sunday')
    expect(validateScheduleDay('2026-02-30', today)).toBe('invalid')
  })

  it('presets: tomorrow, in 3 days, in 4 days, next week Monday', () => {
    expect(schedulePresets(today)).toEqual([
      { id: 'tomorrow', day: '2026-12-10' },
      { id: 'in3', day: '2026-12-12' },
      { id: 'in4', day: '2026-12-13' },
      { id: 'nextMonday', day: '2026-12-14' },
    ])
    expect(isSunday('2026-12-13')).toBe(true)
    // On a Monday « semaine prochaine » is the Monday after; on a Sunday it is tomorrow.
    expect(schedulePresets('2026-12-07').at(-1)?.day).toBe('2026-12-14')
    expect(schedulePresets('2026-12-13').at(-1)?.day).toBe('2026-12-14')
  })
})
