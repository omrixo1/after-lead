import type { WarehouseRackType } from '@afterlead/shared'

import { useI18n, type MessageKey } from '@/lib/i18n'

import type { CodePart } from './code-parts'

export const PART_COLOR: Record<CodePart, string> = {
  zone: 'text-neutral-500 dark:text-neutral-400',
  aisle: 'text-primary',
  rack: 'text-sky-600 dark:text-sky-300',
  level: 'text-violet-600 dark:text-violet-300',
  bin: 'text-emerald-600 dark:text-emerald-300',
}

export const PART_LABEL: Record<CodePart, MessageKey> = {
  zone: 'wms.shelves.part.zone',
  aisle: 'wms.shelves.part.aisle',
  rack: 'wms.shelves.part.rack',
  level: 'wms.shelves.part.level',
  bin: 'wms.shelves.part.bin',
}

/** Storage types whose parts have their own noun ("Portant 2 · Barre 1"); others use PART_LABEL. */
const TYPE_PART_LABEL: Partial<Record<WarehouseRackType, Partial<Record<CodePart, MessageKey>>>> = {
  PALLET_RACK: { rack: 'wms.shelves.part.rack.PALLET_RACK' },
  FLOOR_AREA: { rack: 'wms.shelves.part.rack.FLOOR_AREA' },
  BIN_WALL: { rack: 'wms.shelves.part.rack.BIN_WALL' },
  CLOTHING_RAIL: { rack: 'wms.shelves.part.rack.CLOTHING_RAIL', level: 'wms.shelves.part.level.CLOTHING_RAIL' },
  DRAWER_CABINET: {
    rack: 'wms.shelves.part.rack.DRAWER_CABINET',
    level: 'wms.shelves.part.level.DRAWER_CABINET',
    bin: 'wms.shelves.part.bin.DRAWER_CABINET',
  },
  SECURE_CAGE: { rack: 'wms.shelves.part.rack.SECURE_CAGE' },
  CUSTOM: { rack: 'wms.shelves.part.rack.CUSTOM' },
}

export function partLabel(part: CodePart, rackType?: WarehouseRackType | null): MessageKey {
  return (rackType ? TYPE_PART_LABEL[rackType]?.[part] : undefined) ?? PART_LABEL[part]
}

/** "Allée A · Étagère 1 · Niveau 2 · Emplacement 3" (plain text, for tooltips). */
export function useExplainCode() {
  const { t } = useI18n()
  return (
    p: { aisle?: string | null; rackNo?: number | null; levelNo?: number | null; binNo?: number | null },
    rackType?: WarehouseRackType | null,
  ) =>
    p.aisle && p.rackNo != null
      ? [
          t('wms.shelves.part.aisle', { v: p.aisle }),
          t(partLabel('rack', rackType), { v: p.rackNo }),
          p.levelNo != null ? t(partLabel('level', rackType), { v: p.levelNo }) : null,
          p.binNo != null ? t(partLabel('bin', rackType), { v: p.binNo }) : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : ''
}
