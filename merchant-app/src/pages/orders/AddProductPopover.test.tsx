// @vitest-environment happy-dom
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { VariantOffers } from '@/lib/offers-api'

import { AddProductPopover, type AddProductPick, type OrderProduct } from './AddProductPopover'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const searchVariants = vi.fn()
vi.mock('@/lib/inventory-api', () => ({ searchVariants: (...a: unknown[]) => searchVariants(...a) }))

const offersByVariant: Record<string, VariantOffers> = {
  wax: {
    variantId: 'wax',
    unitPrice: 24.95,
    offers: [
      { units: 1, price: null, discountPct: null, source: 'base' },
      { units: 2, price: null, discountPct: 20, source: 'default' },
      { units: 3, price: null, discountPct: 30, source: 'default' },
    ],
  },
}
let offersLoading = false
vi.mock('@/lib/use-variant-offers', () => ({
  // Like the real hook: answers only for the ids it was asked for (a product without offers answers nothing).
  useVariantOffers: (_token: string | null, ids: string[]) => ({
    offersOf: (id: string | null | undefined) => (id && ids.includes(id) && !offersLoading ? (offersByVariant[id] ?? undefined) : undefined),
    isLoading: offersLoading && ids.length > 0,
  }),
}))

// Cross-sell: rewritten by each test.
let suggestionItems: Array<{ productId: string; variantId: string; title: string; variantTitle: string | null; imageUrl: string | null; sku: string | null; price: number }> = []
let suggestionsLoading = false
vi.mock('@/lib/use-offer-suggestions', () => ({
  useOfferSuggestions: () => ({ items: suggestionItems, isLoading: suggestionsLoading }),
}))

// Stock side: `stockByVariant` is rewritten by each test.
let stockByVariant: Record<string, { variantId: string; tracked: boolean; available: number | null; readyBags: number[] }> = {}
vi.mock('@/lib/use-offer-availability', () => ({
  useOfferAvailability: () => ({ availabilityOf: (id: string) => stockByVariant[id], isLoading: false }),
}))

const t = (key: string, params?: Record<string, string | number>) =>
  params ? `${key}:${Object.entries(params).map(([k, v]) => `${k}=${v}`).join(',')}` : key

const orderProducts: OrderProduct[] = [
  { variantId: 'wax', productId: 'p1', title: 'Ski Wax', variantTitle: null, imageUrl: null, unitPrice: 24.95, unitsInOrder: 0 },
]

function setup(initialOpen = true) {
  const onPick = vi.fn<(p: AddProductPick) => void>()
  const states: boolean[] = []
  function Harness() {
    const [open, setOpen] = useState(initialOpen)
    return (
      <AddProductPopover
        token="tok"
        currency="TND"
        formatMoney={(n) => n.toFixed(3)}
        t={t as never}
        open={open}
        onOpenChange={(o) => {
          states.push(o)
          setOpen(o)
        }}
        orderProducts={orderProducts}
        onPick={onPick}
        trigger={<button type="button">add</button>}
      />
    )
  }
  const host = document.createElement('div')
  document.body.appendChild(host)
  act(() => {
    createRoot(host).render(<Harness />)
  })
  return { onPick, states }
}

const chips = () => [...document.querySelectorAll<HTMLButtonElement>('[data-testid="offer-chip"]')]

