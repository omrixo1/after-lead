// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  ChannelCandidateItem,
  ChannelCandidateRow,
  ChannelCandidates,
  OfferCandidateItem,
  OfferCandidateRow,
  OfferCandidates,
} from '@/lib/inventory-api'
import { TooltipProvider } from '@/components/ui/tooltip'
import { QuantityOffersReviewPage } from '@/pages/products/QuantityOffersReviewPage'

const api = vi.hoisted(() => ({
  fetchOfferCandidates: vi.fn(),
  confirmOfferCandidates: vi.fn(),
  confirmChannelUnits: vi.fn(),
  ignoreChannelUnits: vi.fn(),
  ignoreOfferCandidates: vi.fn(),
  resetIgnoredOfferCandidates: vi.fn(),
}))

vi.mock('@/lib/inventory-api', () => api)
vi.mock('@afterlead/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@afterlead/ui')>()),
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}))

const item = (over: Partial<OfferCandidateItem>): OfferCandidateItem => ({
  variantId: 'v2',
  variantTitle: '2 pièces',
  sku: 'CRM-x2',
  price: 55,
  baseVariantId: 'v1',
  baseTitle: '1 pièce',
  baseSku: 'CRM',
  baseProductId: 'p1',
  baseProductTitle: 'Crème',
  n: 2,
  source: 'sku-suffix',
  status: 'ready',
  reason: null,
  ratio: 1.9,
  offerUnits: 4,
  blocked: false,
  ...over,
})

const row = (
  productId: string,
  title: string,
  items: OfferCandidateItem[],
  baseOptions: OfferCandidateRow['baseOptions'] = [
    { id: 'v1', title: '1 pièce', sku: 'CRM' },
    { id: 'v9', title: 'Autre', sku: 'AUT' },
  ],
): OfferCandidateRow => ({
  productId,
  productTitle: title,
  imageUrl: null,
  status: items.some((i) => i.status === 'review') ? 'review' : 'ready',
  items,
  baseOptions,
})

const noChannel: ChannelCandidates = { rows: [], ready: 0, review: 0, ignored: 0, awaitingSync: 0 }

const channelItem = (over: Partial<ChannelCandidateItem>): ChannelCandidateItem => ({
  mappingId: 'm2',
  connectionName: 'Boutique Shopify',
  channelTitle: '2 pièces',
  channelPrice: 55,
  baseMappingId: 'm1',
  baseTitle: '1 pièce',
  basePrice: 29,
  n: 2,
  source: 'sku-name',
  status: 'ready',
  reason: null,
  ratio: 1.897,
  blocked: false,
  ...over,
})

const channelRow = (items: ChannelCandidateItem[]): ChannelCandidateRow => ({
  variantId: 'e1',
  productId: 'p7',
  productTitle: 'Miel',
  variantTitle: 'Pot',
  sku: 'MIEL',
  imageUrl: null,
  status: items.some((i) => i.status === 'review') ? 'review' : 'ready',
  items,
})

const withChannel = (rows: ChannelCandidateRow[], over: Partial<OfferCandidates> = {}): OfferCandidates => ({
  ready: rows.length,
  review: 0,
  ignored: 0,
  items: [],
  channel: { rows, ready: rows.length, review: 0, ignored: 0, awaitingSync: 0 },
  ...over,
})

const sample = (): OfferCandidates => ({
  ready: 1,
  review: 2,
  ignored: 2,
  channel: noChannel,
  items: [
    row('p1', 'Crème visage', [item({})]),
    row('p2', 'Thé vert', [
      item({ variantId: 't2', variantTitle: 'Sachet offre', sku: 'the', baseVariantId: 't1', baseTitle: 'Sachet', baseSku: 'THE', baseProductId: 'p2', baseProductTitle: 'Thé vert', source: 'sku-price', status: 'review', reason: 'price-off', ratio: 2.15, offerUnits: 0 }),
    ]),
    row('p3', 'Savon pack', [
      item({ variantId: 's3', variantTitle: 'Pack', sku: 'SAV-X3', baseVariantId: 's1', baseTitle: 'Défaut', baseSku: 'SAV', baseProductId: 'p9', baseProductTitle: 'Savon', n: 3, blocked: true, offerUnits: 2 }),
    ], [{ id: 's1', title: 'Défaut · Savon', sku: 'SAV' }]),
  ],
})

