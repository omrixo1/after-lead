import {
  effectiveLineDiscountPcts,
  lineDiscountAmount,
  reapplyChannelDiscount,
  resolveOrderDiscount,
} from '@afterlead/shared'

describe('channel discount on lines (same % per unit)', () => {
  const easySell = { quantity: 3, unitPrice: 29, channelDiscountPct: 13.7931 }

  it('uses the stored % and ignores the lines-vs-total gap', () => {
    expect(effectiveLineDiscountPcts([easySell], { total: 82, shippingFee: 7 })).toEqual([13.7931])
    expect(lineDiscountAmount(easySell, 13.7931)).toBe(12)
  })

  it('old orders without the field: one uniform % derived from the gap', () => {
    const [pct] = effectiveLineDiscountPcts([{ quantity: 3, unitPrice: 29 }], { total: 82, shippingFee: 7 })
    expect(pct).toBeCloseTo(13.7931, 3)
    expect(lineDiscountAmount({ quantity: 3, unitPrice: 29 }, pct!)).toBe(12)
    // No gap → no discount.
    expect(effectiveLineDiscountPcts([{ quantity: 3, unitPrice: 29 }], { total: 94, shippingFee: 7 })).toEqual([0])
  })

  it('quantity 3 → 2 keeps the % per unit and recomputes the total', () => {
    const res = reapplyChannelDiscount({
      oldLines: [easySell],
      newLines: [{ quantity: 2, unitPrice: 29 }],
      oldTotal: 82,
      oldShippingFee: 7,
      newShippingFee: 7,
    })
    expect(res.pcts).toEqual([13.7931])
    expect(res.oldDiscount).toBe(12)
    expect(res.newDiscount).toBe(8)
    expect(res.total).toBe(57) // 58 − 8 + 7
  })

  it('removal (0 %), never raised, new lines get none, mixed carts stay per line', () => {
    const base = {
      oldLines: [
        { variantId: 'a', quantity: 3, unitPrice: 29, channelDiscountPct: 13.7931 },
        { variantId: 'b', quantity: 1, unitPrice: 10, channelDiscountPct: 0 },
      ],
      oldTotal: 82 + 10,
      oldShippingFee: 7,
      newShippingFee: 7,
    }
    const removed = reapplyChannelDiscount({
      ...base,
      newLines: [
        { variantId: 'a', quantity: 3, unitPrice: 29, channelDiscountPct: 0 },
        { variantId: 'b', quantity: 1, unitPrice: 10 },
      ],
    })
    expect(removed.pcts).toEqual([0, 0])
    expect(removed.total).toBe(104) // 87 + 10 + 7

    const raised = reapplyChannelDiscount({
      ...base,
      newLines: [
        { variantId: 'a', quantity: 3, unitPrice: 29, channelDiscountPct: 90 },
        { variantId: 'b', quantity: 1, unitPrice: 10, channelDiscountPct: 50 },
        { variantId: 'c', quantity: 1, unitPrice: 5, channelDiscountPct: 30 },
      ],
    })
    expect(raised.pcts).toEqual([13.7931, 0, 0])
    expect(raised.total).toBe(92 + 5) // new line c at full price
  })

  it('resolveOrderDiscount never goes negative', () => {
    expect(resolveOrderDiscount({ linesSubtotal: 10, fee: 7, codTotal: 20 })).toBe(0)
  })
})
