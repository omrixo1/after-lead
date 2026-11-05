import type { WarehouseZoneType } from '@prisma/client'

import {
  applyNamingRule,
  cellKey,
  locationBarcodeFromCode,
  zoneLetter,
} from './warehouse-layout-naming'
import {
  DEFAULT_LAYOUT_NAMING_RULE,
  isStorageElementKind,
  type GeneratedLocationSpec,
  type LayoutElementDto,
  type LayoutRackConfig,
  type LayoutSnapshot,
} from './warehouse-layout.types'

function readRackConfig(raw: LayoutElementDto['config']): LayoutRackConfig | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const aisle = typeof o.aisle === 'string' ? o.aisle.trim() : ''
  const bayCount = Math.round(Number(o.bayCount))
  const levelCount = Math.round(Number(o.levelCount))
  const positionsPerLevel = Math.round(Number(o.positionsPerLevel ?? 1))
  if (!aisle || bayCount < 1 || levelCount < 1 || positionsPerLevel < 1) return null
  if (bayCount > 80 || levelCount > 20 || positionsPerLevel > 20) return null
  return {
    aisle,
    bayCount,
    levelCount,
    positionsPerLevel,
    levelHeightsM: Array.isArray(o.levelHeightsM)
      ? o.levelHeightsM.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0)
      : undefined,
    maxWeightKg: o.maxWeightKg == null ? null : Number(o.maxWeightKg),
    maxVolumeL: o.maxVolumeL == null ? null : Number(o.maxVolumeL),
    pickable: o.pickable !== false,
    isReserve: o.isReserve === true,
    temperature:
      o.temperature === 'CHILLED' || o.temperature === 'FROZEN' || o.temperature === 'AMBIENT'
        ? o.temperature
        : null,
    hazardFlags: Array.isArray(o.hazardFlags)
      ? o.hazardFlags.filter((x): x is string => typeof x === 'string')
      : [],
  }
}

/** Floor/bulk: single location (bay=1, level=1, position=1) unless config expands. */
function floorBulkConfig(el: LayoutElementDto): LayoutRackConfig | null {
  const base = readRackConfig(el.config)
  if (base) return base
  const aisle =
    typeof el.config === 'object' && el.config && 'aisle' in el.config
      ? String((el.config as { aisle?: unknown }).aisle ?? '').trim()
      : (el.name ?? 'BULK').trim().slice(0, 8)
  if (!aisle) return null
  return {
    aisle,
    bayCount: 1,
    levelCount: 1,
    positionsPerLevel: 1,
    pickable: true,
    isReserve: false,
  }
}

/**
 * Expand storage elements into WarehouseLocation specs (no DB writes).
 * Preserves `locationMap` ids for renames.
 */
export function generateLocationsFromSnapshot(
  snapshot: LayoutSnapshot,
  namingRule: string = DEFAULT_LAYOUT_NAMING_RULE,
): { generated: GeneratedLocationSpec[]; errors: Array<{ elementClientKey: string; message: string }> } {
  const rule = (namingRule || DEFAULT_LAYOUT_NAMING_RULE).trim() || DEFAULT_LAYOUT_NAMING_RULE
  const generated: GeneratedLocationSpec[] = []
  const errors: Array<{ elementClientKey: string; message: string }> = []

  for (const el of snapshot.elements ?? []) {
    if (!isStorageElementKind(el.kind)) continue
    const zoneType = (el.zoneType ?? 'STORAGE') as WarehouseZoneType
    const cfg =
      el.kind === 'FLOOR_BULK' ? floorBulkConfig(el) : readRackConfig(el.config)
    if (!cfg) {
      errors.push({
        elementClientKey: el.clientKey,
        message: `Invalid rack config on « ${el.name ?? el.clientKey} » (aisle, bays, levels required)`,
      })
      continue
    }
    const zLetter = zoneLetter(zoneType, el.name)
    const locationMap =
      el.locationMap && typeof el.locationMap === 'object' ? el.locationMap : {}

    for (let bay = 1; bay <= cfg.bayCount; bay++) {
      for (let level = 1; level <= cfg.levelCount; level++) {
        for (let position = 1; position <= cfg.positionsPerLevel; position++) {
          const key = cellKey(bay, level, position)
          const code = applyNamingRule(rule, {
            zone: zLetter,
            aisle: cfg.aisle,
            bay,
            level,
            position,
          })
          generated.push({
            cellKey: key,
            code,
            barcode: locationBarcodeFromCode(code),
            elementClientKey: el.clientKey,
            zoneType,
            aisle: cfg.aisle.trim().toUpperCase(),
            bay,
            level,
            position,
            pickable: cfg.isReserve ? false : cfg.pickable !== false,
            isReserve: cfg.isReserve === true,
            maxWeightKg: cfg.maxWeightKg,
            maxVolumeL: cfg.maxVolumeL,
            existingLocationId:
              typeof locationMap[key] === 'string' ? locationMap[key] : undefined,
          })
        }
      }
    }
  }

  return { generated, errors }
}
