import type { WarehouseRackType } from '@afterlead/shared'

import type { MessageKey } from '@/lib/i18n'
import type { AreaFlags } from '@/lib/wms-structure-api'

export type StoragePreset = {
  units: number
  levels: number
  places: number
  /** Floor areas have exactly one level. */
  fixedLevels?: boolean
  flags: AreaFlags
  /** Suggested zone name when the type implies an area flag. */
  zone?: MessageKey
}

export const STORAGE_PRESETS: Record<WarehouseRackType, StoragePreset> = {
  SHELVING: { units: 4, levels: 4, places: 4, flags: {} },
  PALLET_RACK: { units: 3, levels: 3, places: 2, flags: {} },
  FLOOR_AREA: { units: 4, levels: 1, places: 1, fixedLevels: true, flags: {} },
  BIN_WALL: { units: 2, levels: 6, places: 8, flags: {} },
  CLOTHING_RAIL: { units: 4, levels: 1, places: 10, flags: {} },
  DRAWER_CABINET: { units: 2, levels: 5, places: 3, flags: {} },
  COLD_STORAGE: {
    units: 2,
    levels: 4,
    places: 3,
    flags: { temperatureControlled: true },
    zone: 'wms.shelves.type.COLD_STORAGE.zone',
  },
  SECURE_CAGE: { units: 1, levels: 4, places: 3, flags: { secure: true }, zone: 'wms.shelves.type.SECURE_CAGE.zone' },
  RETURNS_AREA: {
    units: 2,
    levels: 3,
    places: 4,
    flags: { returnsArea: true },
    zone: 'wms.shelves.type.RETURNS_AREA.zone',
  },
  CUSTOM: { units: 2, levels: 3, places: 3, flags: {} },
}

export const AREA_FLAG_KEYS = ['temperatureControlled', 'secure', 'returnsArea'] as const
export type AreaFlagKey = (typeof AREA_FLAG_KEYS)[number]

export const QUICK_COUNTS = [1, 2, 4, 6, 8, 10] as const

/** Noun used by the size counters ("4 portants", "2 armoires"). */
export const UNITS_LABEL: Record<WarehouseRackType, MessageKey> = {
  SHELVING: 'wms.shelves.type.SHELVING.units',
  PALLET_RACK: 'wms.shelves.type.PALLET_RACK.units',
  FLOOR_AREA: 'wms.shelves.type.FLOOR_AREA.units',
  BIN_WALL: 'wms.shelves.type.BIN_WALL.units',
  CLOTHING_RAIL: 'wms.shelves.type.CLOTHING_RAIL.units',
  DRAWER_CABINET: 'wms.shelves.type.DRAWER_CABINET.units',
  COLD_STORAGE: 'wms.shelves.type.COLD_STORAGE.units',
  SECURE_CAGE: 'wms.shelves.type.SECURE_CAGE.units',
  RETURNS_AREA: 'wms.shelves.type.RETURNS_AREA.units',
  CUSTOM: 'wms.shelves.type.CUSTOM.units',
}

export function levelsLabel(type: WarehouseRackType): MessageKey {
  if (type === 'DRAWER_CABINET') return 'wms.shelves.wiz.size.levels.drawers'
  if (type === 'CLOTHING_RAIL') return 'wms.shelves.wiz.size.levels.rails'
  return 'wms.shelves.wiz.size.levels'
}

export function placesLabel(type: WarehouseRackType): MessageKey {
  if (type === 'DRAWER_CABINET') return 'wms.shelves.wiz.size.places.drawers'
  if (type === 'CLOTHING_RAIL') return 'wms.shelves.wiz.size.places.rails'
  if (type === 'FLOOR_AREA') return 'wms.shelves.wiz.size.places.floor'
  return 'wms.shelves.wiz.size.places'
}

export type AisleMode = 'letters' | 'numbers' | 'custom'
export const AISLE_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
export const AISLE_NUMBERS = Array.from({ length: 30 }, (_, i) => String(i + 1))

export function aisleModeOf(aisle: string): AisleMode {
  if (/^[A-Z]$/.test(aisle)) return 'letters'
  if (/^\d{1,2}$/.test(aisle) && Number(aisle) >= 1 && Number(aisle) <= AISLE_NUMBERS.length) return 'numbers'
  return 'custom'
}

export function firstFreeAisle(mode: AisleMode, used: ReadonlySet<string>): string {
  const pool = mode === 'numbers' ? AISLE_NUMBERS : AISLE_LETTERS
  return pool.find((a) => !used.has(a)) ?? pool[0]!
}
