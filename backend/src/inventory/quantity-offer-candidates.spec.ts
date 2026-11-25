import {
  analyseSkuDuplicates,
  detectOfferCandidates,
  optionSignature,
  detectSameSkuGroup,
  parseSkuSuffix,
  quantityFromName,
  quantityFromPrice,
  type CandidateVariant,
} from './quantity-offer-candidates'

let seq = 0
const v = (title: string, sku: string | null, price: number | null, productId = 'p1', productTitle = 'Crème'): CandidateVariant => ({
  id: `v${++seq}`,
  productId,
  productTitle,
  title,
  sku,
  price,
})

describe('quantityFromName — FR / EN / AR', () => {
  const cases: Array<[string, number | null]> = [
    ['1 pièce', 1],
    ['2 pièces', 2],
    ['x2', 2],
    ['×3', 3],
    ['X3', 3],
    ['pack 3', 3],
    ['Pack de 3', 3],
    ['lot de 4', 4],
    ['3 unités', 3],
    ['5 pcs', 5],
    ['2+1', 3],
    ['2 + 1 gratuit', 3],
    ['Rouge / 2 pièces', 2],
    ['حبة', 1],
    ['حبتين', 2],
    ['3 حبات', 3],
    ['٣ حبات', 3],
    ['زوز', 2],
    ['Default Title', null],
    ['Rouge', null],
    ['Offre spéciale', null],
  ]
  it.each(cases)('%s → %s', (name, n) => {
    expect(quantityFromName(name)).toBe(n)
  })
})

describe('parseSkuSuffix', () => {
  it.each([
    ['CRM-x2', 'CRM', 2],
    ['CRM-X3', 'CRM', 3],
    ['CRM_x2', 'CRM', 2],
    ['crm-123-x10', 'crm-123', 10],
    ['CRM - x2', 'CRM', 2],
  ])('%s', (sku, base, n) => {
    expect(parseSkuSuffix(sku)).toEqual({ base, n })
  })
  it.each(['CRM', 'CRM-x1', 'CRM-x0', 'CRM-x99', 'x2', '-x2', 'CRMx2', 'CRM-2', '', null])('not a suffix: %s', (sku) => {
    expect(parseSkuSuffix(sku as string | null)).toBeNull()
  })
})

describe('quantityFromPrice — fallback when the name has no number', () => {
  it('rounds the ratio and checks 0.6N–1.05N', () => {
    expect(quantityFromPrice(55, 29)).toMatchObject({ n: 2, ok: true }) // 1.897
    expect(quantityFromPrice(60, 30)).toMatchObject({ n: 2, ratio: 2, ok: true })
    expect(quantityFromPrice(63, 30)).toMatchObject({ n: 2, ratio: 2.1, ok: true }) // upper bound 1.05N
    expect(quantityFromPrice(64, 30)).toMatchObject({ n: 2, ok: false }) // 2.133 > 2.1
    expect(quantityFromPrice(46, 30)).toMatchObject({ n: 2, ratio: 1.533, ok: true })
    expect(quantityFromPrice(36, 30)).toBeNull() // 1.2 rounds to 1: not an offer
  })
  it('lower bound is inclusive and a ratio that rounds to 1 is not an offer', () => {
    expect(quantityFromPrice(45, 30)).toMatchObject({ n: 2, ratio: 1.5, ok: true }) // ≥ 0.6·2
    expect(quantityFromPrice(89, 30)).toMatchObject({ n: 3, ok: true }) // 2.967
    expect(quantityFromPrice(34, 30)).toBeNull() // 1.133 → 1
    expect(quantityFromPrice(30, 30)).toBeNull()
  })
  it('needs two positive prices', () => {
    expect(quantityFromPrice(null, 30)).toBeNull()
    expect(quantityFromPrice(50, 0)).toBeNull()
    expect(quantityFromPrice(50, null)).toBeNull()
  })
  it('caps N at 50', () => {
    expect(quantityFromPrice(1000, 10)).toBeNull()
  })
})

