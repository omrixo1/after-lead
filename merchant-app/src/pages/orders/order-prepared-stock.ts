// i18n-ignore-file — prepared colis / shelf units math only.

export type PreparedStockCounts = {
  parcelReady: number
  parcelNeed: number
  unitsInStock: number
}

/** Looser than StockLinePreview so the drawer’s slim StockLine also works. */
export type PreparedStockLineLike = {
  mappingStatus?: 'MAPPED' | 'UNMAPPED' | 'UNKNOWN' | string | null
  tone?: 'green' | 'orange' | 'red' | string | null
  available?: number | null
  need?: number | null
  shelfAvailable?: number | null
}

function isMapped(line: PreparedStockLineLike): boolean {
  return !line.mappingStatus || line.mappingStatus === 'MAPPED'
}

function lineNeed(line: PreparedStockLineLike, fallback = 1): number {
  const n = line.need != null && Number.isFinite(line.need) ? Math.trunc(line.need) : fallback
  return Math.max(1, n)
}

function parcelReadyForLine(line: PreparedStockLineLike): number {
  if (!isMapped(line)) return 0
  const need = lineNeed(line)
  if (line.available != null && Number.isFinite(line.available)) {
    return Math.min(need, Math.max(0, Math.trunc(line.available)))
  }
  return line.tone === 'green' ? need : 0
}

/** Per product line — same rules as the order banner aggregate. */
export function preparedStockForLine(
  line: PreparedStockLineLike | undefined | null,
  parcelOnly: boolean,
  opts?: { needFallback?: number },
): PreparedStockCounts | null {
  if (!line) return null
  if (parcelOnly) {
    if (!isMapped(line)) return null
    const parcelNeed = lineNeed(line, opts?.needFallback ?? 1)
    return {
      parcelReady: parcelReadyForLine(line),
      parcelNeed,
      unitsInStock: Math.max(0, Math.trunc(line.shelfAvailable ?? 0)),
    }
  }
  return {
    parcelReady: 0,
    parcelNeed: 0,
    unitsInStock: Math.max(0, Math.trunc(line.available ?? line.shelfAvailable ?? 0)),
  }
}

/** Order-level summary for the drawer banner (and totals). */
export function summarizePreparedStock(
  stockLines: PreparedStockLineLike[] | undefined | null,
  opts: { parcelOnly: boolean; parcelWaitQty?: number },
): PreparedStockCounts {
  const lines = stockLines ?? []
  if (opts.parcelOnly) {
    const mapped = lines.filter(isMapped)
    let unitsInStock = 0
    let parcelReady = 0
    let lineNeed = 0
    for (const line of mapped) {
      const row = preparedStockForLine(line, true)
      if (!row) continue
      parcelReady += row.parcelReady
      lineNeed += row.parcelNeed
      unitsInStock += row.unitsInStock
    }
    const waitQty = Math.max(0, Math.trunc(opts.parcelWaitQty ?? 0))
    // Still waiting: need = remaining bags from parcelWaitJson. Free bags elsewhere must
    // not count as « ready » for this order (that was the false « 3 / 3 colis prêt » bug).
    if (waitQty > 0) {
      return { parcelReady: 0, parcelNeed: waitQty, unitsInStock }
    }
    return {
      parcelReady,
      parcelNeed: Math.max(lineNeed, mapped.length, 1),
      unitsInStock,
    }
  }
  const unitsInStock = lines.reduce((s, l) => s + Math.max(0, Math.trunc(l.available ?? 0)), 0)
  return { parcelReady: 0, parcelNeed: 0, unitsInStock }
}
