import type { LayoutElementDto, LayoutElementKind } from '@afterlead/shared'
import {
  LAYOUT_ENTRANCE_ROLE,
  LAYOUT_STORAGE_KINDS,
  LAYOUT_STRUCTURE_KINDS,
  isLayoutEntranceMarker,
} from '@afterlead/shared'

import type { MessageKey } from '@/lib/i18n'

/** Only STORAGE is offered in the designer; other WarehouseZoneType values stay in the DB enum. */
export const DESIGNER_ZONE_TYPE = 'STORAGE' as const

/** Operational zone types hidden from the palette (converted to STORAGE on load). */
export const LEGACY_OPERATIONAL_ZONE_TYPES = [
  'RECEIVING',
  'QUALITY_CHECK',
  'PICKING',
  'PACKING',
  'SHIPPING',
  'RETURNS_QC',
  'QUARANTINE',
  'STAGING',
  'SCRAP',
] as const

export type PaletteItem = {
  kind: LayoutElementKind
  zoneType?: string
  labelKey: MessageKey
  descriptionKey: MessageKey
  group: 'structure' | 'zones' | 'storage' | 'flow'
  defaultW: number
  defaultH: number
  /** Entrance / dock point marker (stored as DOOR + config.role). */
  entrance?: boolean
  defaultColor?: string
}

type PaletteMeta = { labelKey: MessageKey; descriptionKey: MessageKey; w: number; h: number }

const STRUCTURE_META: Record<string, PaletteMeta> = {
  WALL: { labelKey: 'wms.layout.name.wall', descriptionKey: 'wms.layout.palette.wallDesc', w: 4, h: 0.3 },
  DOOR: { labelKey: 'wms.layout.name.door', descriptionKey: 'wms.layout.palette.doorDesc', w: 1.2, h: 0.4 },
  COLUMN: { labelKey: 'wms.layout.name.column', descriptionKey: 'wms.layout.palette.columnDesc', w: 0.6, h: 0.6 },
  NO_GO: { labelKey: 'wms.layout.name.noGo', descriptionKey: 'wms.layout.palette.noGoDesc', w: 2, h: 2 },
}

const STORAGE_META: Record<string, PaletteMeta> = {
  RACK: { labelKey: 'wms.layout.tool.rack', descriptionKey: 'wms.layout.palette.rackDesc', w: 5, h: 0.9 },
  PALLET_RACK: { labelKey: 'wms.layout.name.pallet', descriptionKey: 'wms.layout.palette.palletDesc', w: 5.5, h: 1.1 },
  FLOOR_BULK: { labelKey: 'wms.layout.name.bulk', descriptionKey: 'wms.layout.palette.bulkDesc', w: 3, h: 3 },
  BIN_WALL: { labelKey: 'wms.layout.name.binWall', descriptionKey: 'wms.layout.palette.binWallDesc', w: 3, h: 0.6 },
}

export function isEntranceMarker(el: {
  kind: string
  config?: Record<string, unknown> | null
}): boolean {
  return isLayoutEntranceMarker(el)
}

export { LAYOUT_ENTRANCE_ROLE }

export function buildPaletteItems(): PaletteItem[] {
  return [
    ...LAYOUT_STRUCTURE_KINDS.map((kind) => {
      const m = STRUCTURE_META[kind]!
      return {
        kind,
        labelKey: m.labelKey,
        descriptionKey: m.descriptionKey,
        group: 'structure' as const,
        defaultW: m.w,
        defaultH: m.h,
      }
    }),
    {
      kind: 'ZONE' as const,
      zoneType: DESIGNER_ZONE_TYPE,
      labelKey: 'wms.layout.name.storage',
      descriptionKey: 'wms.layout.palette.storageDesc',
      group: 'zones' as const,
      defaultW: 6,
      defaultH: 4,
      defaultColor: 'rgba(16, 185, 129, 0.2)',
    },
    ...LAYOUT_STORAGE_KINDS.map((kind) => {
      const m = STORAGE_META[kind]!
      return {
        kind,
        labelKey: m.labelKey,
        descriptionKey: m.descriptionKey,
        group: 'storage' as const,
        defaultW: m.w,
        defaultH: m.h,
      }
    }),
    {
      kind: 'DOOR' as const,
      labelKey: 'wms.layout.name.entrance',
      descriptionKey: 'wms.layout.palette.entranceDesc',
      group: 'flow' as const,
      defaultW: 0.8,
      defaultH: 0.8,
      entrance: true,
    },
  ]
}

/** Convert legacy operational zones → Storage area; keep names; never touch locations. */
export function normalizeLayoutElementsForDesigner(elements: LayoutElementDto[]): LayoutElementDto[] {
  return elements.map((el) => {
    if (el.kind !== 'ZONE') return el
    const zt = el.zoneType ?? ''
    if (
      zt &&
      zt !== DESIGNER_ZONE_TYPE &&
      (LEGACY_OPERATIONAL_ZONE_TYPES as readonly string[]).includes(zt)
    ) {
      const cfg = { ...(el.config ?? {}) } as Record<string, unknown>
      if (!cfg.color) cfg.color = 'rgba(16, 185, 129, 0.2)'
      if (!cfg.legacyZoneType) cfg.legacyZoneType = zt
      return {
        ...el,
        zoneType: DESIGNER_ZONE_TYPE,
        config: cfg,
      }
    }
    return el
  })
}

export function namingExample(rule: string): string {
  return rule
    .replace(/\{zone\}/gi, 'ST')
    .replace(/\{aisle\}/gi, 'A')
    .replace(/\{bay\}/gi, '01')
    .replace(/\{level\}/gi, '1')
    .replace(/\{position\}/gi, '01')
    .replace(/\{pos\}/gi, '01')
}
