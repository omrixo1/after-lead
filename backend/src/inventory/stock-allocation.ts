/**
 * Which locations of a warehouse give up units when stock must leave without a
 * pick task (shipping without pick, a count that removes units, a transfer out).
 *
 * Pure planning only — the caller holds the row locks and writes onHand
 * (StockService is the only writer of InventoryLevel.onHand).
 *
 * Rule (FIFO by location): units come from the locations that hold the oldest
 * layers first (FEFO: nearest expiry first). Only pickable, active locations
 * are used first; RECV-IN (received, not put away yet) is the fallback. Staging,
 * parcels, « Chez … » and inactive/non-pickable locations are never touched.
 */

export type AllocLevel = {
  locationId: string
  code: string
  onHand: number
  pickable: boolean
  active: boolean
  sortOrder: number
}

export type AllocLayer = {
  locationId: string
  qtyRemaining: number
  receivedAt: Date
  expiryDate: Date | null
  id: string
}

export type AllocSlice = { locationId: string; qty: number }

export type AllocPlan = { slices: AllocSlice[]; remainder: number }

export const RECEIVING_CODE = 'RECV-IN'

function tierOf(l: AllocLevel): 0 | 1 | null {
  if (!l.active || l.onHand <= 0) return null
  if (l.pickable) return 0
  if (l.code === RECEIVING_CODE) return 1
  return null
}

function layerOrder(rule: 'FIFO' | 'FEFO') {
  return (a: AllocLayer, b: AllocLayer) => {
    if (rule === 'FEFO') {
      const ea = a.expiryDate?.getTime() ?? Number.POSITIVE_INFINITY
      const eb = b.expiryDate?.getTime() ?? Number.POSITIVE_INFINITY
      if (ea !== eb) return ea - eb
    }
    const d = a.receivedAt.getTime() - b.receivedAt.getTime()
    return d !== 0 ? d : a.id.localeCompare(b.id)
  }
}

export function planAllocation(args: {
  qty: number
  levels: AllocLevel[]
  layers: AllocLayer[]
  rule?: 'FIFO' | 'FEFO'
}): AllocPlan {
  let need = Math.trunc(args.qty)
  if (need <= 0) return { slices: [], remainder: 0 }
  const rule = args.rule ?? 'FIFO'

  const cap = new Map<string, number>()
  const taken = new Map<string, number>()
  const order: string[] = []
  const take = (locationId: string, qty: number) => {
    if (qty <= 0) return
    if (!taken.has(locationId)) order.push(locationId)
    taken.set(locationId, (taken.get(locationId) ?? 0) + qty)
    cap.set(locationId, (cap.get(locationId) ?? 0) - qty)
    need -= qty
  }

  for (const tier of [0, 1] as const) {
    const tierLevels = args.levels.filter((l) => tierOf(l) === tier)
    for (const l of tierLevels) cap.set(l.locationId, l.onHand)
    const ids = new Set(tierLevels.map((l) => l.locationId))

    // Oldest layers first, never more than the level physically holds.
    const layers = args.layers.filter((l) => ids.has(l.locationId) && l.qtyRemaining > 0).sort(layerOrder(rule))
    for (const layer of layers) {
      if (need <= 0) break
      take(layer.locationId, Math.min(layer.qtyRemaining, need, cap.get(layer.locationId) ?? 0))
    }
    // Layers missing / drifted: finish from the levels themselves, along the picking path.
    if (need > 0) {
      const byPath = [...tierLevels].sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code))
      for (const l of byPath) {
        if (need <= 0) break
        take(l.locationId, Math.min(cap.get(l.locationId) ?? 0, need))
      }
    }
    if (need <= 0) break
  }

  return {
    slices: order.map((locationId) => ({ locationId, qty: taken.get(locationId)! })),
    remainder: Math.max(0, need),
  }
}
