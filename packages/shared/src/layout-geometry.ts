/** Pure geometry helpers for warehouse floor plans (meters). */

export type LayoutPoint = { x: number; y: number }

export type LayoutRoomOutline = {
  /** Closed polygon in meters (top-left origin). Min 3 points. */
  points: LayoutPoint[]
}

export type LayoutFloorPlanMeta = {
  /** data: URL or https URL */
  src: string
  mimeType?: string
  opacity: number
  locked: boolean
  /** Image placement origin on canvas (meters) */
  x: number
  y: number
  /** Meters per image pixel after calibration */
  metersPerPx: number
  naturalWidthPx: number
  naturalHeightPx: number
}

export type LayoutSnapshotMeta = {
  room?: LayoutRoomOutline
  floorPlan?: LayoutFloorPlanMeta | null
  template?: string
  [key: string]: unknown
}

export function rectToPoints(x: number, y: number, w: number, h: number): LayoutPoint[] {
  return [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ]
}

export function pointsBounds(points: LayoutPoint[]): {
  x: number
  y: number
  width: number
  height: number
} {
  if (!points.length) return { x: 0, y: 0, width: 0, height: 0 }
  let minX = points[0]!.x
  let minY = points[0]!.y
  let maxX = minX
  let maxY = minY
  for (const p of points) {
    minX = Math.min(minX, p.x)
    minY = Math.min(minY, p.y)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

export function polygonAreaM2(points: LayoutPoint[]): number {
  if (points.length < 3) return 0
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!
    const b = points[(i + 1) % points.length]!
    sum += a.x * b.y - b.x * a.y
  }
  return Math.abs(sum) / 2
}

export function edgeLength(a: LayoutPoint, b: LayoutPoint): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

export function pointInPolygon(px: number, py: number, points: LayoutPoint[], epsilon = 1e-9): boolean {
  if (points.length < 3) return false
  // Boundary check
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!
    const b = points[(i + 1) % points.length]!
    if (pointOnSegment(px, py, a, b, 0.02)) return true
  }
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i]!.x
    const yi = points[i]!.y
    const xj = points[j]!.x
    const yj = points[j]!.y
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + epsilon) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function pointOnSegment(
  px: number,
  py: number,
  a: LayoutPoint,
  b: LayoutPoint,
  tol: number,
): boolean {
  const d = edgeLength(a, b)
  if (d < 1e-9) return Math.hypot(px - a.x, py - a.y) <= tol
  const t = ((px - a.x) * (b.x - a.x) + (py - a.y) * (b.y - a.y)) / (d * d)
  if (t < -0.01 || t > 1.01) return false
  const qx = a.x + t * (b.x - a.x)
  const qy = a.y + t * (b.y - a.y)
  return Math.hypot(px - qx, py - qy) <= tol
}

