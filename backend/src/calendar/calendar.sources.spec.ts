import { CALENDAR_SOURCES, SOURCE_TONE } from './calendar.types'
import { expandOccurrences } from './calendar-rrule'

describe('calendar sources + recurrence', () => {
  it('exposes every derived + manual source with a tone', () => {
    expect(CALENDAR_SOURCES).toEqual([
      'callbacks',
      'deliveries',
      'pickups',
      'handouts',
      'purchases',
      'expenses',
      'closed',
      'personal',
      'team',
    ])
    for (const s of CALENDAR_SOURCES) {
      expect(SOURCE_TONE[s]).toBeTruthy()
    }
  })

  it('expands daily recurrence until the range end', () => {
    const start = new Date('2026-12-10T08:00:00.000Z')
    const from = new Date('2026-12-10T00:00:00.000Z')
    const to = new Date('2026-12-12T23:59:59.000Z')
    const occs = expandOccurrences(start, null, 'FREQ=DAILY;UNTIL=20261211', from, to)
    expect(occs.map((o) => o.start.toISOString().slice(0, 10))).toEqual([
      '2026-12-10',
      '2026-12-11',
    ])
  })
})
