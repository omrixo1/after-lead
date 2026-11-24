import { planAllocation, type AllocLayer, type AllocLevel } from './stock-allocation'

const level = (code: string, onHand: number, over: Partial<AllocLevel> = {}): AllocLevel => ({
  locationId: code,
  code,
  onHand,
  pickable: true,
  active: true,
  sortOrder: 0,
  ...over,
})
const layer = (locationId: string, qtyRemaining: number, iso: string, id = `${locationId}-${iso}`, expiry?: string): AllocLayer => ({
  locationId,
  qtyRemaining,
  receivedAt: new Date(iso),
  expiryDate: expiry ? new Date(expiry) : null,
  id,
})

describe('planAllocation (FIFO by location)', () => {
  const levels = [level('STOCK-GENERAL', 0), level('A-01', 12, { sortOrder: 10 }), level('B-02', 8, { sortOrder: 20 })]
  const layers = [layer('B-02', 8, '2026-10-05T00:00:00Z'), layer('A-01', 12, '2026-10-01T00:00:00Z')]

  it('takes from the location holding the oldest layer first, then the next', () => {
    expect(planAllocation({ qty: 14, levels, layers })).toEqual({
      slices: [
        { locationId: 'A-01', qty: 12 },
        { locationId: 'B-02', qty: 2 },
      ],
      remainder: 0,
    })
    expect(planAllocation({ qty: 5, levels, layers }).slices).toEqual([{ locationId: 'A-01', qty: 5 }])
  })

  it('reports what the warehouse cannot give as remainder', () => {
    expect(planAllocation({ qty: 25, levels, layers })).toMatchObject({ remainder: 5 })
  })

  it('never takes more than a level physically holds even if its layers say otherwise (drift)', () => {
    const drift = [layer('A-01', 20, '2026-10-01T00:00:00Z')]
    const plan = planAllocation({ qty: 14, levels, layers: drift })
    expect(plan.slices).toEqual([
      { locationId: 'A-01', qty: 12 },
      { locationId: 'B-02', qty: 2 },
    ])
  })

  it('falls back to the levels along the picking path when there are no layers', () => {
    const plan = planAllocation({ qty: 15, levels, layers: [] })
    expect(plan.slices).toEqual([
      { locationId: 'A-01', qty: 12 },
      { locationId: 'B-02', qty: 3 },
    ])
  })

  it('uses RECV-IN only after every pickable location is exhausted; ignores staging, parcels, worker and inactive locations', () => {
    const all = [
      level('A-01', 4),
      level('RECV-IN', 10, { pickable: false }),
      level('STAGING-OUT', 50, { pickable: false }),
      level('COLIS-PRETS', 50, { pickable: false }),
      level('CHEZ-AHMED', 50, { pickable: false }),
      level('Z-99', 50, { active: false }),
    ]
    expect(planAllocation({ qty: 9, levels: all, layers: [] })).toEqual({
      slices: [
        { locationId: 'A-01', qty: 4 },
        { locationId: 'RECV-IN', qty: 5 },
      ],
      remainder: 0,
    })
    expect(planAllocation({ qty: 100, levels: all, layers: [] }).remainder).toBe(86)
  })

  it('FEFO: nearest expiry first, then oldest', () => {
    const fefo = [
      layer('A-01', 12, '2026-10-01T00:00:00Z', 'a', '2027-06-01T00:00:00Z'),
      layer('B-02', 8, '2026-10-05T00:00:00Z', 'b', '2027-01-01T00:00:00Z'),
    ]
    expect(planAllocation({ qty: 10, levels, layers: fefo, rule: 'FEFO' }).slices).toEqual([
      { locationId: 'B-02', qty: 8 },
      { locationId: 'A-01', qty: 2 },
    ])
  })

  it('zero / negative quantity plans nothing', () => {
    expect(planAllocation({ qty: 0, levels, layers })).toEqual({ slices: [], remainder: 0 })
  })
})
