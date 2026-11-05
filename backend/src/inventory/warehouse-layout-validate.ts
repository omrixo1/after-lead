import type { WarehouseZoneType } from '@prisma/client'

import { generateLocationsFromSnapshot } from './warehouse-layout-generate'
import {
  DEFAULT_LAYOUT_NAMING_RULE,
  isLayoutEntranceMarker,
  isStorageElementKind,
  REQUIRED_LAYOUT_ZONE_TYPES,
  type LayoutElementDto,
  type LayoutPoint,
  type LayoutSnapshot,
  type LayoutValidationIssue,
  type LayoutValidationResult,
} from './warehouse-layout.types'

function validRect(el: LayoutElementDto): boolean {
  if (el.points && el.points.length >= 3) {
    return el.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
  }
  return (
    Number.isFinite(el.x) &&
    Number.isFinite(el.y) &&
    Number.isFinite(el.width) &&
    Number.isFinite(el.height) &&
    el.width > 0 &&
    el.height > 0
  )
}

function rotatedCorners(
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
  return [
    { x: -w / 2, y: -h / 2 },
    { x: w / 2, y: -h / 2 },
    { x: w / 2, y: h / 2 },
    { x: -w / 2, y: h / 2 },
  ].map((p) => ({
    x: cx + p.x * cos - p.y * sin,
    y: cy + p.x * sin + p.y * cos,
  }))
}

function elementPoly(el: LayoutElementDto): LayoutPoint[] {
  if (el.points && el.points.length >= 3) return el.points
  return rotatedCorners(el.x, el.y, el.width, el.height, el.rotationDeg ?? 0)
}

function distToSeg(p: LayoutPoint, a: LayoutPoint, b: LayoutPoint): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  if (len2 < 1e-12) return Math.hypot(p.x - a.x, p.y - a.y)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

