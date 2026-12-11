import { buildRRule, expandOccurrences, parseRRule } from './calendar-rrule'

describe('calendar-rrule', () => {
  it('parses FREQ and UNTIL', () => {
    expect(parseRRule('FREQ=WEEKLY;UNTIL=20261231')).toEqual({
      freq: 'WEEKLY',
      until: expect.any(Date),
    })
    expect(parseRRule(null)).toBeNull()
    expect(parseRRule('FREQ=YEARLY')).toBeNull()
  })

  it('expands weekly occurrences inside a range', () => {
    const start = new Date('2026-12-01T10:00:00.000Z')
    const end = new Date('2026-12-01T11:00:00.000Z')
    const from = new Date('2026-12-01T00:00:00.000Z')
    const to = new Date('2026-12-22T00:00:00.000Z')
    const occs = expandOccurrences(start, end, 'FREQ=WEEKLY', from, to)
    // 1, 8, 15 Dec — 22 Dec 10:00 is after range end (22 Dec 00:00)
    expect(occs.length).toBe(3)
    expect(occs[0]!.start.toISOString()).toBe(start.toISOString())
    expect(occs[1]!.start.toISOString()).toBe('2026-12-08T10:00:00.000Z')
  })

  it('returns a single occurrence when recurrence is none', () => {
    const start = new Date('2026-12-10T09:00:00.000Z')
    const from = new Date('2026-12-01T00:00:00.000Z')
    const to = new Date('2026-12-31T00:00:00.000Z')
    expect(expandOccurrences(start, null, null, from, to)).toHaveLength(1)
    expect(expandOccurrences(start, null, null, new Date('2027-01-01'), to)).toHaveLength(0)
  })

  it('buildRRule', () => {
    expect(buildRRule('none')).toBeNull()
    expect(buildRRule('daily')).toBe('FREQ=DAILY')
    expect(buildRRule('monthly', '2026-12-31')).toBe('FREQ=MONTHLY;UNTIL=20261231')
  })
})