let host: HTMLDivElement
let root: Root
const onChanged = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  api.fetchOfferCandidates.mockResolvedValue(sample())
  api.confirmOfferCandidates.mockResolvedValue({ converted: [{ productId: 'p1', offers: 1, mergedUnits: 8 }], failed: [], mergeSkipped: false })
  api.ignoreOfferCandidates.mockResolvedValue({ ignored: 1 })
  api.resetIgnoredOfferCandidates.mockResolvedValue({ restored: 2 })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  document.body.innerHTML = ''
})

const flush = () =>
  act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })

async function renderPage(canManage = true) {
  await act(async () => {
    root.render(
      <TooltipProvider>
        <MemoryRouter>
          <QuantityOffersReviewPage token="t" canManage={canManage} onChanged={onChanged} />
        </MemoryRouter>
      </TooltipProvider>,
    )
  })
  await flush()
}
const button = (label: string | RegExp) =>
  [...document.querySelectorAll('button')].find((b) =>
    typeof label === 'string' ? b.textContent?.trim() === label : label.test(b.textContent?.trim() ?? ''),
  ) as HTMLButtonElement | undefined
const click = async (el: Element | undefined) => {
  expect(el, 'element to click').toBeTruthy()
  await act(async () => {
    ;(el as HTMLElement).click()
  })
  await flush()
}
const text = () => document.body.textContent ?? ''
const checkboxes = () => [...document.querySelectorAll('button[role="checkbox"]')] as HTMLButtonElement[]

