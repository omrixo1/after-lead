/**
 * Detect whether removing / shrinking a rack would touch locations that still have
 * stock, open WMS tasks, or reservations. Pure aggregation over query results.
 */

export type LocationConflictReason =
  | 'STOCK_ON_HAND'
  | 'RESERVED'
  | 'OPEN_PUTAWAY'
  | 'OPEN_PICK'
  | 'OPEN_CYCLE_COUNT'

export type LocationRemovalConflict = {
  locationId: string
  code: string
  reasons: LocationConflictReason[]
  onHand?: number
  reserved?: number
}

export type LocationOccupancyRow = {
  locationId: string
  code: string
  onHand: number
  reserved: number
  openPutawayLines: number
  openPickLines: number
  openCycleCountLines: number
}

export function conflictsForRemoval(
  rows: LocationOccupancyRow[],
): LocationRemovalConflict[] {
  const out: LocationRemovalConflict[] = []
  for (const row of rows) {
    const reasons: LocationConflictReason[] = []
    if (row.onHand > 0) reasons.push('STOCK_ON_HAND')
    if (row.reserved > 0) reasons.push('RESERVED')
    if (row.openPutawayLines > 0) reasons.push('OPEN_PUTAWAY')
    if (row.openPickLines > 0) reasons.push('OPEN_PICK')
    if (row.openCycleCountLines > 0) reasons.push('OPEN_CYCLE_COUNT')
    if (reasons.length) {
      out.push({
        locationId: row.locationId,
        code: row.code,
        reasons,
        onHand: row.onHand,
        reserved: row.reserved,
      })
    }
  }
  return out
}

export function formatRemovalBlockMessage(conflicts: LocationRemovalConflict[]): string {
  if (!conflicts.length) return ''
  const sample = conflicts
    .slice(0, 8)
    .map((c) => `${c.code} (${c.reasons.join(', ')})`)
    .join('; ')
  const more = conflicts.length > 8 ? ` (+${conflicts.length - 8} more)` : ''
  return (
    `Cannot remove or shrink: ${conflicts.length} location(s) still have stock, ` +
    `reservations or open tasks. Move stock first. Examples: ${sample}${more}`
  )
}
