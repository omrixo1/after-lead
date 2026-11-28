// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'

import type { VariantOffers } from '@/lib/offers-api'

import { LineOfferChip, offerChoices } from './LineOfferControl'

const t = (key: string, params?: Record<string, string | number>) =>
  params ? `${key}:${Object.entries(params).map(([k, v]) => `${k}=${v}`).join(',')}` : key

const offers: VariantOffers = {
  variantId: 'v1',
  unitPrice: 24.95,
  offers: [
    { units: 1, price: null, discountPct: null, source: 'base' },
    { units: 2, price: null, discountPct: 20, source: 'default' },
    { units: 3, price: null, discountPct: 30, source: 'default' },
  ],
}

function render(node: React.ReactNode): HTMLElement {
  const host = document.createElement('div')
  document.body.appendChild(host)
  act(() => {
    createRoot(host).render(node)
  })
  return host
}

describe('confirmation line offers', () => {
  it('offerChoices lists every offer with its price (1 → 24.950, 2 → 39.920 −20%, 3 → 52.390 −30%)', () => {
    const choices = offerChoices(offers, 24.95)
    expect(choices.map((c) => [c.units, Number(c.price.toFixed(3)), Math.round(c.discountPct)])).toEqual([
      [1, 24.95, 0],
      [2, 39.92, 20],
      [3, 52.39, 30],
    ])
  })

  it('a product without offers is added as one unit at its price', () => {
    const choices = offerChoices(null, 12.5)
    expect(choices).toHaveLength(1)
    expect(choices[0]!.units).toBe(1)
    expect(choices[0]!.price).toBeCloseTo(12.5, 3)
  })

  it('the line chip is read-only: « 2 unités −20% », no button (no stepper, no pencil)', () => {
    const host = render(<LineOfferChip line={{ quantity: 2, unitPrice: 24.95, discountPct: 20 }} t={t as never} />)
    const chip = host.querySelector('[data-testid="offer-current"]')!
    expect(chip.textContent).toContain('count=2')
    expect(chip.textContent).toContain('pct=20')
    expect(host.querySelectorAll('button')).toHaveLength(0)
  })

  it('one chip style for every line: grey chip, the discount in green inside it', () => {
    const plain = render(<LineOfferChip line={{ quantity: 1, unitPrice: 24.95 }} t={t as never} />).querySelector('[data-testid="offer-current"]')!
    const disc = render(<LineOfferChip line={{ quantity: 2, unitPrice: 24.95, discountPct: 20 }} t={t as never} />).querySelector('[data-testid="offer-current"]')!
    expect(disc.className).toBe(plain.className)
    expect(disc.className).toContain('bg-neutral-100')
    expect(disc.querySelector('.text-emerald-700')?.textContent).toContain('pct=20')
  })

  it('no discount → no percentage on the chip', () => {
    const host = render(<LineOfferChip line={{ quantity: 1, unitPrice: 24.95 }} t={t as never} />)
    expect(host.textContent).not.toContain('pct=')
  })
})
