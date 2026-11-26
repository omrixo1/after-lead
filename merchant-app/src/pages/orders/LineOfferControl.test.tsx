// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'

import type { VariantOffers } from '@/lib/offers-api'

import { LineOfferSelector, LineQuantityControls, OfferAddButtons, OfferPickList } from './LineOfferControl'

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
  it('a line shows its offer only (« 2 unités · 39.920 »): no « Passer à » switch buttons', () => {
    const host = render(
      <LineOfferSelector
        line={{ quantity: 2, unitPrice: 24.95, discountPct: (9.98 / 49.9) * 100 }}
        offers={offers}
        currency="TND"
        t={t as never}
        formatMoney={fm}
      />,
    )
    expect(host.querySelector('[data-testid="offer-current"]')!.textContent).toContain('count=2')
    expect(host.querySelector('[data-testid="offer-current"]')!.textContent).toContain('39.920 TND')
    expect(host.querySelectorAll('button')).toHaveLength(0)
  })

  it('lists ALL the product offers as add buttons; each click adds (3 units then 2 units)', () => {
    const onAdd = vi.fn()
    const host = render(
      <OfferAddButtons offers={offers} unitPrice={24.95} currency="TND" t={t as never} formatMoney={fm} onAdd={onAdd} />,
    )
    const buttons = [...host.querySelectorAll<HTMLButtonElement>('[data-testid="offer-add"]')]
    expect(buttons.map((b) => b.textContent)).toEqual([
      'offers.add:units=offers.unit:count=1,price=24.950 TND',
      'offers.add:units=offers.units:count=2,price=39.920 TND' + 'offers.discountBadge:pct=20',
      'offers.add:units=offers.units:count=3,price=52.390 TND' + 'offers.discountBadge:pct=30',
    ])
    act(() => buttons[2]!.click())
    act(() => buttons[1]!.click())
    act(() => buttons[1]!.click())
    expect(onAdd.mock.calls).toEqual([[3], [2], [2]])
  })

  it('« Ajouter un produit » uses the same add buttons; a product without offers adds 1 unit at its price', () => {
    const onPick = vi.fn()
    const host = render(
      <OfferPickList offers={null} loading={false} unitPrice={10} currency="TND" t={t as never} formatMoney={fm} onPick={onPick} />,
    )
    const buttons = [...host.querySelectorAll<HTMLButtonElement>('[data-testid="offer-add"]')]
    expect(buttons).toHaveLength(1)
    expect(buttons[0]!.textContent).toContain('price=10.000 TND')
    act(() => buttons[0]!.click())
    expect(onPick).toHaveBeenCalledWith(1)
  })

  it('a shop offer (discount matching no offer) is labelled and locked', () => {
    const host = render(
      <LineOfferSelector
        line={{ quantity: 2, unitPrice: 24.95, discountPct: 15 }}
        offers={offers}
        currency="TND"
        t={t as never}
        formatMoney={fm}
      />,
    )
    expect(host.querySelector('[data-testid="offer-current"]')!.textContent).toContain('offers.shop')
  })

  it('an agent without the permission has no −/+ on any line', () => {
    for (const offerLine of [true, false]) {
      const agent = render(
        <LineQuantityControls quantity={2} canEditQuantity={false} offerLine={offerLine} t={t as never} onDelta={() => undefined} />,
      )
      expect(agent.querySelectorAll('button')).toHaveLength(0)
      expect(agent.querySelector('[data-testid="qty-static"]')!.textContent).toBe('×2')
    }
  })

  it('with the permission, an offer line hides −/+ behind « Modifier la quantité »; other lines keep them', () => {
    const onUnlock = vi.fn()
    const locked = render(
      <LineQuantityControls quantity={2} canEditQuantity offerLine onUnlock={onUnlock} t={t as never} onDelta={() => undefined} />,
    )
    expect(locked.querySelector('[data-testid="qty-static"]')!.textContent).toBe('×2')
    const unlock = locked.querySelector<HTMLButtonElement>('[data-testid="qty-unlock"]')!
    expect(unlock.getAttribute('aria-label')).toBe('offers.editQty')
    expect(locked.querySelectorAll('button')).toHaveLength(1)
    act(() => unlock.click())
    expect(onUnlock).toHaveBeenCalled()

    const onDelta = vi.fn()
    const unlocked = render(
      <LineQuantityControls quantity={2} canEditQuantity offerLine unlocked t={t as never} onDelta={onDelta} />,
    )
    const [minus, plus] = unlocked.querySelectorAll('button')
    act(() => plus!.click())
    act(() => minus!.click())
    expect(onDelta.mock.calls).toEqual([[1], [-1]])

    const plain = render(<LineQuantityControls quantity={2} canEditQuantity t={t as never} onDelta={() => undefined} />)
    expect(plain.querySelectorAll('button')).toHaveLength(2)
  })
})
