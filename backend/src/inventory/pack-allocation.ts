/**
 * Ready-parcel allocation for ONE order line "variant × N" (EasySell quantity offers: one line, same variant, qty N).
 *
 * Packers pre-pack bags in a few formats of the same product (Unité = ×1, Pack ×2, Pack ×3…). A line of N units
 * takes, from the FREE bags only:
 *   1. exactly one bag "Pack ×N" when one is free;
 *   2. otherwise the FEWEST bags whose sizes add up to exactly N (larger packs preferred on a tie);
 *   3. otherwise nothing (all-or-nothing: the line waits in "Attente colis" and never hoards part of the bags).
 */

export type BagSupply = {
  /** Opaque key of the bag format (template id). */
  key: string
  /** Units of the product in one bag (1 = Unité, N = Pack ×N). */
  size: number
  /** Free bags of that format. */
  free: number
}

export type BagPick = { key: string; size: number; count: number }

/** Largest N the exhaustive search handles; bigger lines wait for a dedicated format. */
const MAX_UNITS = 200

/**
 * Best exact cover of `units` with the free bags, or null. Deterministic: fewest bags, then the most bags of the
 * largest sizes.
 */
export function planBags(units: number, supply: BagSupply[]): BagPick[] | null {
  const n = Math.trunc(units)
  if (!Number.isFinite(n) || n <= 0 || n > MAX_UNITS) return null
  const formats = supply
    .filter((s) => s.size >= 1 && s.free > 0 && Number.isInteger(s.size))
    .sort((a, b) => b.size - a.size || (a.key < b.key ? -1 : 1))
  if (!formats.length) return null

  // 1. One bag of exactly the line's size.
  const exact = formats.find((f) => f.size === n)
  if (exact) return [{ key: exact.key, size: exact.size, count: 1 }]

  // 2. Fewest bags (ties → larger packs first): depth-first over formats by descending size.
  let best: { bags: number; counts: number[] } | null = null
  const counts = new Array<number>(formats.length).fill(0)
  const better = (bags: number, cand: number[]) => {
    if (!best) return true
    if (bags !== best.bags) return bags < best.bags
    for (let i = 0; i < cand.length; i++) if (cand[i] !== best.counts[i]) return cand[i]! > best.counts[i]!
    return false
  }
  const search = (i: number, remaining: number, bags: number) => {
    if (best && bags > best.bags) return
    if (remaining === 0) {
      if (better(bags, counts)) best = { bags, counts: [...counts] }
      return
    }
    if (i >= formats.length) return
    const f = formats[i]!
    const most = Math.min(f.free, Math.floor(remaining / f.size))
    for (let c = most; c >= 0; c--) {
      counts[i] = c
      search(i + 1, remaining - c * f.size, bags + c)
    }
    counts[i] = 0
  }
  search(0, n, 0)
  const found = best as { bags: number; counts: number[] } | null
  if (!found) return null
  return formats
    .map((f, i) => ({ key: f.key, size: f.size, count: found.counts[i]! }))
    .filter((p) => p.count > 0)
}

/**
 * « Colis à préparer »: how many of the waiting bags of ONE product its loose units can still make, largest format
 * first, never more than the bags waited for. Returns bags per format key (0 when none).
 */
export function planWaitingBags(
  looseUnits: number,
  waiting: Array<{ key: string; size: number; bags: number }>,
): Map<string, number> {
  const plan = new Map<string, number>()
  let remaining = Math.max(0, Math.trunc(looseUnits) || 0)
  for (const w of [...waiting].sort((a, b) => b.size - a.size || (a.key < b.key ? -1 : 1))) {
    const size = Math.max(1, Math.trunc(w.size))
    const bags = Math.min(Math.max(0, w.bags), Math.floor(remaining / size))
    plan.set(w.key, (plan.get(w.key) ?? 0) + bags)
    remaining -= bags * size
  }
  return plan
}
