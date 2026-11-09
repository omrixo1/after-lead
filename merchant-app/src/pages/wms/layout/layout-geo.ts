import {
  edgeLength,
  elementPolygon,
  insertVertexOnEdge,
  pointsBounds,
  polygonAreaM2,
  rectToPoints,
  setEdgeLength,
  snapPointToAngle,
  type LayoutElementDto,
  type LayoutPoint,
  type LayoutSnapshotMeta,
  ROOM_STARTERS,
} from '@afterlead/shared'

export type { LayoutPoint }
export { ROOM_STARTERS, edgeLength, elementPolygon, polygonAreaM2, setEdgeLength, insertVertexOnEdge }

export function syncElementBounds(el: LayoutElementDto): LayoutElementDto {
  if (el.points && el.points.length >= 3) {
    const b = pointsBounds(el.points)
    return { ...el, x: b.x, y: b.y, width: Math.max(0.25, b.width), height: Math.max(0.25, b.height) }
  }
  return el
}

export function ensureZonePoints(el: LayoutElementDto): LayoutElementDto {
  if (el.kind !== 'ZONE') return el
  if (el.points && el.points.length >= 3) return syncElementBounds(el)
  return syncElementBounds({
    ...el,
    points: rectToPoints(el.x, el.y, el.width, el.height),
  })
}

export function defaultRoomPoints(widthM: number, heightM: number): LayoutPoint[] {
  return rectToPoints(0, 0, widthM, heightM)
}

export function roomFromMeta(
  meta: LayoutSnapshotMeta | undefined,
  widthM: number,
  heightM: number,
): LayoutPoint[] {
  const pts = meta?.room?.points
  if (pts && pts.length >= 3) return pts
  return defaultRoomPoints(widthM, heightM)
}

export function withRoomMeta(
  meta: LayoutSnapshotMeta | undefined,
  points: LayoutPoint[],
): LayoutSnapshotMeta {
  return { ...(meta ?? {}), room: { points } }
}

export function flatPoints(points: LayoutPoint[], pxPerM: number): number[] {
  return points.flatMap((p) => [p.x * pxPerM, p.y * pxPerM])
}

export function dragVertex(
  points: LayoutPoint[],
  index: number,
  next: LayoutPoint,
  opts: { freeAngle: boolean; snapStep?: number },
): LayoutPoint[] {
  const out = points.map((p) => ({ ...p }))
  const prev = out[(index - 1 + out.length) % out.length]!
  out[index] = snapPointToAngle(prev, next, opts.snapStep ?? 15, opts.freeAngle)
  return out
}

export function midEdgeLabel(a: LayoutPoint, b: LayoutPoint): { x: number; y: number; len: number } {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    len: edgeLength(a, b),
  }
}

export function snapRotation(deg: number, step = 15, free = false): number {
  if (free) return deg
  return Math.round(deg / step) * step
}