describe('rule 2 — SKU suffix', () => {
  it('-x2 / -X3 / _x2 point at the SKU without the suffix, in the same product', () => {
    const base = v('1 pièce', 'CRM', 29)
    const two = v('2 pièces', 'CRM-x2', 55)
    const three = v('3 pièces', 'crm-X3', 80)
    const [row] = detectOfferCandidates([base, two, three])
    expect(row!.productId).toBe('p1')
    expect(row!.items).toEqual([
      expect.objectContaining({ variantId: two.id, baseVariantId: base.id, n: 2, source: 'sku-suffix', status: 'ready', reason: null }),
      expect.objectContaining({ variantId: three.id, baseVariantId: base.id, n: 3, source: 'sku-suffix', status: 'ready' }),
    ])
    const [underscore] = detectOfferCandidates([base, v('x2', 'CRM_x2', 55)])
    expect(underscore!.items[0]).toMatchObject({ n: 2, baseVariantId: base.id })
  })

  it('the base can live in ANOTHER product', () => {
    const base = v('Défaut', 'SAV-01', 10, 'pa', 'Savon')
    const pack = v('Pack', 'SAV-01-x3', 28, 'pb', 'Savon x3')
    const rows = detectOfferCandidates([base, pack])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ productId: 'pb', productTitle: 'Savon x3' })
    expect(rows[0]!.items[0]).toMatchObject({ variantId: pack.id, baseVariantId: base.id, n: 3, source: 'sku-suffix' })
  })

  it('no variant with the base SKU → nothing; N below 2 or above 50 is not a suffix', () => {
    expect(detectOfferCandidates([v('x2', 'GHOST-x2', 20)])).toEqual([])
    expect(detectOfferCandidates([v('a', 'A', 10), v('b', 'A-x1', 10), v('c', 'A-x99', 10)])).toEqual([])
  })

  it('SKU matching ignores case and spaces', () => {
    const base = v('1', ' crm ', 10)
    const two = v('2', 'CRM-X2', 19)
    expect(detectOfferCandidates([base, two])[0]!.items[0]).toMatchObject({ baseVariantId: base.id, n: 2 })
  })

  it('a base that is itself a suffix SKU is never used; chains are dropped', () => {
    const a = v('a', 'A', 10)
    const ax2 = v('b', 'A-x2', 19)
    const ax2x3 = v('c', 'A-x2-x3', 55) // base "A-x2" is an offer itself → no chain
    const rows = detectOfferCandidates([a, ax2, ax2x3])
    expect(rows.flatMap((r) => r.items.map((i) => i.variantId))).toEqual([ax2.id])
  })

  it('two variants share the base SKU: same-product one wins, otherwise "à vérifier"', () => {
    // The tenant-wide SKU index makes this rare; the rule must still be deterministic.
    const near = v('base', 'Z', 10, 'p1')
    const far = v('base', 'z', 12, 'p2')
    const offer = v('x2', 'Z-x2', 19, 'p1')
    expect(detectOfferCandidates([near, far, offer])[0]!.items[0]).toMatchObject({ baseVariantId: near.id, status: 'ready' })
    const lone = v('x2', 'Z-x2', 19, 'p3')
    const ambiguous = detectOfferCandidates([near, far, lone])[0]!.items[0]!
    expect(ambiguous).toMatchObject({ baseVariantId: near.id, status: 'review', reason: 'base-ambiguous' })
  })
})

describe('rule 1 — same SKU in one product', () => {
  it('N from the names: 1 / 2 / 3 pièces', () => {
    const items = detectSameSkuGroup([v('1 pièce', 'S', 29), v('2 pièces', 'S', 55), v('3 pièces', 'S', 80)])
    expect(items.map((i) => [i.n, i.source, i.status])).toEqual([
      [2, 'sku-name', 'ready'],
      [3, 'sku-name', 'ready'],
    ])
  })

  it('2+1 is 3 units; Arabic names', () => {
    expect(detectSameSkuGroup([v('1 pièce', 'S', 20), v('2+1', 'S', 40)])[0]).toMatchObject({ n: 3, source: 'sku-name' })
    const ar = detectSameSkuGroup([v('حبة', 'S', 30), v('حبتين', 'S', 55), v('3 حبات', 'S', 80)])
    expect(ar.map((i) => i.n)).toEqual([2, 3])
  })

  it('a stated N is trusted even when the price disagrees (names are deterministic, price is only a fallback)', () => {
    const [item] = detectSameSkuGroup([v('1 pièce', 'S', 10), v('2 pièces', 'S', 40)])
    expect(item).toMatchObject({ n: 2, status: 'ready', ratio: 4 })
  })

  it('no number in the name → price must be ≈ N × base (0.6N–1.05N) with nothing else differing', () => {
    // Same wording, price 1.9× → ready 2-pack.
    const ok = detectSameSkuGroup([v('Default Title', 'S', 20), v('Default Title', 'S', 38)])
    expect(ok).toEqual([expect.objectContaining({ n: 2, source: 'sku-price', status: 'ready', reason: null })])
    // 2.15× is outside 0.6N–1.05N: no longer an « à vérifier » candidate, it is a SKU conflict.
    expect(detectSameSkuGroup([v('Default Title', 'S', 20), v('Default Title', 'S', 43)])).toEqual([])
    // « offre » only says it is an offer: 1.9× is still a 2-pack. A real option (« Grand ») is not.
    expect(detectSameSkuGroup([v('Savon', 'S', 20), v('Savon offre', 'S', 38)])).toHaveLength(1)
    expect(detectSameSkuGroup([v('Savon', 'S', 20), v('Savon grand', 'S', 38)])).toEqual([])
  })

  it('same SKU, different colour, similar price → same item, not an offer', () => {
    expect(detectSameSkuGroup([v('Rouge', 'S', 20), v('Bleu', 'S', 21)])).toEqual([])
  })

  it('the base is the cheapest unnamed variant when no variant says "1"', () => {
    const items = detectSameSkuGroup([v('Default Title', 'S', 60), v('Default Title', 'S', 20)])
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ n: 3, source: 'sku-price', status: 'ready' })
    // « Grand » / « Petit » are sizes: priced 3× apart, still two different articles.
    expect(detectSameSkuGroup([v('Grand', 'S', 60), v('Petit', 'S', 20)])).toEqual([])
  })

  it('every variant states a quantity but none is 1 → smallest is a guessed base, "à vérifier"', () => {
    const items = detectSameSkuGroup([v('2 pièces', 'S', 40), v('4 pièces', 'S', 78)])
    expect(items).toEqual([expect.objectContaining({ n: 2, status: 'review', reason: 'base-guess' })])
    expect(detectSameSkuGroup([v('2 pièces', 'S', 40), v('3 pièces', 'S', 58)])).toEqual([]) // 3 is not a multiple of 2
  })

  it('two "1 pièce" variants → nothing deterministic', () => {
    expect(detectSameSkuGroup([v('1 pièce', 'S', 10), v('1 pièce', 'S', 10), v('2 pièces', 'S', 19)])).toEqual([])
  })

  it('end to end: same SKU inside one product, ignoring case', () => {
    const rows = detectOfferCandidates([v('1 pièce', 'AB', 10), v('2 pièces', 'ab', 19)])
    expect(rows).toHaveLength(1)
    expect(rows[0]!.items[0]).toMatchObject({ n: 2, source: 'sku-name' })
  })

  it('the same colour is required for a name-based offer ("Rouge / 2 pièces" vs "Bleu")', () => {
    expect(detectSameSkuGroup([v('Rouge', 'S', 10), v('Rouge / 2 pièces', 'S', 19)])).toHaveLength(1)
    expect(detectSameSkuGroup([v('Bleu', 'S', 10), v('Rouge / 2 pièces', 'S', 19)])).toEqual([])
    expect(optionSignature('Rouge / 2 pièces')).toBe('rouge')
    expect(optionSignature('2 pièces')).toBe('')
    expect(optionSignature('Default Title')).toBe('')
  })

  it('products with distinct SKUs are never grouped (size / colour variants)', () => {
    expect(detectOfferCandidates([v('S', 'T-S', 20), v('M', 'T-M', 20), v('L', 'T-L', 20)])).toEqual([])
    expect(detectOfferCandidates([v('1 pièce', 'A', 10), v('2 pièces', 'B', 19)])).toEqual([])
  })
})

