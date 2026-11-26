// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'

import type { VariantOffers } from '@/lib/offers-api'

import { LineOfferSelector, LineQuantityControls } from './LineOfferControl'

const t = (key: string, params?: Record<string, string | number>) =>
  params ? `${key}:${Object.entries(params).map(([k, v]) => `${k}=${v}`).join(',')}` : key
const fm = (n: number) => `${n.toFixed(3)} TND`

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
  it('shows the current offer and the upsell with the exact delta (2 → 3 units = +12.470)', () => {
    const onSwitch = vi.fn()
    const host = render(
      <LineOfferSelector
        line={{ quantity: 2, unitPrice: 24.95, discountPct: (9.98 / 49.9) * 100 }}
        offers={offers}
        currency="TND"
        t={t as never}
        formatMoney={fm}
        onSwitch={onSwitch}
      />,
    )
    expect(host.querySelector('[data-testid="offer-current"]')!.textContent).toContain('count=2')
    expect(host.querySelector('[data-testid="offer-current"]')!.textContent).toContain('39.920 TND')
    const buttons = [...host.querySelectorAll<HTMLButtonElement>('[data-testid="offer-switch"]')]
    expect(buttons).toHaveLength(2)
    const up = buttons.find((b) => b.textContent!.includes('offers.upsell'))!
    expect(up.textContent).toContain('delta=12.470 TND')
    act(() => up.click())
    expect(onSwitch).toHaveBeenCalledWith(3)
    // 2 → 1 is a downsell.
    expect(buttons.some((b) => b.textContent!.includes('offers.downsell'))).toBe(true)
  })

  it('a shop offer (discount matching no offer) is locked: no switch buttons', () => {
    const host = render(
      <LineOfferSelector
        line={{ quantity: 2, unitPrice: 24.95, discountPct: 15 }}
        offers={offers}
        currency="TND"
        t={t as never}
        formatMoney={fm}
        onSwitch={() => undefined}
      />,
    )
    expect(host.querySelector('[data-testid="offer-current"]')!.textContent).toContain('offers.shop')
    expect(host.querySelectorAll('[data-testid="offer-switch"]')).toHaveLength(0)
  })

  it('the agent has no −/+ (static quantity); with the permission the old −/+ stay', () => {
    const agent = render(
      <LineQuantityControls quantity={2} canEditQuantity={false} t={t as never} onDelta={() => undefined} />,
    )
    expect(agent.querySelectorAll('button')).toHaveLength(0)
    expect(agent.querySelector('[data-testid="qty-static"]')!.textContent).toBe('×2')

    const onDelta = vi.fn()
    const admin = render(<LineQuantityControls quantity={2} canEditQuantity t={t as never} onDelta={onDelta} />)
    const [minus, plus] = admin.querySelectorAll('button')
    act(() => plus!.click())
    act(() => minus!.click())
    expect(onDelta.mock.calls).toEqual([[1], [-1]])
  })
})