describe('AddProductPopover', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    searchVariants.mockReset()
    offersLoading = false
    stockByVariant = {}
    suggestionItems = []
    suggestionsLoading = false
  })

  it('empty search → the order products first, each with all its offers as chips', () => {
    setup()
    expect(document.body.textContent).toContain('confirmationQueue.add.thisProduct')
    expect(document.body.textContent).toContain('Ski Wax')
    expect(chips()).toHaveLength(3)
    // No cross-sell to offer: no « Suggestions » section at all.
    expect(document.body.textContent).not.toContain('confirmationQueue.add.suggestions')
  })

  describe('cross-sell « Suggestions »', () => {
    const grip = { productId: 'p2', variantId: 'grip', title: 'Grip', variantTitle: null, imageUrl: null, sku: null, price: 10 }

    it('empty field → « Ce produit » then « Suggestions », each suggestion with its own offer chips', () => {
      suggestionItems = [grip]
      setup()
      const text = document.body.textContent ?? ''
      expect(text.indexOf('confirmationQueue.add.thisProduct')).toBeGreaterThanOrEqual(0)
      expect(text.indexOf('confirmationQueue.add.suggestions')).toBeGreaterThan(text.indexOf('Ski Wax'))
      expect(text.indexOf('Grip')).toBeGreaterThan(text.indexOf('confirmationQueue.add.suggestions'))
      const rows = [...document.querySelectorAll('[data-testid="add-product-row"]')]
      expect(rows).toHaveLength(2)
      // Grip has no configured offers: ONE « 1 unité » chip at its price.
      const gripChips = [...rows[1]!.querySelectorAll('[data-testid="offer-chip"]')]
      expect(gripChips).toHaveLength(1)
      expect(gripChips[0]!.textContent).toContain('10.000')
    })

    it('a product already in the order is never suggested (it is « Ce produit »)', () => {
      suggestionItems = [{ ...grip, productId: 'p1', variantId: 'wax-2', title: 'Ski Wax 2' }, grip]
      setup()
      const rows = [...document.querySelectorAll('[data-testid="add-product-row"]')]
      expect(rows).toHaveLength(2) // Ski Wax (order) + Grip (suggestion); the other Ski Wax variant is filtered out
      expect(document.body.textContent).not.toContain('Ski Wax 2')
    })

    it('the product name shows once even when its variant repeats it', () => {
      suggestionItems = [{ ...grip, title: 'Selling Plans Ski Wax', variantTitle: 'Selling Plans Ski Wax — Selling Plans Ski Wax' }]
      setup()
      const text = document.body.textContent ?? ''
      expect(text.match(/Selling Plans Ski Wax/g)).toHaveLength(1)
    })

    it('one click on a suggestion chip adds it as a NEW line (cross-sell, not an upsell)', () => {
      suggestionItems = [grip]
      const { onPick, states } = setup()
      act(() => chips().at(-1)!.click())
      expect(onPick).toHaveBeenCalledTimes(1)
      expect(onPick.mock.calls[0]![0]).toMatchObject({ variantId: 'grip', productId: 'p2', units: 1, unitPrice: 10, upsell: false })
      expect(states.at(-1)).toBe(false)
    })

    it('while the suggestions load: a skeleton under the title, the order products keep their chips (no flash)', () => {
      suggestionsLoading = true
      setup()
      expect(document.querySelector('[data-testid="suggestions-skeleton"]')).not.toBeNull()
      expect(document.body.textContent).toContain('confirmationQueue.add.suggestions')
      expect(chips()).toHaveLength(3)
    })

    it('keyboard walks the order products\' chips then the suggestions\'', () => {
      suggestionItems = [grip]
      const { onPick } = setup()
      const input = document.querySelector('input')!
      for (let i = 0; i < 3; i += 1) {
        act(() => {
          input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
        })
      }
      act(() => {
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      })
      // 3 wax chips + 1 grip chip: three ↓ from the first chip lands on the last one.
      expect(onPick.mock.calls[0]![0]).toMatchObject({ variantId: 'grip' })
    })

    it('an out-of-stock suggestion has its chip disabled like any other row', () => {
      suggestionItems = [grip]
      stockByVariant = { grip: { variantId: 'grip', tracked: true, available: 0, readyBags: [] } }
      const { onPick } = setup()
      const last = chips().at(-1)!
      expect(last.disabled).toBe(true)
      act(() => last.click())
      expect(onPick).not.toHaveBeenCalled()
    })

    it('searching replaces both sections by the results (no suggestions while typing)', async () => {
      suggestionItems = [grip]
      vi.useFakeTimers()
      searchVariants.mockResolvedValue([
        { id: 'wax', title: 'Default', sku: 'W', price: 24.95, available: 5, product: { id: 'p1', title: 'Ski Wax', imageUrl: null } },
      ])
      setup()
      const input = document.querySelector('input')!
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!
        setter.call(input, 'wax')
        input.dispatchEvent(new Event('input', { bubbles: true }))
        await vi.advanceTimersByTimeAsync(400)
      })
      expect(document.body.textContent).not.toContain('confirmationQueue.add.suggestions')
      expect(document.body.textContent).not.toContain('confirmationQueue.add.thisProduct')
      expect(document.body.textContent).not.toContain('Grip')
      vi.useRealTimers()
    })
  })

  it('one click on a chip adds the line with that offer and closes the popover', () => {
    const { onPick, states } = setup()
    act(() => chips()[1]!.click())
    expect(onPick).toHaveBeenCalledTimes(1)
    expect(onPick.mock.calls[0]![0]).toMatchObject({ variantId: 'wax', units: 2, discountPct: 20, unitPrice: 24.95, upsell: true })
    expect(states.at(-1)).toBe(false)
  })

  it('keyboard: arrows move between chips, Enter adds the active one', () => {
    const { onPick } = setup()
    const input = document.querySelector('input')!
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(onPick.mock.calls[0]![0]).toMatchObject({ units: 3 })
  })

  it('stays open (no auto close) while idle', async () => {
    vi.useFakeTimers()
    const { states } = setup()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000)
    })
    expect(states).toEqual([])
    expect(document.querySelector('[data-testid="add-product-popover"]')).not.toBeNull()
    vi.useRealTimers()
  })
  it('a product without configured offers shows ONE « 1 unité · price » chip', () => {
    // 'plain' has no offers in the catalog (bundle / legacy pack): never the 1/2/3 defaults.
    orderProducts.push({ variantId: 'plain', productId: 'p9', title: 'Pack cadeau', variantTitle: null, imageUrl: null, unitPrice: 12.5, unitsInOrder: 0 })
    setup()
    const rowChips = chips().filter((c) => c.closest('li')?.textContent?.includes('Pack cadeau'))
    expect(rowChips).toHaveLength(1)
    expect(rowChips[0]!.textContent).toContain('12.500')
    orderProducts.pop()
  })

  it('disables the chips that need more units than the free stock, with « Stock insuffisant · dispo X »', () => {
    stockByVariant = { wax: { variantId: 'wax', tracked: true, available: 2, readyBags: [] } }
    const { onPick } = setup()
    const [one, two, three] = chips()
    expect(one!.disabled).toBe(false)
    expect(two!.disabled).toBe(false)
    expect(three!.disabled).toBe(true)
    expect(three!.parentElement!.title).toBe('confirmationQueue.add.noStock:count=2')
    act(() => three!.click())
    expect(onPick).not.toHaveBeenCalled()
  })

  it('units already in the order count against the free stock', () => {
    stockByVariant = { wax: { variantId: 'wax', tracked: true, available: 3, readyBags: [] } }
    orderProducts[0] = { ...orderProducts[0]!, unitsInOrder: 2 } // 1 left
    setup()
    expect(chips().map((c) => c.disabled)).toEqual([false, true, true])
    expect(chips()[1]!.parentElement!.title).toBe('confirmationQueue.add.noStock:count=1')
    orderProducts[0] = { ...orderProducts[0]!, unitsInOrder: 0 }
  })

  it('never blocks an untracked product (available = null)', () => {
    stockByVariant = { wax: { variantId: 'wax', tracked: false, available: null, readyBags: [] } }
    setup()
    expect(chips().every((c) => !c.disabled)).toBe(true)
  })

  it('green dot on the chip whose Pack ×N is ready (only those), none on disabled chips', () => {
    stockByVariant = { wax: { variantId: 'wax', tracked: true, available: 2, readyBags: [2, 3] } }
    setup()
    const dots = chips().map((c) => Boolean(c.querySelector('[data-testid="offer-chip-bag"]')))
    // ×3 is ready but the stock (2) cannot cover it: disabled wins, no dot.
    expect(dots).toEqual([false, true, false])
    expect(chips()[1]!.parentElement!.title).toBe('confirmationQueue.add.bagReady')
  })

  it('keyboard skips disabled chips', () => {
    stockByVariant = { wax: { variantId: 'wax', tracked: true, available: 2, readyBags: [] } }
    const { onPick } = setup()
    const input = document.querySelector('input')!
    for (let i = 0; i < 3; i += 1) {
      act(() => {
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
      })
    }
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(onPick.mock.calls[0]![0]).toMatchObject({ units: 2 }) // stays on the last ENABLED chip
  })

  it('while offers load there is no chip yet (no « 1 unité » flash before the real offers)', () => {
    offersLoading = true
    setup()
    expect(chips()).toHaveLength(0)
  })
})