describe('QuantityOffersReviewPage', () => {
  it('lists candidates with source, base, N and the stock that will be merged', async () => {
    await renderPage()
    expect(text()).toContain('Crème visage')
    expect(text()).toContain('CRM-x2')
    expect(text()).toContain('SKU') // source badge
    expect(text()).toContain('Prix') // price source
    expect(text()).toContain('Savon · SAV') // base living in another product
    expect(text()).toContain('+8') // 4 units × 2
    expect(text()).toContain('Prix ×2.15 : hors de 0,6N–1,05N')
    expect(text()).toContain('À vérifier')
    expect(text()).toContain('3 variante(s) candidate(s) · 1 à vérifier')
  })

  it('ready rows are pre-selected; "à vérifier" and blocked rows are not', async () => {
    await renderPage()
    // [select all, p1 (ready), p2 (review), p3 (blocked)]
    const boxes = checkboxes()
    expect(boxes.map((b) => b.getAttribute('data-state'))).toEqual(['unchecked', 'checked', 'unchecked', 'unchecked'])
    expect(boxes[3]!.disabled).toBe(true)
    expect(text()).toContain('Commandes ouvertes')
    expect(button(/Confirmer la sélection \(1\)/)).toBeTruthy()
    expect(button(/Tout confirmer \(1\)/)).toBeTruthy()
  })

  it('"Tout confirmer" asks first, then converts only the ready rows', async () => {
    await renderPage()
    await click(button(/Tout confirmer/))
    expect(api.confirmOfferCandidates).not.toHaveBeenCalled()
    expect(text()).toContain('Confirmer 1 offre(s) de quantité ?')
    expect(text()).toContain('8 unité(s) de stock seront fusionnées')
    await click(button('Confirmer les offres'))
    expect(api.confirmOfferCandidates).toHaveBeenCalledWith('t', [
      { productId: 'p1', offers: [{ variantId: 'v2', baseVariantId: 'v1', n: 2 }] },
    ])
    expect(onChanged).toHaveBeenCalled()
  })

  it('an "à vérifier" row can be ticked and its N edited before confirming', async () => {
    await renderPage()
    await click(checkboxes()[2])
    const nInputs = [...document.querySelectorAll('input[type="number"]')] as HTMLInputElement[]
    expect(nInputs).toHaveLength(3)
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(nInputs[1], '3')
      nInputs[1]!.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click(button(/Confirmer la sélection \(2\)/))
    await click(button('Confirmer les offres'))
    expect(api.confirmOfferCandidates).toHaveBeenCalledWith('t', [
      { productId: 'p1', offers: [{ variantId: 'v2', baseVariantId: 'v1', n: 2 }] },
      { productId: 'p2', offers: [{ variantId: 't2', baseVariantId: 't1', n: 3 }] },
    ])
  })

  it('a row refused by the server stays listed with its reason', async () => {
    api.confirmOfferCandidates.mockResolvedValue({
      converted: [],
      failed: [{ productId: 'p1', productTitle: 'Crème visage', reason: 'Commandes ouvertes', reasonCode: 'inventory.offerOpenOrders', reasonParams: { count: 2, numbers: '#1, #2' } }],
      mergeSkipped: false,
    })
    await renderPage()
    await click(button(/Confirmer la sélection/))
    await click(button('Confirmer les offres'))
    expect(text()).toContain('Non converti :')
  })

  it('"Ignorer" is one click and is sent per variant', async () => {
    await renderPage()
    await click(button('Ignorer'))
    expect(api.ignoreOfferCandidates).toHaveBeenCalledWith('t', ['v2'])
    expect(api.fetchOfferCandidates).toHaveBeenCalledTimes(2) // reloaded
  })

  it('ignored variants can be shown again', async () => {
    await renderPage()
    await click(button('Réafficher les 2 ignorés'))
    expect(api.resetIgnoredOfferCandidates).toHaveBeenCalledWith('t')
  })

  it('read-only users see the table without any action', async () => {
    await renderPage(false)
    expect(text()).toContain('Crème visage')
    expect(checkboxes()).toHaveLength(0)
    expect(button('Ignorer')).toBeUndefined()
    expect(button(/Tout confirmer/)).toBeUndefined()
  })

  it('has the help (ⓘ) with the SKU tip, shown in full when there is nothing to review', async () => {
    await renderPage()
    expect(document.querySelector('button[aria-label="Aide"]')).toBeTruthy()
    api.fetchOfferCandidates.mockResolvedValue({ items: [], channel: noChannel, ready: 0, review: 0, ignored: 0 })
    await act(async () => {
      root.render(
        <TooltipProvider>
          <MemoryRouter key="empty">
            <QuantityOffersReviewPage token="t2" canManage onChanged={onChanged} />
          </MemoryRouter>
        </TooltipProvider>,
      )
    })
    await flush()
    expect(text()).toContain('Aucune offre de quantité à vérifier')
    expect(text()).toContain('Astuce : donnez le même SKU aux variantes d’un même article, ou ajoutez -x2/-x3.')
  })

  describe('shop variants that collapsed into one ERP item (units per item)', () => {
    it('lists the shop variant with its price, the base shop variant, N and the source — no merged stock column', async () => {
      api.fetchOfferCandidates.mockResolvedValue(withChannel([channelRow([channelItem({})])]))
      await renderPage()
      expect(text()).toContain('Variantes de la boutique (même article)')
      expect(text()).toContain('Miel')
      expect(text()).toContain('Boutique Shopify · MIEL')
      expect(text()).toContain('2 pièces')
      expect(text()).toContain('1 pièce')
      expect(text()).toContain('Nom') // source badge
      expect(text()).toContain('Prêt')
      expect(text()).not.toContain('Stock fusionné') // nothing is merged: no variant is converted
      expect(text()).toContain('1 variante(s) candidate(s) · 0 à vérifier')
    })

    it('"Tout confirmer" sends the multiplier per shop variant (no product grouping, no ERP call)', async () => {
      api.fetchOfferCandidates.mockResolvedValue(withChannel([channelRow([channelItem({}), channelItem({ mappingId: 'm3', channelTitle: '3 pièces', n: 3 })])]))
      api.confirmChannelUnits.mockResolvedValue({
        converted: [
          { mappingId: 'm2', n: 2, ordersRewritten: 1 },
          { mappingId: 'm3', n: 3, ordersRewritten: 0 },
        ],
        failed: [],
      })
      await renderPage()
      await click(button(/Tout confirmer \(2\)/))
      expect(api.confirmChannelUnits).not.toHaveBeenCalled()
      expect(text()).toContain('Confirmer 2 offre(s) de quantité ?')
      expect(text()).toContain('aucune variante n’est modifiée')
      await click(button('Confirmer les offres'))
      expect(api.confirmChannelUnits).toHaveBeenCalledWith('t', [
        { mappingId: 'm2', n: 2 },
        { mappingId: 'm3', n: 3 },
      ])
      expect(api.confirmOfferCandidates).not.toHaveBeenCalled()
      expect(onChanged).toHaveBeenCalled()
    })

    it('an "à vérifier" shop row is unticked, can be ticked and its N edited before confirming', async () => {
      api.fetchOfferCandidates.mockResolvedValue(
        withChannel([channelRow([channelItem({ status: 'review', reason: 'price-off', source: 'sku-price', ratio: 2.15, channelPrice: 62 })])]),
      )
      await renderPage()
      expect(text()).toContain('Prix ×2.15 : hors de 0,6N–1,05N')
      const [, row] = checkboxes()
      expect(row!.getAttribute('data-state')).toBe('unchecked')
      await click(row)
      const nInput = document.querySelector('input[type="number"]') as HTMLInputElement
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
        setter.call(nInput, '3')
        nInput.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await click(button(/Confirmer la sélection \(1\)/))
      await click(button('Confirmer les offres'))
      expect(api.confirmChannelUnits).toHaveBeenCalledWith('t', [{ mappingId: 'm2', n: 3 }])
    })

    it('a multiplier of 1 is refused client-side (not confirmable)', async () => {
      api.fetchOfferCandidates.mockResolvedValue(withChannel([channelRow([channelItem({ n: 1 })])]))
      await renderPage()
      expect(button(/Tout confirmer \(0\)/)?.disabled).toBe(true)
    })

    it('open orders block the row; a refused row stays listed with its reason', async () => {
      api.fetchOfferCandidates.mockResolvedValue(withChannel([channelRow([channelItem({ blocked: true })])]))
      await renderPage()
      expect(text()).toContain('Commandes en cours : à traiter d’abord')
      expect(checkboxes()[1]!.disabled).toBe(true)

      api.fetchOfferCandidates.mockResolvedValue(withChannel([channelRow([channelItem({})])]))
      api.confirmChannelUnits.mockResolvedValue({
        converted: [],
        failed: [{ mappingId: 'm2', title: '2 pièces', reason: 'x', reasonCode: 'inventory.unitsOpenOrders', reasonParams: { count: 1, numbers: '#1' } }],
      })
      await act(async () => {
        root.render(
          <TooltipProvider>
            <MemoryRouter key="again">
              <QuantityOffersReviewPage token="t3" canManage onChanged={onChanged} />
            </MemoryRouter>
          </TooltipProvider>,
        )
      })
      await flush()
      await click(button(/Confirmer la sélection/))
      await click(button('Confirmer les offres'))
      expect(text()).toContain('Non confirmé :')
    })

    it('"Ignorer" on a shop variant is sent per mapping', async () => {
      api.fetchOfferCandidates.mockResolvedValue(withChannel([channelRow([channelItem({})])]))
      api.ignoreChannelUnits.mockResolvedValue({ ignored: 1 })
      await renderPage()
      await click(button('Ignorer'))
      expect(api.ignoreChannelUnits).toHaveBeenCalledWith('t', ['m2'])
      expect(api.ignoreOfferCandidates).not.toHaveBeenCalled()
    })

    it('shows ERP offers and shop variants together, and a note when shop variants await the next sync', async () => {
      const both = sample()
      both.channel = { rows: [channelRow([channelItem({})])], ready: 1, review: 0, ignored: 0, awaitingSync: 3 }
      api.fetchOfferCandidates.mockResolvedValue(both)
      await renderPage()
      expect(text()).toContain('Crème visage')
      expect(text()).toContain('Variantes de la boutique (même article)')
      expect(text()).toContain('4 variante(s) candidate(s) · 1 à vérifier')
      expect(text()).toContain('3 variante(s) de la boutique seront analysées après la prochaine synchronisation du catalogue.')
      await click(button(/Tout confirmer \(2\)/)) // 1 ERP ready + 1 shop ready
      await click(button('Confirmer les offres'))
      expect(api.confirmOfferCandidates).toHaveBeenCalledTimes(1)
      expect(api.confirmChannelUnits).toHaveBeenCalledTimes(1)
    })

    it('read-only users see shop variants without actions', async () => {
      api.fetchOfferCandidates.mockResolvedValue(withChannel([channelRow([channelItem({})])]))
      await renderPage(false)
      expect(text()).toContain('2 pièces')
      expect(checkboxes()).toHaveLength(0)
      expect(button('Ignorer')).toBeUndefined()
    })
  })
})
