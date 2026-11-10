import { mapShopifyOrder } from '../providers/shopify/shopify-mapper'
import {
  isGiftCardProduct,
  mapShopifyProductWebhook,
} from '../providers/shopify/shopify-products-fetch'
import { cleanShippingCity } from './normalized-order'
import { StockService } from '../../inventory/stock.service'

describe('Ville « - » (Ariana · -)', () => {
  it('nettoie les tirets seuls, garde les vraies villes', () => {
    expect(cleanShippingCity('-')).toBe('')
    expect(cleanShippingCity(' — ')).toBe('')
    expect(cleanShippingCity('–')).toBe('')
    expect(cleanShippingCity(' Tunis ')).toBe('Tunis')
    expect(cleanShippingCity(null)).toBe('')
  })

  it('le mapper Shopify ne stocke pas de ville tiret', () => {
    const order = mapShopifyOrder({
      id: 1,
      name: '#1',
      shipping_address: { city: '-', province: 'Ariana', first_name: 'Ali' },
      line_items: [],
    })
    expect(order.shipping.city).toBe('')
    expect(order.shipping.governorate).toBe('Ariana')
  })
})

describe('Produits non physiques (carte cadeau)', () => {
  it('le mapper Shopify signale gift_card / requires_shipping=false', () => {
    const order = mapShopifyOrder({
      id: 2,
      name: '#2',
      shipping_address: { city: 'Tunis' },
      line_items: [
        { title: 'Gift Card', quantity: 1, price: '50', gift_card: true, requires_shipping: false },
        { title: 'T-shirt', quantity: 1, price: '30', requires_shipping: true },
        { title: 'E-book', quantity: 1, price: '10', requires_shipping: false },
      ],
    })
    expect(order.lines[0]!.requiresShipping).toBe(false)
    expect(order.lines[1]!.requiresShipping).toBe(true)
    expect(order.lines[2]!.requiresShipping).toBe(false)
  })

  it('détection carte cadeau par le titre (product_type souvent vide)', () => {
    expect(isGiftCardProduct('', 'Gift Card')).toBe(true)
    expect(isGiftCardProduct('', 'Carte cadeau 50 TND')).toBe(true)
    expect(isGiftCardProduct('', 'Snowboard')).toBe(false)
    const variants = mapShopifyProductWebhook({
      id: 7,
      title: 'Gift Card',
      product_type: '',
      variants: [{ id: 8, title: '$10', price: '10', requires_shipping: true }],
    })
    expect(variants[0]!.requiresShipping).toBe(false)
  })

  it('expandDemand exclut les lignes non physiques du stock', async () => {
    const phys = {
      id: 'v-phys',
      requiresShipping: true,
      isBundle: false,
      bundleComponents: [],
      product: { sellWithoutStock: false },
    }
    const variantFindMany = jest.fn(async ({ where }: { where: { id: { in: string[] } } }) =>
      where.id.in.includes('v-phys') ? [phys] : [],
    )
    const stock = new StockService(
      { variant: { findMany: variantFindMany } } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    )
    const demand = await stock.expandDemand(
      't1',
      [
        { title: 'Gift Card', quantity: 2, unitPrice: 50, variantId: 'v-gift', mappingStatus: 'MAPPED', requiresShipping: false },
        { title: 'T-shirt', quantity: 1, unitPrice: 30, variantId: 'v-phys', mappingStatus: 'MAPPED', requiresShipping: true },
      ],
      { variant: { findMany: variantFindMany } } as never,
    )
    expect([...demand.keys()]).toEqual(['v-phys'])
    expect(demand.get('v-phys')?.qty).toBe(1)
  })

  it('expandDemand ignore une carte cadeau importée avec requiresShipping=true (ancien import)', async () => {
    const variants = [
      {
        id: 'v-gift',
        title: '$10',
        requiresShipping: true,
        isBundle: false,
        bundleComponents: [],
        product: { sellWithoutStock: false, title: 'Gift Card' },
      },
      {
        id: 'v-phys',
        title: 'M',
        requiresShipping: true,
        isBundle: false,
        bundleComponents: [],
        product: { sellWithoutStock: false, title: 'T-shirt' },
      },
    ]
    const variantFindMany = jest.fn(async ({ where }: { where: { id: { in: string[] } } }) =>
      variants.filter((v) => where.id.in.includes(v.id)),
    )
    const db = { variant: { findMany: variantFindMany } }
    const stock = new StockService(db as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never)
    const demand = await stock.expandDemand(
      't1',
      [
        { title: '$10', quantity: 1, unitPrice: 10, variantId: 'v-gift', mappingStatus: 'MAPPED', requiresShipping: true },
        { title: 'Carte cadeau', quantity: 1, unitPrice: 50, variantId: 'v-phys', mappingStatus: 'MAPPED' },
        { title: 'T-shirt', quantity: 2, unitPrice: 30, variantId: 'v-phys', mappingStatus: 'MAPPED' },
      ],
      db as never,
    )
    expect([...demand.keys()]).toEqual(['v-phys'])
    expect(demand.get('v-phys')?.qty).toBe(2)
  })
})
