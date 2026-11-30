import { planShipperItems, variantLabel, type ShipperVariantInfo } from './shipper-items'

function variant(over: Partial<ShipperVariantInfo> & { id: string }): ShipperVariantInfo {
  return {
    sku: over.id.toUpperCase(),
    title: 'Std',
    productTitle: 'Ski Wax',
    price: 24.95,
    requiresShipping: true,
    isBundle: false,
    components: [],
    ...over,
  }
}

const std = variant({ id: 'std', sku: 'WAX-STD', title: 'Standard' })
const special = variant({ id: 'special', sku: 'WAX-SPECIAL', title: 'Special', price: 30 })
const sample = variant({ id: 'sample', sku: null, title: 'Sample', price: 5 })
const variants = new Map([std, special, sample].map((v) => [v.id, v]))
const links = new Map([
  ['std', 'ship-std'],
  ['special', 'ship-special'],
])

describe('planShipperItems', () => {
  it('quantity offer: 2 units with −20 % → one line, quantity 2, total after discount', () => {
    const offer = variant({
      id: 'offer2',
      title: '2 pièces',
      isBundle: true,
      components: [{ variantId: 'std', qty: 2 }],
    })
    const plan = planShipperItems({
      lines: [{ variantId: 'offer2', quantity: 1, unitPrice: 49.9 }],
      variants: new Map([...variants, ['offer2', offer]]),
      links,
      total: 39.92,
    })
    expect(plan.problems).toEqual([])
    expect(plan.items).toEqual([{ id: 'ship-std', quantity: 2, total_price: 39.92 }])
  })

  it('same item sold as a line of quantity 2: one line, quantity 2, discounted total (3 decimals)', () => {
    const plan = planShipperItems({
      lines: [{ variantId: 'std', quantity: 2, unitPrice: 24.95 }],
      variants,
      links,
      total: 39.92,
    })
    expect(plan.items).toEqual([{ id: 'ship-std', quantity: 2, total_price: 39.92 }])
  })

  it('spreads the order discount over the lines and adds up exactly (remainder on the biggest line)', () => {
    const plan = planShipperItems({
      lines: [
        { variantId: 'std', quantity: 1, unitPrice: 24.95 },
        { variantId: 'special', quantity: 1, unitPrice: 30 },
      ],
      variants,
      links,
      total: 50,
    })
    const sum = plan.items.reduce((s, i) => s + i.total_price, 0)
    expect(Math.round(sum * 1000)).toBe(50_000)
    expect(plan.items.map((i) => i.id)).toEqual(['ship-std', 'ship-special'])
  })

  it('a pack of different products is sent as one line per component', () => {
    const pack = variant({
      id: 'pack',
      title: 'Pack',
      isBundle: true,
      components: [
        { variantId: 'std', qty: 1 },
        { variantId: 'special', qty: 2 },
      ],
    })
    const plan = planShipperItems({
      lines: [{ variantId: 'pack', quantity: 2, unitPrice: 80 }],
      variants: new Map([...variants, ['pack', pack]]),
      links,
      total: 160,
    })
    expect(plan.problems).toEqual([])
    expect(plan.items).toEqual([
      { id: 'ship-std', quantity: 2, total_price: expect.closeTo((160 * 49.9) / 169.9, 2) },
      { id: 'ship-special', quantity: 4, total_price: expect.closeTo((160 * 120) / 169.9, 2) },
    ])
    expect(Math.round(plan.items.reduce((s, i) => s + i.total_price, 0) * 1000)).toBe(160_000)
  })

  it('merges a product present as a plain line and inside a pack', () => {
    const pack = variant({ id: 'pack', isBundle: true, components: [{ variantId: 'std', qty: 1 }] })
    const plan = planShipperItems({
      lines: [
        { variantId: 'std', quantity: 1, unitPrice: 24.95 },
        { variantId: 'pack', quantity: 1, unitPrice: 24.95 },
      ],
      variants: new Map([...variants, ['pack', pack]]),
      links,
      total: 49.9,
    })
    expect(plan.items).toEqual([{ id: 'ship-std', quantity: 2, total_price: 49.9 }])
  })

  it('names what is not created on Shipper, or has no SKU; never builds a partial parcel silently', () => {
    const plan = planShipperItems({
      lines: [
        { variantId: 'std', quantity: 1, unitPrice: 24.95 },
        { variantId: 'sample', quantity: 1, unitPrice: 5 },
      ],
      variants,
      links,
      total: 29.95,
    })
    expect(plan.problems).toEqual([{ variantId: 'sample', label: 'Ski Wax — Sample', reason: 'sku_missing' }])
    const unlinked = planShipperItems({
      lines: [{ variantId: 'special', quantity: 1, unitPrice: 30 }],
      variants,
      links: new Map(),
      total: 30,
    })
    expect(unlinked.problems).toEqual([{ variantId: 'special', label: 'Ski Wax — Special', reason: 'unlinked' }])
  })

  it('ignores custom and non-physical lines; total goes to the physical items', () => {
    const gift = variant({ id: 'gift', requiresShipping: false })
    const plan = planShipperItems({
      lines: [
        { variantId: 'std', quantity: 1, unitPrice: 20 },
        { variantId: 'gift', quantity: 1, unitPrice: 10 },
        { lineType: 'CUSTOM', title: 'Service', quantity: 1, unitPrice: 5 },
        { variantId: 'special', quantity: 1, unitPrice: 30, requiresShipping: false },
      ],
      variants: new Map([...variants, ['gift', gift]]),
      links,
      total: 20,
    })
    expect(plan.items).toEqual([{ id: 'ship-std', quantity: 1, total_price: 20 }])
    expect(plan.nonPhysical).toBe(2)
    expect(plan.problems).toEqual([])
  })

  it('a line with no variant is a problem named by its title', () => {
    const plan = planShipperItems({
      lines: [{ title: 'Mystery box', quantity: 1, unitPrice: 10 }],
      variants,
      links,
      total: 10,
    })
    expect(plan.problems).toEqual([{ variantId: null, label: 'Mystery box', reason: 'unlinked' }])
    expect(plan.items).toEqual([])
  })
})

describe('variantLabel', () => {
  it('product — variant, or just the product for a default variant', () => {
    expect(variantLabel({ productTitle: 'Ski Wax', title: 'Special' })).toBe('Ski Wax — Special')
    expect(variantLabel({ productTitle: 'Ski Wax', title: 'ski wax' })).toBe('Ski Wax')
    expect(variantLabel({ productTitle: 'Ski Wax', title: '' })).toBe('Ski Wax')
  })
})
