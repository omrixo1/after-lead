// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'

import type { VariantOffers } from '@/lib/offers-api'

import { LinePackControl } from './LinePackControl'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let offers: VariantOffers | undefined
vi.mock('@/lib/use-variant-offers', () => ({
  useVariantOffers: () => ({ offersOf: () => offers, isLoading: false }),
}))
vi.mock('@/lib/use-offer-availability', () => ({
  useOfferAvailability: () => ({
    availabilityOf: () => ({ variantId: 'v1', tracked: false, available: null, readyBags: [] }),
    isLoading: false,
  }),
}))

const t = (key: string, params?: Record<string, string | number>) =>
  params ? `${key}:${Object.entries(params).map(([k, v]) => `${k}=${v}`).join(',')}` : key

const base = { units: 1, price: null, discountPct: null, source: 'base' as const }

function render(
  line: { quantity: number; unitPrice: number; discountPct?: number },
  props: { importedFrom?: string | null; canDefinePacks?: boolean; isBundle?: boolean } = {},
) {
  document.body.innerHTML = ''
  const onPick = vi.fn()
  const host = document.createElement('div')
  document.body.appendChild(host)
  act(() => {
    createRoot(host).render(
      <LinePackControl
        token="tok"
        variantId="v1"
        productId="p1"
        line={line}
        unitsInOrder={line.quantity}
        currency="TND"
        formatMoney={(n) => n.toFixed(3)}
        t={t as never}
        onPick={onPick}
        importedFrom={props.importedFrom}
        canDefinePacks={props.canDefinePacks}
        isBundle={props.isBundle}
      />,
    )
  })
  return { host, onPick }
}

async function openMenu(host: HTMLElement, testId = 'offer-current') {
  await act(async () => {
    host.querySelector<HTMLButtonElement>(`button[data-testid="${testId}"]`)!.click()
  })
  return [...document.querySelectorAll<HTMLButtonElement>('[data-testid="line-offer-option"]')]
}

function expectNoFreeQuantity(host: HTMLElement) {
  expect(host.querySelector('[data-testid="line-qty-stepper"]')).toBeNull()
  expect(host.querySelector('input')).toBeNull()
  expect(document.querySelector('[aria-label="confirmationQueue.line.qtyMore"]')).toBeNull()
  expect(document.querySelector('[aria-label="confirmationQueue.line.qtyLess"]')).toBeNull()
}

describe('LinePackControl (a line quantity is a pack, never a free value)', () => {
  it('a. the product’s own packs: the pack picker, no − n + stepper; picking a pack sends that pack', async () => {
    offers = {
      variantId: 'v1',
      unitPrice: 49.95,
      offers: [base, { units: 2, price: 89.9, discountPct: null, source: 'override' }],
    }
    const { host, onPick } = render({ quantity: 1, unitPrice: 49.95 })
    expectNoFreeQuantity(host)
    const options = await openMenu(host)
    expect(options.map((o) => o.textContent)).toEqual([
      'offers.unit:count=149.950',
      expect.stringMatching(/^offers\.units:count=2offers\.discountBadge:pct=10(\.0)?89\.900$/),
    ])
    expect(options.map((o) => o.getAttribute('aria-checked'))).toEqual(['true', 'false'])
    expectNoFreeQuantity(host)
    await act(async () => {
      options[1]!.click()
    })
    expect(onPick).toHaveBeenCalledTimes(1)
    expect(onPick.mock.calls[0]![0]).toMatchObject({ units: 2, price: 89.9 })
  })

  it('b. the workspace defaults (×2 / ×3 with their discount) when the product has none of its own', async () => {
    offers = {
      variantId: 'v1',
      unitPrice: 24.95,
      offers: [
        base,
        { units: 2, price: null, discountPct: 20, source: 'default' },
        { units: 3, price: null, discountPct: 30, source: 'default' },
      ],
    }
    const { host } = render({ quantity: 2, unitPrice: 24.95, discountPct: 20 })
    expectNoFreeQuantity(host)
    const options = await openMenu(host)
    expect(options.map((o) => o.textContent?.slice(-6))).toEqual(['24.950', '39.920', '52.390'])
    expect(options.map((o) => o.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false'])
  })

  it('c. no pack at all: ×1 as a read-only chip, « Définir les packs » for owners / admins only (product › Offres)', () => {
    offers = { variantId: 'v1', unitPrice: 49.95, offers: [base] }
    const owner = render({ quantity: 1, unitPrice: 49.95 }, { canDefinePacks: true })
    expectNoFreeQuantity(owner.host)
    expect(owner.host.querySelector('button')).toBeNull()
    expect(owner.host.querySelector('[data-testid="offer-current"]')?.textContent).toBe('offers.unit:count=1')
    const link = owner.host.querySelector<HTMLAnchorElement>('[data-testid="define-packs-link"]')!
    expect(link.textContent).toBe('offers.definePacks')
    expect(link.getAttribute('href')).toBe('/app/products/p1?tab=offres')

    const agent = render({ quantity: 1, unitPrice: 49.95 }, { canDefinePacks: false })
    expect(agent.host.querySelector('[data-testid="define-packs-link"]')).toBeNull()
    expect(agent.host.querySelector('button')).toBeNull()
  })

  it('a Shopify quantity / price matching no pack is kept as a grey « 2 unités (Shopify) » chip; a real pack can replace it', async () => {
    offers = { variantId: 'v1', unitPrice: 49.95, offers: [base] }
    const { host, onPick } = render({ quantity: 2, unitPrice: 49.95 }, { importedFrom: 'Shopify', canDefinePacks: true })
    expectNoFreeQuantity(host)
    const chip = host.querySelector<HTMLButtonElement>('button[data-testid="offer-imported"]')!
    expect(chip.textContent).toBe('offers.imported:units=offers.units:count=2,channel=Shopify,total=99.900')
    expect(chip.className).toContain('text-content-secondary')
    expect(chip.title).toBe('offers.importedHint')
    // Opening Confirmation / mounting the chip must never call onPick (no silent ×1 snap).
    expect(onPick).not.toHaveBeenCalled()
    // Only real packs are offered, none checked: the imported value can never be picked back.
    const options = await openMenu(host, 'offer-imported')
    expect(options).toHaveLength(1)
    expect(options[0]!.getAttribute('aria-checked')).toBe('false')
    await act(async () => {
      options[0]!.click()
    })
    expect(onPick.mock.calls[0]![0]).toMatchObject({ units: 1, price: 49.95 })
  })

  it('an imported line next to a different ×2 pack is still « imported » (same units, other price): nothing checked', async () => {
    offers = {
      variantId: 'v1',
      unitPrice: 49.95,
      offers: [base, { units: 2, price: 89.9, discountPct: null, source: 'override' }],
    }
    const { host } = render({ quantity: 2, unitPrice: 49.95 }, { importedFrom: null })
    expect(host.querySelector('button[data-testid="offer-imported"]')?.textContent).toBe(
      'offers.imported:units=offers.units:count=2,channel=offers.importedOff,total=99.900',
    )
    const options = await openMenu(host, 'offer-imported')
    expect(options.map((o) => o.getAttribute('aria-checked'))).toEqual(['false', 'false'])
  })

  it('a bundle line is read-only (no picker, no stepper)', () => {
    offers = undefined
    const { host } = render({ quantity: 1, unitPrice: 30 }, { isBundle: true })
    expectNoFreeQuantity(host)
    expect(host.querySelector('button')).toBeNull()
  })
})
