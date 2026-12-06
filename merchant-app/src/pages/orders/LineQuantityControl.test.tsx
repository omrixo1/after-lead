// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'

import type { VariantOffers } from '@/lib/offers-api'

import { LineQuantityControl } from './LineQuantityControl'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let offers: VariantOffers | undefined
vi.mock('@/lib/use-variant-offers', () => ({
  useVariantOffers: () => ({ offersOf: () => offers, isLoading: false }),
}))
vi.mock('@/lib/use-offer-availability', () => ({
  useOfferAvailability: () => ({ availabilityOf: () => undefined, isLoading: false }),
}))

const t = (key: string) => key

function setup(props: { canEditQuantity: boolean; quantity?: number; withHandler?: boolean }) {
  const onChangeQuantity = vi.fn()
  document.body.innerHTML = ''
  const host = document.createElement('div')
  document.body.appendChild(host)
  act(() => {
    createRoot(host).render(
      <LineQuantityControl
        token="tok"
        variantId="wax"
        line={{ quantity: props.quantity ?? 2, unitPrice: 10, discountPct: 20 }}
        unitsInOrder={props.quantity ?? 2}
        currency="TND"
        formatMoney={(n) => n.toFixed(3)}
        t={t as never}
        onPickOffer={vi.fn()}
        onChangeQuantity={props.withHandler === false ? undefined : onChangeQuantity}
        canEditQuantity={props.canEditQuantity}
      />,
    )
  })
  return { host, onChangeQuantity }
}

describe('LineQuantityControl (one quantity control per line)', () => {
  it('a product with quantity offers shows the offer picker only, no stepper', () => {
    offers = {
      variantId: 'wax',
      unitPrice: 10,
      offers: [
        { units: 1, price: null, discountPct: null, source: 'base' },
        { units: 2, price: null, discountPct: 20, source: 'default' },
      ],
    }
    const { host } = setup({ canEditQuantity: true })
    expect(host.querySelector('button[aria-haspopup="menu"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="line-qty-stepper"]')).toBeNull()
  })

  it('a product without quantity offers shows the − n + stepper only', () => {
    offers = { variantId: 'wax', unitPrice: 10, offers: [{ units: 1, price: null, discountPct: null, source: 'base' }] }
    const { host, onChangeQuantity } = setup({ canEditQuantity: true })
    expect(host.querySelector('button[aria-haspopup="menu"]')).toBeNull()
    const more = host.querySelector<HTMLButtonElement>('button[aria-label="confirmationQueue.line.qtyMore"]')!
    const less = host.querySelector<HTMLButtonElement>('button[aria-label="confirmationQueue.line.qtyLess"]')!
    act(() => more.click())
    act(() => less.click())
    expect(onChangeQuantity).toHaveBeenNthCalledWith(1, 3)
    expect(onChangeQuantity).toHaveBeenNthCalledWith(2, 1)
  })

  it('the stepper is read-only without the free-quantity permission and never goes below 1', () => {
    offers = { variantId: 'wax', unitPrice: 10, offers: [{ units: 1, price: null, discountPct: null, source: 'base' }] }
    const locked = setup({ canEditQuantity: false })
    expect(locked.host.querySelectorAll('button[disabled]').length).toBe(2)
    const one = setup({ canEditQuantity: true, quantity: 1 })
    expect(one.host.querySelector<HTMLButtonElement>('button[aria-label="confirmationQueue.line.qtyLess"]')!.disabled).toBe(true)
  })
})