/** All corners of an AABB rotated around its center. */
export function rotatedRectCorners(
  x: number,
  y: number,
  w: number,
  h: number,
  rotationDeg = 0,
): LayoutPoint[] {
  const cx = x + w / 2
  const cy = y + h / 2
  const rad = (rotationDeg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const local = [
    { x: -w / 2, y: -h / 2 },
    { x: w / 2, y: -h / 2 },
    { x: w / 2, y: h / 2 },
    { x: -w / 2, y: h / 2 },
  ]
  return local.map((p) => ({
    x: cx + p.x * cos - p.y * sin,
    y: cy + p.x * sin + p.y * cos,
  }))
}

export function elementPolygon(el: {
  x: number
  y: number
  width: number
  height: number
  rotationDeg?: number | null
  points?: LayoutPoint[] | null
}): LayoutPoint[] {
  if (el.points && el.points.length >= 3) return el.points
  return rotatedRectCorners(el.x, el.y, el.width, el.height, el.rotationDeg ?? 0)
}

export function polygonsOverlap(a: LayoutPoint[], b: LayoutPoint[], epsilon = 0.001): boolean {
  if (a.length < 3 || b.length < 3) return false
  // Separating axis theorem for convex; fall back to center-in / edge for concave-ish
  const ba = pointsBounds(a)
  const bb = pointsBounds(b)
  if (
    ba.x + ba.width <= bb.x + epsilon ||
    bb.x + bb.width <= ba.x + epsilon ||
    ba.y + ba.height <= bb.y + epsilon ||
    bb.y + bb.height <= ba.y + epsilon
  ) {
    return false
  }
  const ca = centroid(a)
  const cb = centroid(b)
  if (pointInPolygon(ca.x, ca.y, b) || pointInPolygon(cb.x, cb.y, a)) return true
  for (const p of a) if (pointInPolygon(p.x, p.y, b)) return true
  for (const p of b) if (pointInPolygon(p.x, p.y, a)) return true
  return false
}

export function centroid(points: LayoutPoint[]): LayoutPoint {
  if (!points.length) return { x: 0, y: 0 }
  let x = 0
  let y = 0
  for (const p of points) {
    x += p.x
    y += p.y
  }
  return { x: x / points.length, y: y / points.length }
}

export function polygonFullyInside(inner: LayoutPoint[], outer: LayoutPoint[]): boolean {
  if (inner.length < 1 || outer.length < 3) return false
  return inner.every((p) => pointInPolygon(p.x, p.y, outer))
}

export function snapAngleDeg(deg: number, step = 15): number {
  return Math.round(deg / step) * step
}

/** Snap point B relative to A to nearest angle step (unless free). */
export function snapPointToAngle(
  origin: LayoutPoint,
  target: LayoutPoint,
  stepDeg = 15,
  free = false,
): LayoutPoint {
  if (free) return target
  const dx = target.x - origin.x
  const dy = target.y - origin.y
  const len = Math.hypot(dx, dy)
  if (len < 1e-9) return target
  const ang = (Math.atan2(dy, dx) * 180) / Math.PI
  const snapped = (snapAngleDeg(ang, stepDeg) * Math.PI) / 180
  return {
    x: origin.x + Math.cos(snapped) * len,
    y: origin.y + Math.sin(snapped) * len,
  }
}

export function setEdgeLength(
  points: LayoutPoint[],
  edgeIndex: number,
  lengthM: number,
): LayoutPoint[] {
  if (points.length < 2 || lengthM <= 0) return points
  const next = points.map((p) => ({ ...p }))
  const a = next[edgeIndex]!
  const bi = (edgeIndex + 1) % next.length
  const b = next[bi]!
  const dx = b.x - a.x
  const dy = b.y - a.y
  const cur = Math.hypot(dx, dy)
  if (cur < 1e-9) return next
  const scale = lengthM / cur
  next[bi] = { x: a.x + dx * scale, y: a.y + dy * scale }
  return next
}

export function insertVertexOnEdge(
  points: LayoutPoint[],
  edgeIndex: number,
  at?: LayoutPoint,
): LayoutPoint[] {
  const a = points[edgeIndex]!
  const b = points[(edgeIndex + 1) % points.length]!
  const mid = at ?? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  const next = [...points]
  next.splice(edgeIndex + 1, 0, mid)
  return next
}

/** Starter room polygons (meters). */
export const ROOM_STARTERS: Record<
  'rectangle' | 'l_shape' | 'u_shape' | 'trapezoid' | 'triangle',
  LayoutPoint[]
> = {
  rectangle: rectToPoints(0, 0, 20, 15),
  l_shape: [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 8 },
    { x: 10, y: 8 },
    { x: 10, y: 15 },
    { x: 0, y: 15 },
  ],
  u_shape: [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 15 },
    { x: 15, y: 15 },
    { x: 15, y: 5 },
    { x: 5, y: 5 },
    { x: 5, y: 15 },
    { x: 0, y: 15 },
  ],
  trapezoid: [
    { x: 3, y: 0 },
    { x: 17, y: 0 },
    { x: 20, y: 12 },
    { x: 0, y: 12 },
  ],
  triangle: [
    { x: 10, y: 0 },
    { x: 20, y: 15 },
    { x: 0, y: 15 },
  ],
}

/** Distance from point to segment; returns distance + closest point + t. */
export function distToSegment(
  p: LayoutPoint,
  a: LayoutPoint,
  b: LayoutPoint,
): { dist: number; closest: LayoutPoint; t: number } {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  if (len2 < 1e-12) {
    return { dist: Math.hypot(p.x - a.x, p.y - a.y), closest: { ...a }, t: 0 }
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
  const closest = { x: a.x + t * dx, y: a.y + t * dy }
  return { dist: Math.hypot(p.x - closest.x, p.y - closest.y), t, closest }
}

/** Door center must lie near a room wall edge. */
export function doorOnWall(
  door: { x: number; y: number; width: number; height: number; rotationDeg?: number },
  room: LayoutPoint[],
  maxDistM = 0.35,
): boolean {
  const c = centroid(rotatedRectCorners(door.x, door.y, door.width, door.height, door.rotationDeg ?? 0))
  for (let i = 0; i < room.length; i++) {
    const a = room[i]!
    const b = room[(i + 1) % room.length]!
    if (distToSegment(c, a, b).dist <= maxDistM) return true
  }
  return false
}
