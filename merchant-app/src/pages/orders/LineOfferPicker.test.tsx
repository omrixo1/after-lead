// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'

import type { VariantOffers } from '@/lib/offers-api'

import { LineOfferPicker } from './LineOfferPicker'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const offers: VariantOffers = {
  variantId: 'wax',
  unitPrice: 24.95,
  offers: [
    { units: 1, price: null, discountPct: null, source: 'base' },
    { units: 2, price: null, discountPct: 20, source: 'default' },
    { units: 3, price: null, discountPct: 30, source: 'default' },
  ],
}
vi.mock('@/lib/use-variant-offers', () => ({
  useVariantOffers: () => ({ offersOf: () => offers, isLoading: false }),
}))
let stock = { variantId: 'wax', tracked: true, available: 2 as number | null, readyBags: [] as number[] }
vi.mock('@/lib/use-offer-availability', () => ({
  useOfferAvailability: () => ({ availabilityOf: () => stock, isLoading: false }),
}))

const t = (key: string, params?: Record<string, string | number>) =>
  params ? `${key}:${Object.entries(params).map(([k, v]) => `${k}=${v}`).join(',')}` : key

function setup(line: { quantity: number; unitPrice: number; discountPct?: number }) {
  const onPick = vi.fn()
  const host = document.createElement('div')
  document.body.appendChild(host)
  act(() => {
    createRoot(host).render(
      <LineOfferPicker
        token="tok"
        variantId="wax"
        line={line}
        unitsInOrder={line.quantity}
        currency="TND"
        formatMoney={(n) => n.toFixed(3)}
        t={t as never}
        onPick={onPick}
      />,
    )
  })
  return { onPick, host }
}

describe('LineOfferPicker (offer chip of a line)', () => {
  it('the chip is a button; it opens the product offers with the current one checked; picking another replaces it', async () => {
    document.body.innerHTML = ''
    stock = { ...stock, available: 10 }
    const { onPick, host } = setup({ quantity: 2, unitPrice: 24.95, discountPct: 20 })
    const trigger = host.querySelector<HTMLButtonElement>('button[data-testid="offer-current"]')!
    expect(trigger.className).toContain('bg-neutral-100')
    await act(async () => {
      trigger.click()
    })
    const options = [...document.querySelectorAll<HTMLButtonElement>('[data-testid="line-offer-option"]')]
    expect(options).toHaveLength(3)
    expect(options.map((o) => o.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false'])
    // Only the current offer carries a check mark (never drawn, then hidden, on the others).
    expect(options.map((o) => Boolean(o.querySelector('[data-testid="line-offer-check"]')))).toEqual([false, true, false])
    await act(async () => {
      options[2]!.click()
    })
    expect(onPick).toHaveBeenCalledTimes(1)
    expect(onPick.mock.calls[0]![0].units).toBe(3)
    expect(onPick.mock.calls[0]![0].discountPct).toBeCloseTo(30, 1)
  })

  it('an offer without enough free stock is disabled; the current one is never re-sent', async () => {
    document.body.innerHTML = ''
    stock = { ...stock, available: 2 }
    const { onPick, host } = setup({ quantity: 1, unitPrice: 24.95 })
    await act(async () => {
      host.querySelector<HTMLButtonElement>('button[data-testid="offer-current"]')!.click()
    })
    const options = [...document.querySelectorAll<HTMLButtonElement>('[data-testid="line-offer-option"]')]
    // 1 unit in the order, 2 free in total: the 3-unit offer needs 2 more than the line has.
    expect(options.map((o) => o.disabled)).toEqual([false, false, true])
    await act(async () => {
      options[0]!.click() // current offer
    })
    expect(onPick).not.toHaveBeenCalled()
  })
})
