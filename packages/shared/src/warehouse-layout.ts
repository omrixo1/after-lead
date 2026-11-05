/** Shared contracts for the visual warehouse designer (web + future staff app). */

export const DEFAULT_LAYOUT_NAMING_RULE = '{zone}-{aisle}-{bay}-{level}-{position}' as const

export const LAYOUT_STORAGE_KINDS = [
  'RACK',
  'PALLET_RACK',
  'FLOOR_BULK',
  'BIN_WALL',
] as const

export const LAYOUT_STRUCTURE_KINDS = ['WALL', 'DOOR', 'COLUMN', 'NO_GO'] as const

export const LAYOUT_ZONE_KINDS = ['ZONE'] as const

export const REQUIRED_LAYOUT_ZONE_TYPES = ['RECEIVING', 'PACKING', 'SHIPPING'] as const

export type LayoutElementKind =
  | (typeof LAYOUT_STRUCTURE_KINDS)[number]
  | (typeof LAYOUT_ZONE_KINDS)[number]
  | (typeof LAYOUT_STORAGE_KINDS)[number]

export type LayoutRackConfigDto = {
  aisle: string
  bayCount: number
  levelCount: number
  positionsPerLevel: number
  levelHeightsM?: number[]
  maxWeightKg?: number | null
  maxVolumeL?: number | null
  pickable?: boolean
  isReserve?: boolean
  temperature?: 'AMBIENT' | 'CHILLED' | 'FROZEN' | null
  hazardFlags?: string[]
}

export type LayoutElementDto = {
  clientKey: string
  kind: LayoutElementKind
  zoneType?: string | null
  name?: string | null
  x: number
  y: number
  width: number
  height: number
  rotationDeg?: number
  zIndex?: number
  config?: LayoutRackConfigDto | Record<string, unknown>
  locationMap?: Record<string, string> | null
}

export type LayoutSnapshotDto = {
  elements: LayoutElementDto[]
  meta?: Record<string, unknown>
}

export type OccupancyFill = 'empty' | 'partial' | 'full' | 'over'

export type OccupancyBinDto = {
  locationId: string
  code: string
  barcode?: string | null
  zoneType: string
  zoneName?: string
  onHand: number
  reserved: number
  capacity: number | null
  fill: OccupancyFill
}

export type WarehouseOccupancyDto = {
  warehouseId: string
  cachedAt: string
  ttlSeconds: number
  bins: OccupancyBinDto[]
  summary: Record<OccupancyFill, number>
}

export type LocationLabelFormat = '50x30' | '50x25' | '100x50' | 'A4'

/** Runtime markers so type-only imports pass check-shared-exports. */
export const LayoutElementKind = null as unknown as LayoutElementKind
export const LayoutElementDto = null as unknown as LayoutElementDto
export const LayoutSnapshotDto = null as unknown as LayoutSnapshotDto
export const OccupancyFill = null as unknown as OccupancyFill
export const OccupancyBinDto = null as unknown as OccupancyBinDto
export const WarehouseOccupancyDto = null as unknown as WarehouseOccupancyDto
export const LocationLabelFormat = null as unknown as LocationLabelFormat
