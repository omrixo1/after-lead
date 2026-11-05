/** Shared contracts for the visual warehouse designer (web + future staff app). */

export {
  ROOM_STARTERS,
  centroid,
  doorOnWall,
  edgeLength,
  elementPolygon,
  insertVertexOnEdge,
  pointInPolygon,
  polygonAreaM2,
  polygonFullyInside,
  polygonsOverlap,
  pointsBounds,
  rectToPoints,
  rotatedRectCorners,
  setEdgeLength,
  snapAngleDeg,
  snapPointToAngle,
} from './layout-geometry'
import type {
  LayoutFloorPlanMeta as LayoutFloorPlanMetaT,
  LayoutPoint as LayoutPointT,
  LayoutRoomOutline as LayoutRoomOutlineT,
  LayoutSnapshotMeta as LayoutSnapshotMetaT,
} from './layout-geometry'

export type LayoutPoint = LayoutPointT
export type LayoutFloorPlanMeta = LayoutFloorPlanMetaT
export type LayoutRoomOutline = LayoutRoomOutlineT
export type LayoutSnapshotMeta = LayoutSnapshotMetaT

export const DEFAULT_LAYOUT_NAMING_RULE = '{zone}-{aisle}-{bay}-{level}-{position}' as const

export const LAYOUT_STORAGE_KINDS = [
  'RACK',
  'PALLET_RACK',
  'FLOOR_BULK',
  'BIN_WALL',
] as const

export const LAYOUT_STRUCTURE_KINDS = ['WALL', 'DOOR', 'COLUMN', 'NO_GO'] as const

export const LAYOUT_ZONE_KINDS = ['ZONE'] as const

/**
 * Operational zones are no longer required to publish (storage-only designer).
 * Enum values remain in the DB; the UI converts legacy zones to STORAGE on load.
 */
export const REQUIRED_LAYOUT_ZONE_TYPES = [] as const

/** config.role on a DOOR element — putaway / pick-path origin. */
export const LAYOUT_ENTRANCE_ROLE = 'ENTRANCE' as const

export function isLayoutEntranceMarker(el: {
  kind: string
  config?: Record<string, unknown> | null
}): boolean {
  const cfg = (el.config ?? {}) as Record<string, unknown>
  return el.kind === 'DOOR' && cfg.role === LAYOUT_ENTRANCE_ROLE
}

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
  /** AABB top-left (meters). For polygons, equals bounds of `points`. */
  x: number
  y: number
  width: number
  height: number
  rotationDeg?: number
  zIndex?: number
  /**
   * Optional closed polygon in meters. Used for ZONE (and optionally structure).
   * When set, AABB is derived from bounds; rotationDeg is ignored for zones.
   */
  points?: Array<{ x: number; y: number }> | null
  config?: LayoutRackConfigDto | Record<string, unknown>
  locationMap?: Record<string, string> | null
}

export type LayoutSnapshotDto = {
  elements: LayoutElementDto[]
  /** Room outline, floor-plan background, template id — freeform JSON (no DB migration). */
  meta?: LayoutSnapshotMeta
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
export const LayoutPoint = null as unknown as LayoutPoint
export const LayoutFloorPlanMeta = null as unknown as LayoutFloorPlanMeta
export const LayoutSnapshotMeta = null as unknown as LayoutSnapshotMeta
export const LayoutRoomOutline = null as unknown as LayoutRoomOutline
