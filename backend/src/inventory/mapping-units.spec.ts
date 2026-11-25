import { applyUnitsPerItem, channelAvailable, normalizeUnitsPerItem } from './mapping-units'

describe('applyUnitsPerItem — order line in physical units', () => {
  const line = { title: 'Crème', variantTitle: '2 pièces', quantity: 1, unitPrice: 55, variantId: 'v1' }

  it('1 × "2 pièces" = 2 units, line total unchanged', () => {
    const out = applyUnitsPerItem(line, 2)
    expect(out).toMatchObject({ quantity: 2, unitPrice: 27.5, unitsPerItem: 2, channelQuantity: 1 })
    expect(out.quantity * out.unitPrice).toBe(55)
  })

  it('3 × "2 pièces" = 6 units', () => {
    const out = applyUnitsPerItem({ ...line, quantity: 3, unitPrice: 55 }, 2)
    expect(out).toMatchObject({ quantity: 6, channelQuantity: 3 })
    expect(out.quantity * out.unitPrice).toBeCloseTo(165, 3)
  })

  it('unit price rounded to 3 decimals (TND)', () => {
    expect(applyUnitsPerItem({ ...line, unitPrice: 55 }, 3).unitPrice).toBe(18.333)
  })

  it('N = 1 leaves the line untouched (same object)', () => {
    expect(applyUnitsPerItem(line, 1)).toBe(line)
  })

  it('is idempotent: a line already in physical units is never multiplied twice', () => {
    const once = applyUnitsPerItem(line, 2)
    expect(applyUnitsPerItem(once, 2)).toBe(once)
    expect(applyUnitsPerItem(once, 3)).toBe(once)
  })

  it('ignores a malformed quantity', () => {
    const bad = { ...line, quantity: 0 }
    expect(applyUnitsPerItem(bad, 2)).toBe(bad)
  })

  it('does not mutate its input', () => {
    const copy = { ...line }
    applyUnitsPerItem(line, 2)
    expect(line).toEqual(copy)
  })
})

describe('normalizeUnitsPerItem / channelAvailable', () => {
  it('falls back to 1 for anything that is not a sane multiplier', () => {
    expect([undefined, null, 0, -2, 'x', 51, NaN].map(normalizeUnitsPerItem)).toEqual([1, 1, 1, 1, 1, 1, 1])
    expect(normalizeUnitsPerItem('3')).toBe(3)
    expect(normalizeUnitsPerItem(2.9)).toBe(2)
  })

  it('floor(available / N); N = 1 keeps the figure; never negative for N > 1', () => {
    expect(channelAvailable(7, 2)).toBe(3)
    expect(channelAvailable(7, 1)).toBe(7)
    expect(channelAvailable(1, 2)).toBe(0)
    expect(channelAvailable(-4, 2)).toBe(0)
  })
})