function pointInPolygon(px: number, py: number, points: LayoutPoint[], epsilon = 1e-9): boolean {
  if (points.length < 3) return false
  const p = { x: px, y: py }
  for (let i = 0; i < points.length; i++) {
    if (distToSeg(p, points[i]!, points[(i + 1) % points.length]!) <= 0.02) return true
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

function centroid(points: LayoutPoint[]): LayoutPoint {
  let x = 0
  let y = 0
  for (const p of points) {
    x += p.x
    y += p.y
  }
  return { x: x / points.length, y: y / points.length }
}

function polygonFullyInside(inner: LayoutPoint[], outer: LayoutPoint[]): boolean {
  return inner.every((p) => pointInPolygon(p.x, p.y, outer))
}

function polygonsOverlap(a: LayoutPoint[], b: LayoutPoint[]): boolean {
  if (a.length < 3 || b.length < 3) return false
  const ca = centroid(a)
  const cb = centroid(b)
  if (pointInPolygon(ca.x, ca.y, b) || pointInPolygon(cb.x, cb.y, a)) return true
  for (const p of a) if (pointInPolygon(p.x, p.y, b)) return true
  for (const p of b) if (pointInPolygon(p.x, p.y, a)) return true
  return false
}

function distToSegment(p: LayoutPoint, a: LayoutPoint, b: LayoutPoint): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  if (len2 < 1e-12) return Math.hypot(p.x - a.x, p.y - a.y)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

function doorOnWall(door: LayoutElementDto, room: LayoutPoint[], maxDistM = 0.35): boolean {
  const c = centroid(elementPoly(door))
  for (let i = 0; i < room.length; i++) {
    const a = room[i]!
    const b = room[(i + 1) % room.length]!
    if (distToSegment(c, a, b) <= maxDistM) return true
  }
  return false
}

function storageInsideZone(storage: LayoutElementDto, zones: LayoutElementDto[]): boolean {
  const poly = elementPoly(storage)
  const c = centroid(poly)
  for (const z of zones) {
    const zp = elementPoly(z)
    if (pointInPolygon(c.x, c.y, zp) && polygonFullyInside(poly, zp)) return true
    if (pointInPolygon(c.x, c.y, zp)) return true
  }
  return false
}

function defaultRoom(snapshot: LayoutSnapshot): LayoutPoint[] {
  const metaRoom = snapshot.meta?.room?.points
  if (metaRoom && metaRoom.length >= 3) return metaRoom
  // Legacy rectangular room: pad slightly so AABB edges count as inside
  let maxX = 20
  let maxY = 15
  for (const el of snapshot.elements ?? []) {
    maxX = Math.max(maxX, el.x + el.width)
    maxY = Math.max(maxY, el.y + el.height)
  }
  const pad = 0.05
  return [
    { x: -pad, y: -pad },
    { x: maxX + pad, y: -pad },
    { x: maxX + pad, y: maxY + pad },
    { x: -pad, y: maxY + pad },
  ]
}

/**
 * Validate a draft snapshot for publish readiness + unique generated codes.
 * Pure (no DB). Supports polygonal rooms/zones and rotated storage.
 * Storage-only designer: operational zones are not required; ≥1 Entrance/dock is.
 */
export function validateLayoutSnapshot(
  snapshot: LayoutSnapshot,
  namingRule: string = DEFAULT_LAYOUT_NAMING_RULE,
  opts?: { requireOperationalZones?: boolean; requireEntrance?: boolean },
): LayoutValidationResult {
  const issues: LayoutValidationIssue[] = []
  const elements = snapshot.elements ?? []
  // Storage-only: operational zones never required by default.
  // Entrance/dock is required for publish (default true); preview passes false.
  const entranceRequired = opts?.requireEntrance ?? true
  const zonesRequired = opts?.requireOperationalZones ?? false
  const room = defaultRoom(snapshot)

  for (const el of elements) {
    if (!validRect(el)) {
      issues.push({
        code: 'INVALID_GEOMETRY',
        message: `Invalid size/position for « ${el.name ?? el.clientKey} »`,
        elementClientKey: el.clientKey,
      })
    }
  }

  const zones = elements.filter((e) => e.kind === 'ZONE' && validRect(e))
  const storageZones = zones.filter((z) => !z.zoneType || z.zoneType === 'STORAGE')
  const storage = elements.filter((e) => isStorageElementKind(e.kind) && validRect(e))
  const blockers = elements.filter(
    (e) => (e.kind === 'COLUMN' || e.kind === 'NO_GO') && validRect(e),
  )
  const doors = elements.filter((e) => e.kind === 'DOOR' && validRect(e))
  const entrances = elements.filter((e) => isLayoutEntranceMarker(e) && validRect(e))
  const wallDoors = doors.filter((d) => !isLayoutEntranceMarker(d))

  for (const z of zones) {
    const poly = elementPoly(z)
    if (!polygonFullyInside(poly, room)) {
      issues.push({
        code: 'ZONE_OUTSIDE_ROOM',
        message: `Zone « ${z.name ?? z.clientKey} » must stay inside the room outline`,
        elementClientKey: z.clientKey,
      })
    }
  }

  for (const el of [...storage, ...blockers, ...doors]) {
    const poly = elementPoly(el)
    const c = centroid(poly)
    if (!pointInPolygon(c.x, c.y, room)) {
      issues.push({
        code: 'OUTSIDE_ROOM',
        message: `« ${el.name ?? el.clientKey} » is outside the room outline`,
        elementClientKey: el.clientKey,
      })
    }
  }

  for (let i = 0; i < storage.length; i++) {
    for (let j = i + 1; j < storage.length; j++) {
      if (polygonsOverlap(elementPoly(storage[i]!), elementPoly(storage[j]!))) {
        issues.push({
          code: 'OVERLAP',
          message: `Storage units overlap: « ${storage[i]!.name ?? storage[i]!.clientKey} » and « ${storage[j]!.name ?? storage[j]!.clientKey} »`,
          elementClientKey: storage[i]!.clientKey,
          details: { otherClientKey: storage[j]!.clientKey },
        })
      }
    }
  }

  for (const s of storage) {
    for (const b of blockers) {
      if (polygonsOverlap(elementPoly(s), elementPoly(b))) {
        issues.push({
          code: 'OVERLAP_STRUCTURE',
          message: `Storage « ${s.name ?? s.clientKey} » overlaps « ${b.name ?? b.clientKey} »`,
          elementClientKey: s.clientKey,
          details: { otherClientKey: b.clientKey },
        })
      }
    }
  }

  // Storage must sit inside a Storage area OR directly inside the room.
  for (const s of storage) {
    const poly = elementPoly(s)
    const c = centroid(poly)
    const inRoom = pointInPolygon(c.x, c.y, room)
    const inStorageArea = storageZones.length > 0 && storageInsideZone(s, storageZones)
    if (!inRoom && !inStorageArea) {
      issues.push({
        code: 'STORAGE_OUTSIDE_ZONE',
        message: `Storage « ${s.name ?? s.clientKey} » must sit inside a Storage area or the room`,
        elementClientKey: s.clientKey,
      })
    }
  }

  for (const d of wallDoors) {
    if (!doorOnWall(d, room)) {
      issues.push({
        code: 'DOOR_NOT_ON_WALL',
        message: `Door « ${d.name ?? d.clientKey} » must sit on a room wall`,
        elementClientKey: d.clientKey,
      })
    }
  }

  if (zonesRequired) {
    const present = new Set(
      zones.map((z) => z.zoneType).filter((t): t is WarehouseZoneType => Boolean(t)),
    )
    for (const need of REQUIRED_LAYOUT_ZONE_TYPES) {
      if (!present.has(need)) {
        issues.push({
          code: 'MISSING_ZONE',
          message: `Missing required zone: ${need}`,
          details: { zoneType: need },
        })
      }
    }
  }

  if (entranceRequired && entrances.length === 0) {
    issues.push({
      code: 'MISSING_ENTRANCE',
      message: 'At least one Entrance / dock is required to publish',
    })
  }

  const { generated, errors } = generateLocationsFromSnapshot(snapshot, namingRule)
  for (const err of errors) {
    issues.push({
      code: 'INVALID_RACK_CONFIG',
      message: err.message,
      elementClientKey: err.elementClientKey,
    })
  }

  const byCode = new Map<string, string>()
  for (const g of generated) {
    const prev = byCode.get(g.code)
    if (prev) {
      issues.push({
        code: 'DUPLICATE_CODE',
        message: `Duplicate location code « ${g.code} »`,
        elementClientKey: g.elementClientKey,
        details: { code: g.code, otherElementClientKey: prev },
      })
    } else {
      byCode.set(g.code, g.elementClientKey)
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    generated,
  }
}
