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

async function mountShopifyX2() {
  const onPick = vi.fn()
  const host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => {
    createRoot(host).render(
      <div>
        <button type="button" data-testid="status-menu">
          Status
        </button>
        <button type="button" data-testid="address-card">
          Address
        </button>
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
        />
      </div>,
    )
  })
  await act(async () => {
    await Promise.resolve()
  })
  return { host, onPick }
}

describe('Confirmation Shopify ×2 with no ×2 pack', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('loads « 2 unités (Shopify) · 99,900 » and never fires onPick on mount', async () => {
    const { host, onPick } = await mountShopifyX2()
    const chip = host.querySelector('[data-testid="offer-imported"]')
    expect(chip?.textContent).toBe(
      'offers.imported:units=offers.units:count=2,channel=Shopify,total=99.900',
    )
    expect(onPick).not.toHaveBeenCalled()
  })

  /**
   * #1065 (07/12 ~22:56): « Pack changé : 2 → 1 » was NOT an open/effect auto-write.
   * Real sender: LineOfferPicker menuitemradio onClick → changeLineOffer → applyLineOffer →
   * offerChangeMutation { units: 1 }. Shopify ×2 with only ×1 in catalog shows one menu item;
   * a single click was enough. Journal used packChangedOne (no Shopify lower reason yet).
   */
  it('clicking around (status, address, Escape, open/close pack menu) still sends zero offerChange', async () => {
    const { host, onPick } = await mountShopifyX2()

    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-testid="status-menu"]')!.click()
      host.querySelector<HTMLButtonElement>('[data-testid="status-menu"]')!.click()
      host.querySelector<HTMLButtonElement>('[data-testid="address-card"]')!.click()
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })

    const chip = host.querySelector<HTMLButtonElement>('[data-testid="offer-imported"]')!
    await act(async () => {
      chip.click()
    })
    expect(document.querySelector('[data-testid="line-offer-menu"]')).toBeTruthy()
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      // Close by toggling the chip again if the menu is still open.
      if (document.querySelector('[data-testid="line-offer-menu"]')) chip.click()
    })

    expect(onPick).not.toHaveBeenCalled()
    expect(host.querySelector('[data-testid="offer-imported"]')?.textContent).toContain('99.900')
    expect(host.querySelector('[data-testid="offer-imported"]')?.textContent).toContain('count=2')
  })
})
