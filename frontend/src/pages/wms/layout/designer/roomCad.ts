import {
  edgeLength,
  insertVertexOnEdge,
  pointsBounds,
  polygonAreaM2,
  type LayoutPoint,
} from '@afterlead/shared'

import { quantizeM, quantizePoint } from '@/pages/wms/layout/designer/units'

export type WallMoveEnd = 'start' | 'end' | 'both'

export type CadLocks = {
  length: boolean[]
  angle: boolean[]
}

export function emptyLocks(n: number): CadLocks {
  return { length: Array.from({ length: n }, () => false), angle: Array.from({ length: n }, () => false) }
}

export function resizeLocks(locks: CadLocks | undefined, n: number): CadLocks {
  const base = locks ?? emptyLocks(n)
  return {
    length: Array.from({ length: n }, (_, i) => base.length[i] ?? false),
    angle: Array.from({ length: n }, (_, i) => base.angle[i] ?? false),
  }
}

export function segmentAngleDeg(a: LayoutPoint, b: LayoutPoint): number {
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
}

export function normalizeDeg(deg: number): number {
  let d = deg % 360
  if (d < 0) d += 360
  return d
}

/** Ortho / 45° snap unless free (Shift). */
export function snapDrawAngle(deg: number, ortho: boolean, free: boolean): number {
  if (free) return deg
  const step = ortho ? 90 : 45
  return Math.round(deg / step) * step
}

export function pointFromPolar(
  origin: LayoutPoint,
  lengthM: number,
  angleDeg: number,
): LayoutPoint {
  const rad = (angleDeg * Math.PI) / 180
  return quantizePoint({
    x: origin.x + Math.cos(rad) * lengthM,
    y: origin.y + Math.sin(rad) * lengthM,
  })
}

/** Snap cursor relative to last point (ortho/45°) and optionally to close the polygon. */
export function snapDrawCursor(
  last: LayoutPoint | null,
  cursor: LayoutPoint,
  opts: {
    ortho: boolean
    freeAngle: boolean
    first?: LayoutPoint | null
    closeTolM?: number
    gridM?: number
    snapGrid?: boolean
  },
): { point: LayoutPoint; closing: boolean; lengthM: number; angleDeg: number } {
  let p = { ...cursor }
  if (opts.snapGrid && opts.gridM) {
    const g = opts.gridM
    p = {
      x: Math.round(p.x / g) * g,
      y: Math.round(p.y / g) * g,
    }
  }

  let angleDeg = 0
  let lengthM = 0
  if (last) {
    angleDeg = segmentAngleDeg(last, p)
    angleDeg = snapDrawAngle(angleDeg, opts.ortho, opts.freeAngle)
    lengthM = edgeLength(last, p)
    p = pointFromPolar(last, lengthM, angleDeg)
  }

  const tol = opts.closeTolM ?? 0.25
  let closing = false
  if (opts.first && last && edgeLength(p, opts.first) <= tol) {
    p = { ...opts.first }
    closing = true
    lengthM = edgeLength(last, p)
    angleDeg = segmentAngleDeg(last, p)
  }

  return { point: quantizePoint(p), closing, lengthM: quantizeM(lengthM), angleDeg }
}

export function perimeterM(points: LayoutPoint[]): number {
  if (points.length < 2) return 0
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!
    const b = points[(i + 1) % points.length]!
    sum += edgeLength(a, b)
  }
  return quantizeM(sum)
}

export function roomSummary(points: LayoutPoint[]) {
  const bounds = pointsBounds(points)
  return {
    areaM2: quantizeM(polygonAreaM2(points) * 1000) / 1000,
    perimeterM: perimeterM(points),
    walls: points.length,
    boundW: quantizeM(bounds.width),
    boundD: quantizeM(bounds.height),
  }
}