describe('SKU conflicts — duplicates that are not a consistent quantity offer', () => {
  it('same SKU across two products → conflict, no candidate', () => {
    const a = v('Default Title', 'DUP', 10, 'p1', 'Savon lavande')
    const b = v('Default Title', 'DUP', 10, 'p2', 'Savon rose')
    const res = analyseSkuDuplicates([a, b])
    expect(res.products).toEqual([])
    expect(res.conflicts).toEqual([{ key: 'dup', kind: 'cross-product', variantIds: [a.id, b.id] }])
  })

  it('same SKU + "2 pièces" in one product → candidate, no conflict', () => {
    const res = analyseSkuDuplicates([v('1 pièce', 'OK', 10), v('2 pièces', 'ok', 19)])
    expect(res.conflicts).toEqual([])
    expect(res.products).toHaveLength(1)
    expect(res.products[0]!.items[0]).toMatchObject({ n: 2 })
  })

  it('size options sharing a SKU → conflict', () => {
    const res = analyseSkuDuplicates([v('S', 'TEE', 20), v('M', 'TEE', 20), v('L', 'TEE', 22)])
    expect(res.products).toEqual([])
    expect(res.conflicts).toHaveLength(1)
    expect(res.conflicts[0]).toMatchObject({ key: 'tee', kind: 'inconsistent' })
    expect(res.conflicts[0]!.variantIds).toHaveLength(3)
  })

  it('a quantity offer mixed with an unrelated option → the whole group is a conflict', () => {
    const res = analyseSkuDuplicates([v('1 pièce', 'MIX', 10), v('2 pièces', 'MIX', 19), v('Bleu', 'MIX', 10)])
    expect(res.products).toEqual([])
    expect(res.conflicts).toHaveLength(1)
  })

  it('price not ≈ N × base and no quantity in the name → conflict', () => {
    const res = analyseSkuDuplicates([v('Default Title', 'PX', 10), v('Default Title', 'PX', 14)])
    expect(res.products).toEqual([])
    expect(res.conflicts).toHaveLength(1)
  })

  it('a candidate the merchant ignored turns back into a conflict (SKU must be unique)', () => {
    const base = v('1 pièce', 'IG', 10)
    const two = v('2 pièces', 'IG', 19)
    const res = analyseSkuDuplicates([base, two], { ignored: new Set([two.id]) })
    expect(res.products).toEqual([])
    expect(res.conflicts).toHaveLength(1)
  })

  it('unique SKUs and the "-x2" SKU rule never conflict', () => {
    expect(analyseSkuDuplicates([v('S', 'T-S', 20), v('M', 'T-M', 20)]).conflicts).toEqual([])
    const res = analyseSkuDuplicates([v('1 pièce', 'A', 10), v('2 pièces', 'A-x2', 19, 'p2', 'Pack')])
    expect(res.conflicts).toEqual([])
    expect(res.products).toHaveLength(1)
  })
})
