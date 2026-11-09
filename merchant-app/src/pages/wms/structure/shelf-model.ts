import { structureZoneKey, type StructureBinFill, type WarehouseRackType } from '@afterlead/shared'

import type {
  AisleUsage,
  StructureAisle,
  StructureArea,
  StructureRack,
  WarehouseStructure,
} from '@/lib/wms-structure-api'

/** Place colours shared by cards, wizard, Locations and the place drawer. */
export const FILL_BOX: Record<StructureBinFill, string> = {
  empty: 'bg-white ring-1 ring-inset ring-neutral-300 dark:bg-white/[0.04] dark:ring-white/20',
  partial: 'bg-emerald-400 dark:bg-emerald-500',
  full: 'bg-amber-400 dark:bg-amber-500',
  over: 'bg-rose-500',
}

/** Keeps the fill colour on hover when the place is a design-system Button. */
export const FILL_BOX_HOVER: Record<StructureBinFill, string> = {
  empty: 'hover:bg-white dark:hover:bg-white/[0.08]',
  partial: 'hover:bg-emerald-400 dark:hover:bg-emerald-500',
  full: 'hover:bg-amber-400 dark:hover:bg-amber-500',
  over: 'hover:bg-rose-500',
}

export type ShelfBinView = { id: string; fill: StructureBinFill; title?: string }
/** `levels[0]` is level 1 (bottom). */
export type ShelfUnitView = { id: string; type: WarehouseRackType; levels: ShelfBinView[][] }

export function rackToView(rack: StructureRack): ShelfUnitView {
  return {
    id: String(rack.rackNo),
    type: rack.rackType,
    levels: [...rack.levels]
      .sort((a, b) => a.levelNo - b.levelNo)
      .map((l) => [...l.bins].sort((a, b) => a.binNo - b.binNo).map((b) => ({ id: b.locationId, fill: b.fill }))),
  }
}

export function aisleToViews(aisle: StructureAisle): ShelfUnitView[] {
  return [...aisle.racks].sort((a, b) => a.rackNo - b.rackNo).map(rackToView)
}

export function nextFreeAisle(used: string[]) {
  for (const l of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') if (!used.includes(l)) return l
  return 'AA'
}

/** Existing zone whose name matches `name` ignoring case, accents and spacing. */
export function matchZone(areas: StructureArea[], name: string): StructureArea | null {
  const key = structureZoneKey(name)
  if (!key) return null
  return areas.find((a) => structureZoneKey(a.name) === key) ?? null
}

/** Aisles taken by shelves or by old codes (A-A-01-A-1) that point to them. */
export function usedAisleMap(structure: WarehouseStructure): Map<string, AisleUsage> {
  const map = new Map<string, AisleUsage>()
  for (const u of structure.aisleUsage ?? []) map.set(u.aisle, u)
  for (const a of structure.aisles) if (!map.has(a)) map.set(a, { aisle: a, places: 0, unorganized: 0 })
  return map
}

function mostCommon<T>(values: T[], fallback: T): T {
  const counts = new Map<T, number>()
  let best = fallback
  let bestCount = 0
  for (const v of values) {
    const c = (counts.get(v) ?? 0) + 1
    counts.set(v, c)
    if (c > bestCount) {
      best = v
      bestCount = c
    }
  }
  return best
}

export type AisleExtendDefaults = {
  aisle: string
  areaId: string | null
  zoneName: string | null
  rackType: WarehouseRackType
  units: number
  lastRack: number
  levels: number
  places: number
}

/** Shape of an existing aisle, so "Extend aisle A" continues it (05, 06… same levels / places). */
export function aisleExtendDefaults(structure: WarehouseStructure, aisle: string): AisleExtendDefaults | null {
  for (const z of structure.zones) {
    const a = z.aisles.find((x) => x.aisle === aisle)
    if (!a || !a.racks.length) continue
    const lastRack = a.racks.reduce((m, r) => Math.max(m, r.rackNo), 0)
    return {
      aisle,
      areaId: z.areaId,
      zoneName: z.name,
      rackType: mostCommon<WarehouseRackType>(
        a.racks.map((r) => r.rackType),
        'SHELVING',
      ),
      units: a.racks.length,
      lastRack,
      levels: mostCommon(
        a.racks.map((r) => r.levels.length),
        1,
      ),
      places: mostCommon(
        a.racks.flatMap((r) => r.levels.map((l) => l.bins.length)),
        1,
      ),
    }
  }
  return null
}
