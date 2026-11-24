import { guessOfferQuantity, offerAvailable, proposeQuantityOffers } from './quantity-offers'

describe('offerAvailable', () => {
  it('is floor(base / N), never negative', () => {
    expect(offerAvailable(10, 2)).toBe(5)
    expect(offerAvailable(11, 2)).toBe(5)
    expect(offerAvailable(10, 3)).toBe(3)
    expect(offerAvailable(1, 2)).toBe(0)
    expect(offerAvailable(-4, 2)).toBe(0)
    expect(offerAvailable(10, 0)).toBe(0)
  })
})

describe('guessOfferQuantity', () => {
  it.each([
    ['1 pièce', 1],
    ['2 pièces', 2],
    ['3 pieces', 3],
    ['x2', 2],
    ['X 3', 3],
    ['2x', 2],
    ['4 ×', 4],
    ['×5', 5],
    ['Pack 3', 3],
    ['Pack de 4', 4],
    ['lot de 3', 3],
    ['Lot de 12', 12],
    ['5 pcs', 5],
    ['Deux pièces', 2],
    ['Rouge / 2 pièces', 2],
    ['Default Title', null],
    ['Rouge', null],
    ['XL', null],
    ['38', null],
    ['2', 2],
    ['500 ml', null],
  ])('%s → %s', (title, expected) => {
    expect(guessOfferQuantity(title as string)).toBe(expected)
  })
})

describe('proposeQuantityOffers', () => {
  it('proposes the 1-piece variant as base and the others as offers', () => {
    const p = proposeQuantityOffers([
      { id: 'v1', title: '1 pièce' },
      { id: 'v2', title: '2 pièces' },
      { id: 'v3', title: '3 pièces' },
    ])
    expect(p.detected).toBe(true)
    expect(p.items).toEqual([
      { variantId: 'v1', qty: 1, baseVariantId: null, role: 'base' },
      { variantId: 'v2', qty: 2, baseVariantId: 'v1', role: 'offer' },
      { variantId: 'v3', qty: 3, baseVariantId: 'v1', role: 'offer' },
    ])
  })

  it('groups by the other options (one base per colour)', () => {
    const p = proposeQuantityOffers([
      { id: 'r1', title: 'Rouge / 1 pièce' },
      { id: 'r2', title: 'Rouge / 2 pièces' },
      { id: 'b1', title: 'Bleu / 1 pièce' },
      { id: 'b2', title: 'Bleu / lot de 3' },
    ])
    expect(p.items.find((i) => i.variantId === 'r2')).toMatchObject({ baseVariantId: 'r1', qty: 2 })
    expect(p.items.find((i) => i.variantId === 'b2')).toMatchObject({ baseVariantId: 'b1', qty: 3 })
    expect(p.items.filter((i) => i.role === 'base').map((i) => i.variantId)).toEqual(['r1', 'b1'])
  })

  it('detects nothing when no variant name carries a quantity', () => {
    const p = proposeQuantityOffers([
      { id: 'a', title: 'S' },
      { id: 'b', title: 'M' },
    ])
    expect(p.detected).toBe(false)
    expect(p.items.every((i) => i.role === 'unknown')).toBe(true)
  })

  it('leaves variants unresolved when there is no 1-piece base', () => {
    const p = proposeQuantityOffers([
      { id: 'a', title: '2 pièces' },
      { id: 'b', title: '3 pièces' },
    ])
    expect(p.detected).toBe(false)
    expect(p.items.map((i) => i.role)).toEqual(['unknown', 'unknown'])
  })
})
