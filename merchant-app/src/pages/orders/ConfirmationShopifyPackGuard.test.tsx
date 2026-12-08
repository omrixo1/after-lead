// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { VariantOffers } from '@/lib/offers-api'

import { LinePackControl } from './LinePackControl'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const offers: VariantOffers = {
  variantId: 'v-wax',
  unitPrice: 49.95,
  // No ×2 pack: only unit — Shopify ×2 must stay imported, never auto-snap to ×1.
  offers: [{ units: 1, price: null, discountPct: null, source: 'base' }],
}

vi.mock('@/lib/use-variant-offers', () => ({
  useVariantOffers: () => ({ offersOf: () => offers, isLoading: false }),
}))
vi.mock('@/lib/use-offer-availability', () => ({
  useOfferAvailability: () => ({
    availabilityOf: () => ({ variantId: 'v-wax', tracked: false, available: null, readyBags: [] }),
    isLoading: false,
  }),
}))

const t = (key: string, params?: Record<string, string | number>) =>
  params ? `${key}:${Object.entries(params).map(([k, v]) => `${k}=${v}`).join(',')}` : key

describe('Confirmation Shopify ×2 with no ×2 pack', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('loads « 2 unités (Shopify) · 99,900 » and never fires offerChange / onPick on mount', async () => {
    const onPick = vi.fn()
    const host = document.createElement('div')
    document.body.appendChild(host)
    await act(async () => {
      createRoot(host).render(
        <LinePackControl
          token="tok"
          variantId="v-wax"
          productId="p-wax"
          line={{ quantity: 2, unitPrice: 49.95 }}
          unitsInOrder={2}
          currency="TND"
          formatMoney={(n) => n.toFixed(3)}
          t={t as never}
          onPick={onPick}
          importedFrom="Shopify"
        />,
      )
    })
    await act(async () => {
      await Promise.resolve()
    })

    const chip = host.querySelector('[data-testid="offer-imported"]')
    expect(chip?.textContent).toBe(
      'offers.imported:units=offers.units:count=2,channel=Shopify,total=99.900',
    )
    expect(onPick).not.toHaveBeenCalled()
    // No free quantity path that could PATCH.
    expect(host.querySelector('[data-testid="line-qty-stepper"]')).toBeNull()
    expect(host.querySelector('input')).toBeNull()
  })
})
