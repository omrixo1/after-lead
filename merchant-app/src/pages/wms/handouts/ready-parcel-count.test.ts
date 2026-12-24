import { describe, expect, it } from 'vitest'

import { readyParcelCount } from './ready-parcel-count'

describe('readyParcelCount', () => {
  it('sums parcels so Préparation, Colis prêts and Stock share one number', () => {
    expect(readyParcelCount([{ parcels: 3 }, { parcels: 2 }, { parcels: 0 }])).toBe(5)
    expect(readyParcelCount([])).toBe(0)
  })
})
