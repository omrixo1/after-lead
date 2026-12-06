import { planBags, planWaitingBags, type BagSupply } from './pack-allocation'

const bag = (size: number, free: number): BagSupply => ({ key: `x${size}`, size, free })
const flat = (p: ReturnType<typeof planBags>) => (p ? p.map((x) => `${x.count}×${x.size}`).join('+') : null)

describe('planBags (one line = variant × N)', () => {
  it('qty 2 with a free Pack ×2 → exactly that one bag, even when singles are free too', () => {
    expect(flat(planBags(2, [bag(1, 10), bag(2, 3), bag(3, 1)]))).toBe('1×2')
  })

  it('qty 3 with ×2 and ×1 free (no ×3) → one ×2 + one ×1', () => {
    expect(flat(planBags(3, [bag(1, 5), bag(2, 4)]))).toBe('1×2+1×1')
  })

  it('qty 3 with only ×2 free → nothing (awaiting parcel)', () => {
    expect(planBags(3, [bag(2, 9)])).toBeNull()
  })

  it('prefers the fewest bags, then the larger packs', () => {
    // 6 = 3+3 (2 bags) beats 2+2+2 (3 bags) and 3+2+1 (3 bags)
    expect(flat(planBags(6, [bag(1, 9), bag(2, 9), bag(3, 2)]))).toBe('2×3')
    // 5 = 3+2 (2 bags)
    expect(flat(planBags(5, [bag(1, 9), bag(2, 9), bag(3, 9)]))).toBe('1×3+1×2')
    // only one ×3 free: 7 = 3+2+2 (3 bags) beats 3+2+1+1 (4 bags)
    expect(flat(planBags(7, [bag(1, 9), bag(2, 9), bag(3, 1)]))).toBe('1×3+2×2')
  })

  it('respects the free counts (bounded) and is all-or-nothing', () => {
    expect(planBags(4, [bag(1, 3)])).toBeNull()
    expect(flat(planBags(4, [bag(1, 4)]))).toBe('4×1')
    // 5 = 3+1+1 needs 2 singles; only one → impossible with a single ×3 and a single ×1
    expect(planBags(5, [bag(1, 1), bag(3, 1)])).toBeNull()
  })

  it('ignores empty / invalid supply and invalid quantities', () => {
    expect(planBags(0, [bag(1, 5)])).toBeNull()
    expect(planBags(2, [bag(1, 0), bag(2, 0)])).toBeNull()
    expect(planBags(1, [])).toBeNull()
  })
})

describe('planWaitingBags (loose stock → waiting bags of one product)', () => {
  it('3 loose units → 1 bag ×2 + 1 bag ×1 when both are waited for', () => {
    const plan = planWaitingBags(3, [
      { key: 'x1', size: 1, bags: 1 },
      { key: 'x2', size: 2, bags: 1 },
    ])
    expect(Object.fromEntries(plan)).toEqual({ x2: 1, x1: 1 })
  })

  it('never plans more bags than waited for, and shares the units between formats', () => {
    expect(Object.fromEntries(planWaitingBags(100, [{ key: 'x1', size: 1, bags: 3 }]))).toEqual({ x1: 3 })
    expect(
      Object.fromEntries(
        planWaitingBags(5, [
          { key: 'x3', size: 3, bags: 2 },
          { key: 'x1', size: 1, bags: 4 },
        ]),
      ),
    ).toEqual({ x3: 1, x1: 2 })
  })

  it('no loose units → nothing possible', () => {
    expect(Object.fromEntries(planWaitingBags(0, [{ key: 'x2', size: 2, bags: 2 }]))).toEqual({ x2: 0 })
    expect(Object.fromEntries(planWaitingBags(1, [{ key: 'x2', size: 2, bags: 2 }]))).toEqual({ x2: 0 })
  })
})
