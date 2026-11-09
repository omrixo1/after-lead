import type { StructureBinFill, WarehouseRackType } from '@afterlead/shared'

import type { StructureAisle, StructureRack } from '@/lib/wms-structure-api'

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