/** Interior angle at vertex i (degrees, 0–180-ish for simple polys). */
export function interiorAngleAt(points: LayoutPoint[], i: number): number {
  if (points.length < 3) return 0
  const prev = points[(i - 1 + points.length) % points.length]!
  const cur = points[i]!
  const next = points[(i + 1) % points.length]!
  const a1 = Math.atan2(prev.y - cur.y, prev.x - cur.x)
  const a2 = Math.atan2(next.y - cur.y, next.x - cur.x)
  let deg = ((a2 - a1) * 180) / Math.PI
  while (deg < 0) deg += 360
  while (deg > 360) deg -= 360
  if (deg > 180) deg = 360 - deg
  return deg
}

export function resizeWall(
  points: LayoutPoint[],
  edgeIndex: number,
  lengthM: number,
  which: WallMoveEnd,
): LayoutPoint[] {
  if (points.length < 2 || lengthM <= 0) return points.map(quantizePoint)
  const next = points.map((p) => ({ ...p }))
  const aIdx = edgeIndex
  const bIdx = (edgeIndex + 1) % next.length
  const a = next[aIdx]!
  const b = next[bIdx]!
  const dx = b.x - a.x
  const dy = b.y - a.y
  const cur = Math.hypot(dx, dy)
  if (cur < 1e-9) return next.map(quantizePoint)
  const ux = dx / cur
  const uy = dy / cur
  const len = quantizeM(lengthM)

  if (which === 'end') {
    next[bIdx] = quantizePoint({ x: a.x + ux * len, y: a.y + uy * len })
  } else if (which === 'start') {
    next[aIdx] = quantizePoint({ x: b.x - ux * len, y: b.y - uy * len })
  } else {
    const cx = (a.x + b.x) / 2
    const cy = (a.y + b.y) / 2
    const half = len / 2
    next[aIdx] = quantizePoint({ x: cx - ux * half, y: cy - uy * half })
    next[bIdx] = quantizePoint({ x: cx + ux * half, y: cy + uy * half })
  }
  return next
}

export function setWallAngle(
  points: LayoutPoint[],
  edgeIndex: number,
  angleDeg: number,
  which: WallMoveEnd = 'end',
): LayoutPoint[] {
  const a = points[edgeIndex]!
  const b = points[(edgeIndex + 1) % points.length]!
  const len = edgeLength(a, b)
  if (which === 'start') {
    const next = pointFromPolar(b, len, angleDeg + 180)
    const out = points.map((p) => ({ ...p }))
    out[edgeIndex] = next
    return out
  }
  if (which === 'both') {
    const cx = (a.x + b.x) / 2
    const cy = (a.y + b.y) / 2
    const rad = (angleDeg * Math.PI) / 180
    const half = len / 2
    const out = points.map((p) => ({ ...p }))
    out[edgeIndex] = quantizePoint({
      x: cx - Math.cos(rad) * half,
      y: cy - Math.sin(rad) * half,
    })
    out[(edgeIndex + 1) % out.length] = quantizePoint({
      x: cx + Math.cos(rad) * half,
      y: cy + Math.sin(rad) * half,
    })
    return out
  }
  const out = points.map((p) => ({ ...p }))
  out[(edgeIndex + 1) % out.length] = pointFromPolar(a, len, angleDeg)
  return out
}

/**
 * Push a wall along its normal. Adjacent walls stretch.
 * `keepOrthogonal` snaps the wall to the nearest axis so corners stay at 90°.
 */
export function pushWall(
  points: LayoutPoint[],
  edgeIndex: number,
  delta: { dx: number; dy: number },
  keepOrthogonal = false,
): LayoutPoint[] {
  if (points.length < 2) return points
  let out = points.map((p) => ({ ...p }))
  const aIdx = edgeIndex
  const bIdx = (edgeIndex + 1) % out.length
  if (keepOrthogonal) {
    const a0 = out[aIdx]!
    const b0 = out[bIdx]!
    const horiz = Math.abs(b0.x - a0.x) >= Math.abs(b0.y - a0.y)
    if (horiz) {
      const y = quantizeM((a0.y + b0.y) / 2)
      out[aIdx] = { ...a0, y }
      out[bIdx] = { ...b0, y }
    } else {
      const x = quantizeM((a0.x + b0.x) / 2)
      out[aIdx] = { ...a0, x }
      out[bIdx] = { ...b0, x }
    }
  }
  const a = out[aIdx]!
  const b = out[bIdx]!
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy) || 1
  let nx = -dy / len
  let ny = dx / len
  if (keepOrthogonal) {
    if (Math.abs(dx) >= Math.abs(dy)) {
      nx = 0
      ny = ny >= 0 ? 1 : -1
    } else {
      ny = 0
      nx = nx >= 0 ? 1 : -1
    }
  }
  const dist = delta.dx * nx + delta.dy * ny
  return moveWallParallel(out, edgeIndex, { dx: nx * dist, dy: ny * dist })
}

