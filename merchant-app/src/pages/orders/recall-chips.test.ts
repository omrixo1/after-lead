import { describe, expect, it } from 'vitest'

import { RECALL_CHIPS, recallChipView } from './recall-chips'

const chip = (preset: string) => RECALL_CHIPS.find((c) => c.preset === preset)!
/** Tunis is UTC+1 all year. */
const tunisAt = (h: number, m = 0) => new Date(Date.UTC(2026, 5, 15, h - 1, m))
const hours = { start: '09:00', end: '21:00' }

describe('recallChipView', () => {
  it('shows the target time inside call hours', () => {
    expect(recallChipView(chip('30m'), hours, tunisAt(12, 0))).toEqual({ hint: '12:30', hidden: false })
  })

  it('shifts options past closing to tomorrow morning', () => {
    const view = recallChipView(chip('2h'), hours, tunisAt(20, 0))
    expect(view.hidden).toBe(false)
    expect(view.hint).toContain('09:00')
    expect(view.hint).not.toBe('22:00')
  })

  it('moves options before opening to the opening time', () => {
    expect(recallChipView(chip('15m'), hours, tunisAt(7, 0)).hint).toBe('09:00')
  })

  it('hides "tonight" once its time has passed', () => {
    expect(recallChipView(chip('tonight_18'), hours, tunisAt(15, 0))).toEqual({ hint: '20:00', hidden: false })
    expect(recallChipView(chip('tonight_18'), hours, tunisAt(20, 30)).hidden).toBe(true)
  })

  it('"tomorrow morning" is never midnight', () => {
    const allDay = { start: '00:00', end: '24:00' }
    expect(recallChipView(chip('tomorrow_morning'), allDay, tunisAt(12)).hint).toContain('09:00')
    expect(recallChipView(chip('tomorrow_morning'), hours, tunisAt(12)).hint).toContain('09:00')
    expect(recallChipView(chip('tomorrow_morning'), { start: '08:30', end: '19:00' }, tunisAt(12)).hint).toContain('08:30')
  })
})
