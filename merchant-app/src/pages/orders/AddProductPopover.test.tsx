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
vi.mock('@/lib/use-variant-offers', () => ({
  useVariantOffers: () => ({ offersOf: (id: string | null | undefined) => (id ? (offersByVariant[id] ?? null) : null) }),
}))

const t = (key: string, params?: Record<string, string | number>) =>
  params ? `${key}:${Object.entries(params).map(([k, v]) => `${k}=${v}`).join(',')}` : key

const orderProducts: OrderProduct[] = [
  { variantId: 'wax', productId: 'p1', title: 'Ski Wax', variantTitle: null, imageUrl: null, unitPrice: 24.95 },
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

const chips = () => [...document.querySelectorAll<HTMLElement>('[data-testid="offer-chip"]')]

describe('AddProductPopover', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    searchVariants.mockReset()
  })

  it('empty search → the order products first, each with all its offers as chips', () => {
    setup()
    expect(document.body.textContent).toContain('confirmationQueue.add.upsell')
    expect(document.body.textContent).toContain('Ski Wax')
    expect(chips()).toHaveLength(3)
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
})