/** Translate a wall parallel to itself (keeps angle). */
export function moveWallParallel(
  points: LayoutPoint[],
  edgeIndex: number,
  offsetM: { dx: number; dy: number },
): LayoutPoint[] {
  const out = points.map((p) => ({ ...p }))
  const aIdx = edgeIndex
  const bIdx = (edgeIndex + 1) % out.length
  out[aIdx] = quantizePoint({ x: out[aIdx]!.x + offsetM.dx, y: out[aIdx]!.y + offsetM.dy })
  out[bIdx] = quantizePoint({ x: out[bIdx]!.x + offsetM.dx, y: out[bIdx]!.y + offsetM.dy })
  return out
}

export function deleteRoomVertex(points: LayoutPoint[], index: number): LayoutPoint[] {
  if (points.length <= 3) return points
  return points.filter((_, i) => i !== index).map(quantizePoint)
}

export { insertVertexOnEdge }

/** Architect-style dimension offset outside the polygon. */
export function dimensionOffset(
  a: LayoutPoint,
  b: LayoutPoint,
  outward: LayoutPoint,
  offsetM = 0.45,
): { ax: number; ay: number; bx: number; by: number; mx: number; my: number } {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy) || 1
  let nx = -dy / len
  let ny = dx / len
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  // `outward` is typically the polygon centroid — flip so the dim sits outside.
  const toCentroid = { x: outward.x - mid.x, y: outward.y - mid.y }
  if (nx * toCentroid.x + ny * toCentroid.y > 0) {
    nx = -nx
    ny = -ny
  }
  return {
    ax: a.x + nx * offsetM,
    ay: a.y + ny * offsetM,
    bx: b.x + nx * offsetM,
    by: b.y + ny * offsetM,
    mx: mid.x + nx * offsetM,
    my: mid.y + ny * offsetM,
  }
}

/** Outward reference: centroid inverted through mid — use room centroid. */
export function outwardFromCentroid(centroid: LayoutPoint): LayoutPoint {
  return centroid
}

export function polygonCentroid(points: LayoutPoint[]): LayoutPoint {
  if (!points.length) return { x: 0, y: 0 }
  let x = 0
  let y = 0
  for (const p of points) {
    x += p.x
    y += p.y
  }
  return { x: x / points.length, y: y / points.length }
}

/** Place a door on wall edge at distance from start (meters), with width. */
export function doorOnWallPose(
  room: LayoutPoint[],
  edgeIndex: number,
  distFromStartM: number,
  widthM: number,
): { x: number; y: number; width: number; height: number; rotationDeg: number } | null {
  if (room.length < 2) return null
  const a = room[edgeIndex % room.length]!
  const b = room[(edgeIndex + 1) % room.length]!
  const len = edgeLength(a, b)
  if (len < 0.1) return null
  const t = Math.max(0, Math.min(1, (distFromStartM + widthM / 2) / len))
  const cx = a.x + (b.x - a.x) * t
  const cy = a.y + (b.y - a.y) * t
  const ang = segmentAngleDeg(a, b)
  const thick = 0.4
  return {
    x: quantizeM(cx - widthM / 2),
    y: quantizeM(cy - thick / 2),
    width: quantizeM(widthM),
    height: thick,
    rotationDeg: Math.round(ang),
  }
}
