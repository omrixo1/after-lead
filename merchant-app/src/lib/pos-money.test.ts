import { describe, expect, it } from 'vitest'

import { formatPosAmount, formatPosMoney } from '@/lib/pos-money'

describe('pos-money', () => {
  it('formats with fr-TN thousands separator and trims trailing zeros', () => {
    expect(formatPosAmount(2629.95)).toMatch(/2[\u202f\u00a0 ]629,95/)
    expect(formatPosMoney(2629.95)).toMatch(/2[\u202f\u00a0 ]629,95 TND/)
  })

  it('handles zero and invalid', () => {
    expect(formatPosMoney(0)).toMatch(/0 TND/)
    expect(formatPosMoney(Number.NaN)).toMatch(/0 TND/)
  })
})
