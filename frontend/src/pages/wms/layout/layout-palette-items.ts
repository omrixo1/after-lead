import type { LayoutElementKind } from '@afterlead/shared'
import { LAYOUT_STORAGE_KINDS, LAYOUT_STRUCTURE_KINDS } from '@afterlead/shared'

export const ZONE_TYPES = [
  'RECEIVING',
  'QUALITY_CHECK',
  'STORAGE',
  'PICKING',
  'PACKING',
  'SHIPPING',
  'RETURNS_QC',
  'QUARANTINE',
] as const

export type PaletteItem = {
  kind: LayoutElementKind
  zoneType?: string
  label: string
  description: string
  group: 'structure' | 'zones' | 'storage'
  defaultW: number
  defaultH: number
}

const STRUCTURE_META: Record<string, { label: string; description: string; w: number; h: number }> = {
  WALL: { label: 'Wall', description: 'Outer or partition wall segment', w: 4, h: 0.3 },
  DOOR: { label: 'Door', description: 'Passage / dock door', w: 1.2, h: 0.4 },
  COLUMN: { label: 'Column', description: 'Structural column', w: 0.6, h: 0.6 },
  NO_GO: { label: 'No-go', description: 'Blocked / keep-out area', w: 2, h: 2 },
}

const ZONE_META: Record<string, { label: string; description: string }> = {
  RECEIVING: { label: 'Receiving', description: 'Inbound dock & staging' },
  QUALITY_CHECK: { label: 'QC', description: 'Quality inspection' },
  STORAGE: { label: 'Storage', description: 'General storage zone' },
  PICKING: { label: 'Picking', description: 'Forward pick area' },
  PACKING: { label: 'Packing', description: 'Pack stations' },
  SHIPPING: { label: 'Shipping', description: 'Outbound staging' },
  RETURNS_QC: { label: 'Returns', description: 'Returns QC' },
  QUARANTINE: { label: 'Quarantine', description: 'Hold / blocked stock' },
}

const STORAGE_META: Record<string, { label: string; description: string; w: number; h: number }> = {
  RACK: { label: 'Rack', description: 'Selective rack with bays & levels', w: 5, h: 0.9 },
  PALLET_RACK: { label: 'Pallet', description: 'Pallet racking', w: 5.5, h: 1.1 },
  FLOOR_BULK: { label: 'Bulk', description: 'Floor bulk / block stack', w: 3, h: 3 },
  BIN_WALL: { label: 'Bin wall', description: 'Small-parts bin wall', w: 3, h: 0.6 },
}

export function buildPaletteItems(): PaletteItem[] {
  return [
    ...LAYOUT_STRUCTURE_KINDS.map((kind) => {
      const m = STRUCTURE_META[kind]!
      return {
        kind,
        label: m.label,
        description: m.description,
        group: 'structure' as const,
        defaultW: m.w,
        defaultH: m.h,
      }
    }),
    ...ZONE_TYPES.map((zoneType) => {
      const m = ZONE_META[zoneType]!
      return {
        kind: 'ZONE' as const,
        zoneType,
        label: m.label,
        description: m.description,
        group: 'zones' as const,
        defaultW: 4,
        defaultH: 3,
      }
    }),
    ...LAYOUT_STORAGE_KINDS.map((kind) => {
      const m = STORAGE_META[kind]!
      return {
        kind,
        label: m.label,
        description: m.description,
        group: 'storage' as const,
        defaultW: m.w,
        defaultH: m.h,
      }
    }),
  ]
}

export function namingExample(rule: string): string {
  return rule
    .replace(/\{aisle\}/gi, 'A')
    .replace(/\{bay\}/gi, '01')
    .replace(/\{level\}/gi, '1')
    .replace(/\{pos\}/gi, '1')
    .replace(/\{zone\}/gi, 'ST')
}
