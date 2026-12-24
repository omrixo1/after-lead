import { describe, expect, it } from 'vitest'

import { kitCompositionLabel, kitReservationState } from './kit-line'

describe('kit drawer line', () => {
  it('shows composition instead of a raw unit count', () => {
    expect(
      kitCompositionLabel([
        { title: 'Gélules', qty: 2 },
        { title: 'Gel', qty: 1 },
      ]),
    ).toBe('2× Gélules + 1× Gel')
  })

  it('never shows Default Title — uses the product name', () => {
    expect(
      kitCompositionLabel([
        { productTitle: 'Gélules', title: 'Default Title', qty: 1 },
        { productTitle: 'Gel', title: 'Default Title', qty: 1 },
      ]),
    ).toBe('1× Gélules + 1× Gel')
    expect(kitCompositionLabel([{ title: 'Default Title', qty: 1 }])).toBe('')
  })

  it('reserved after confirm, awaiting while still pending', () => {
    expect(kitReservationState('confirmed')).toBe('reserved')
    expect(kitReservationState('pending')).toBe('awaiting')
  })
})
