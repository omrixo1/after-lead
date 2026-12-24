import { describe, expect, it } from 'vitest'

import { formatHandoutDuration, parcelsMadeText } from './handout-history'

const t = (key: string, vars?: Record<string, string | number>) => {
  if (key === 'wmsHandout.history.duration') return `${vars?.h} h ${vars?.m} min`
  if (key === 'wmsHandout.history.durationMin') return `${vars?.m} min`
  if (key === 'wmsHandout.history.parcel') return `${vars?.n} × ${vars?.name}`
  return key
}

describe('handout history labels', () => {
  it('formats duration and parcels by format', () => {
    expect(formatHandoutDuration(90 * 60_000, t as never)).toBe('1 h 30 min')
    expect(
      parcelsMadeText(
        {
          parcels: [
            { templateId: 'a', name: 'Pack 2', code: 'P2', parcels: 3 },
            { templateId: 'b', name: 'Unité', code: 'U', parcels: 2 },
          ],
        },
        t as never,
      ),
    ).toBe('3 × Pack 2, 2 × Unité')
  })
})
