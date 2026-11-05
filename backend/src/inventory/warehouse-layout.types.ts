import type { WarehouseLayoutElementKind, WarehouseZoneType } from '@prisma/client'

/** Default naming tokens → e.g. A-01-03-B-2 */
export const DEFAULT_LAYOUT_NAMING_RULE = '{zone}-{aisle}-{bay}-{level}-{position}'

export const STORAGE_ELEMENT_KINDS = [
  'RACK',
  'PALLET_RACK',
  'FLOOR_BULK',
  'BIN_WALL',
] as const satisfies readonly WarehouseLayoutElementKind[]

export type StorageElementKind = (typeof STORAGE_ELEMENT_KINDS)[number]

export function isStorageElementKind(kind: string): kind is StorageElementKind {
  return (STORAGE_ELEMENT_KINDS as readonly string[]).includes(kind)
}

/**
 * Storage-only designer: no operational zones required to publish.
 * WarehouseZoneType enum values stay in the DB for existing location rows.
 */
export const REQUIRED_LAYOUT_ZONE_TYPES: WarehouseZoneType[] = []

/** DOOR + config.role — origin for putaway suggestions and pick paths. */
export const LAYOUT_ENTRANCE_ROLE = 'ENTRANCE' as const

export function isLayoutEntranceMarker(el: {
  kind: string
  config?: Record<string, unknown> | null
}): boolean {
  const cfg = (el.config ?? {}) as Record<string, unknown>
  return el.kind === 'DOOR' && cfg.role === LAYOUT_ENTRANCE_ROLE
}

/** Letter used in {zone} token when generating codes. */
export const ZONE_CODE_LETTER: Partial<Record<WarehouseZoneType, string>> = {
  RECEIVING: 'R',
  QUALITY_CHECK: 'Q',
  STORAGE: 'A',
  PICKING: 'P',
  PACKING: 'K',
  SHIPPING: 'S',
  RETURNS_QC: 'T',
  QUARANTINE: 'X',
  STAGING: 'G',
  SCRAP: 'Z',
}

export type LayoutRackConfig = {
  aisle: string
  bayCount: number
  levelCount: number
  positionsPerLevel: number
  /** Optional per-level height in meters (length = levelCount). */
  levelHeightsM?: number[]
  maxWeightKg?: number | null
  maxVolumeL?: number | null
  pickable?: boolean
  isReserve?: boolean
  temperature?: 'AMBIENT' | 'CHILLED' | 'FROZEN' | null
  hazardFlags?: string[]
}

export type LayoutPoint = { x: number; y: number }

export type LayoutElementDto = {
  clientKey: string
  kind: WarehouseLayoutElementKind
  zoneType?: WarehouseZoneType | null
  name?: string | null
  x: number
  y: number
  width: number
  height: number
  rotationDeg?: number
  zIndex?: number
  /** Closed polygon in meters (zones / freeform). AABB mirrors bounds. */
  points?: LayoutPoint[] | null
  config?: LayoutRackConfig | Record<string, unknown>
  /** Existing location links after a previous publish (preserved on rename). */
  locationMap?: Record<string, string> | null
}

export type LayoutSnapshot = {
  elements: LayoutElementDto[]
  meta?: {
    room?: { points: LayoutPoint[] }
    floorPlan?: Record<string, unknown> | null
    template?: string
    [key: string]: unknown
  }
}

export type GeneratedLocationSpec = {
  /** Stable cell key within the element: `{bay}-{level}-{position}` */
  cellKey: string
  code: string
  barcode: string
  elementClientKey: string
  zoneType: WarehouseZoneType
  aisle: string
  bay: number
  level: number
  position: number
  pickable: boolean
  isReserve: boolean
  maxWeightKg?: number | null
  maxVolumeL?: number | null
  /** Existing WarehouseLocation.id when remapping a rename. */
  existingLocationId?: string
}

export type LayoutValidationIssue = {
  code:
    | 'OVERLAP'
    | 'STORAGE_OUTSIDE_ZONE'
    | 'DUPLICATE_CODE'
    | 'MISSING_ZONE'
    | 'MISSING_ENTRANCE'
    | 'INVALID_GEOMETRY'
    | 'INVALID_RACK_CONFIG'
    | 'EMPTY_AISLE'
    | 'OUTSIDE_ROOM'
    | 'ZONE_OUTSIDE_ROOM'
    | 'DOOR_NOT_ON_WALL'
    | 'OVERLAP_STRUCTURE'
  message: string
  elementClientKey?: string
  details?: Record<string, unknown>
}

export type LayoutValidationResult = {
  ok: boolean
  issues: LayoutValidationIssue[]
  generated: GeneratedLocationSpec[]
}
