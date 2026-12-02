// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { QuantityOffersOverview } from '@/lib/inventory-api'
import { QuantityOffersDialog } from '@/pages/products/QuantityOffersDialog'

const api = vi.hoisted(() => ({
  fetchQuantityOffers: vi.fn(),
  applyQuantityOffers: vi.fn(),
  removeQuantityOffer: vi.fn(),
}))

vi.mock('@/lib/inventory-api', () => api)
vi.mock('@afterlead/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@afterlead/ui')>()),
  toast: { success: vi.fn(), error: vi.fn() },
}))

const variant = (over: Partial<QuantityOffersOverview['variants'][number]>) => ({
  id: 'v',
  title: 'v',
  sku: null,
  isPack: false,
  isQuantityOffer: false,
  baseVariantId: null,
  qty: null,
  sellable: 0,
  warehouses: [],
  ...over,
})

function overview(variants: QuantityOffersOverview['variants'], proposal: QuantityOffersOverview['proposal']) {
  return {
    productId: 'p1',
    productTitle: 'Ski Wax',
    parcelOnly: false,
    maxQuantity: 50,
    variants,
    proposal,
    openOrders: [],
  } as QuantityOffersOverview
}

/** Base "1 pièce" + "2 pièces" holding 10 units, proposed as an offer of the base. */
const withStock = () =>
  overview(
    [variant({ id: 'base', title: '1 pièce', sellable: 50 }), variant({ id: 'two', title: '2 pièces', sellable: 10 })],
    {
      detected: true,
      items: [
        { variantId: 'base', qty: 1, baseVariantId: null, role: 'base' },
        { variantId: 'two', qty: 2, baseVariantId: 'base', role: 'offer' },
      ],
    },
  )

/** "2 pièces" already saved as an offer — saved earlier WITHOUT merge, so it still holds 10 units. */
const savedWithOrphan = () =>
  overview(
    [
      variant({ id: 'base', title: '1 pièce', sellable: 50 }),
      variant({ id: 'two', title: '2 pièces', isQuantityOffer: true, baseVariantId: 'base', qty: 2, sellable: 10 }),
    ],
    { detected: true, items: [] },
  )

let host: HTMLDivElement
let root: Root
const onClose = vi.fn()
const onApplied = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  api.applyQuantityOffers.mockResolvedValue({ applied: [], merged: [] })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  document.body.innerHTML = ''
})

async function open(data: QuantityOffersOverview) {
  api.fetchQuantityOffers.mockResolvedValue(data)
  await act(async () => {
    root.render(
      <QuantityOffersDialog open onClose={onClose} token="t" productId="p1" onApplied={onApplied} />,
    )
  })
  await act(async () => {
    await Promise.resolve()
  })
}

const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === label) as HTMLButtonElement | undefined
const click = (el: Element | undefined) => {
  expect(el, 'element to click').toBeTruthy()
  return act(async () => {
    ;(el as HTMLElement).click()
  })
}
const switches = () => [...document.querySelectorAll('button[role="switch"]')] as HTMLButtonElement[]
const dialogText = () => document.body.textContent ?? ''

describe('QuantityOffersDialog — unsaved changes', () => {
  it('no edit: Cancel closes straight away', async () => {
    await open(withStock())
    await click(button('Annuler'))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(dialogText()).not.toContain('Enregistrer les modifications ?')
  })

  it('after an edit, Cancel asks « Enregistrer les modifications ? » instead of discarding silently', async () => {
    await open(withStock())
    await click(switches()[0]) // turn "1 pièce" into an offer: an edit
    await click(button('Annuler'))
    expect(onClose).not.toHaveBeenCalled()
    expect(dialogText()).toContain('Enregistrer les modifications ?')
  })

  it('Escape (and so ✕ / outside click, same handler) asks too once edited', async () => {
    await open(withStock())
    await click(switches()[0])
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(onClose).not.toHaveBeenCalled()
    expect(dialogText()).toContain('Enregistrer les modifications ?')
  })

  it('Discard closes without saving; Keep editing stays; Save applies then closes', async () => {
    await open(withStock())
    await click(switches()[0])
    await click(button('Annuler'))

    await click(button('Continuer la modification'))
    expect(dialogText()).not.toContain('Enregistrer les modifications ?')
    expect(onClose).not.toHaveBeenCalled()

    await click(button('Annuler'))
    await click(button('Abandonner'))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(api.applyQuantityOffers).not.toHaveBeenCalled()
    // The prompt must not outlive the discard (it is its own dialog, stuck on screen otherwise).
    expect(dialogText()).not.toContain('Enregistrer les modifications ?')
  })

  it('Save from the prompt applies the changes and closes', async () => {
    await open(withStock())
    // Edit the proposed quantity (2 → 3): a real change the user has not saved yet.
    const qty = document.querySelector('input[type="number"]') as HTMLInputElement
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(qty, '3')
      qty.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click(button('Annuler'))
    // The prompt is a second dialog stacked over the first: its Save is the last one in the DOM.
    const saves = [...document.querySelectorAll('button')].filter((b) => b.textContent?.trim() === 'Enregistrer les offres')
    expect(saves.length).toBe(2)
    await click(saves[saves.length - 1])
    expect(api.applyQuantityOffers).toHaveBeenCalledTimes(1)
    expect(api.applyQuantityOffers.mock.calls[0]![2]).toMatchObject({
      offers: [{ variantId: 'two', baseVariantId: 'base', qty: 3 }],
    })
    expect(onClose).toHaveBeenCalled()
  })
})

describe('QuantityOffersDialog — stock merge', () => {
  it('merging is the default when the converted variant holds stock', async () => {
    await open(withStock())
    expect(dialogText()).toContain('Fusionner le stock des offres dans le produit de base')
    await click(button('Enregistrer les offres'))
    expect(api.applyQuantityOffers.mock.calls[0]![2]).toMatchObject({ mergeStock: true, multiplyByQuantity: true })
  })

  it('turning the merge off warns that the units become unsellable', async () => {
    await open(withStock())
    expect(dialogText()).not.toContain('non vendables')
    const mergeSwitch = switches().find((s) => s.getAttribute('aria-checked') === 'true' && !s.getAttribute('aria-label'))
    await click(mergeSwitch)
    expect(dialogText()).toContain('non vendables')
    await click(button('Enregistrer les offres'))
    expect(api.applyQuantityOffers.mock.calls[0]![2]).toMatchObject({ mergeStock: false })
  })

  it('an offer saved earlier without merge shows its leftover units and still offers the merge', async () => {
    await open(savedWithOrphan())
    expect(dialogText()).toContain('10 unité(s) à fusionner')
    expect(dialogText()).toContain('Fusionner le stock des offres dans le produit de base')
    // Nothing edited: closing is immediate, the merge only happens when the user saves.
    await click(button('Annuler'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
