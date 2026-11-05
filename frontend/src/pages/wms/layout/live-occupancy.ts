import type { OccupancyBin } from '@/lib/warehouse-layout-api'

export const OCCUPANCY_FILL_COLOR: Record<OccupancyBin['fill'], string> = {
  empty: 'rgba(148, 163, 184, 0.35)',
  partial: 'rgba(56, 189, 248, 0.55)',
  full: 'rgba(34, 197, 94, 0.55)',
  over: 'rgba(239, 68, 68, 0.65)',
}

export function occupancyByLocation(bins: OccupancyBin[]) {
  return new Map(bins.map((b) => [b.locationId, b]))
}

/** Average fill for an element that maps to many bins. */
export function elementFill(
  locationMap: Record<string, string> | null | undefined,
  byLoc: Map<string, OccupancyBin>,
): OccupancyBin['fill'] | null {
  if (!locationMap) return null
  const fills = Object.values(locationMap)
    .map((id) => byLoc.get(id)?.fill)
    .filter(Boolean) as OccupancyBin['fill'][]
  if (!fills.length) return null
  if (fills.includes('over')) return 'over'
  if (fills.every((f) => f === 'empty')) return 'empty'
  if (fills.every((f) => f === 'full' || f === 'over')) return 'full'
  return 'partial'
}
