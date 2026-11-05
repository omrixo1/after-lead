import type { WarehouseZoneType } from '@prisma/client'

import { generateLocationsFromSnapshot } from './warehouse-layout-generate'
import {
  DEFAULT_LAYOUT_NAMING_RULE,
  isStorageElementKind,
  REQUIRED_LAYOUT_ZONE_TYPES,
  type LayoutElementDto,
  type LayoutSnapshot,
  type LayoutValidationIssue,
  type LayoutValidationResult,
} from './warehouse-layout.types'

type Rect = { x: number; y: number; width: number; height: number }

function validRect(el: LayoutElementDto): boolean {
  return (
    Number.isFinite(el.x) &&
    Number.isFinite(el.y) &&
    Number.isFinite(el.width) &&
    Number.isFinite(el.height) &&
    el.width > 0 &&
    el.height > 0
  )
}

/** Axis-aligned bounding box (rotation ignored for overlap — conservative). */
function aabb(el: LayoutElementDto): Rect {
  return { x: el.x, y: el.y, width: el.width, height: el.height }
}

function overlaps(a: Rect, b: Rect, epsilon = 0.001): boolean {
  return !(
    a.x + a.width <= b.x + epsilon ||
    b.x + b.width <= a.x + epsilon ||
    a.y + a.height <= b.y + epsilon ||
    b.y + b.height <= a.y + epsilon
  )
}

/** Storage centre must lie inside at least one ZONE rect of compatible type (or any ZONE if types match). */
function pointInRect(px: number, py: number, r: Rect, epsilon = 0.001): boolean {
  return (
    px >= r.x - epsilon &&
    py >= r.y - epsilon &&
    px <= r.x + r.width + epsilon &&
    py <= r.y + r.height + epsilon
  )
}

function storageInsideZone(
  storage: LayoutElementDto,
  zones: LayoutElementDto[],
): boolean {
  const box = aabb(storage)
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  const want = storage.zoneType ?? null
  for (const z of zones) {
    if (want && z.zoneType && z.zoneType !== want) continue
    if (pointInRect(cx, cy, aabb(z))) return true
  }
  // Fallback: any zone contains centre when storage has no zoneType
  if (!want) {
    return zones.some((z) => pointInRect(cx, cy, aabb(z)))
  }
  return false
}

/**
 * Validate a draft snapshot for publish readiness + unique generated codes.
 * Pure (no DB).
 */
export function validateLayoutSnapshot(
  snapshot: LayoutSnapshot,
  namingRule: string = DEFAULT_LAYOUT_NAMING_RULE,
  opts?: { requireOperationalZones?: boolean },
): LayoutValidationResult {
  const issues: LayoutValidationIssue[] = []
  const elements = snapshot.elements ?? []
  const requireZones = opts?.requireOperationalZones !== false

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
  const storage = elements.filter((e) => isStorageElementKind(e.kind) && validRect(e))

  // Overlaps between storage units
  for (let i = 0; i < storage.length; i++) {
    for (let j = i + 1; j < storage.length; j++) {
      if (overlaps(aabb(storage[i]!), aabb(storage[j]!))) {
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
    if (zones.length === 0 || !storageInsideZone(s, zones)) {
      issues.push({
        code: 'STORAGE_OUTSIDE_ZONE',
        message: `Storage « ${s.name ?? s.clientKey} » must sit inside a zone`,
        elementClientKey: s.clientKey,
      })
    }
  }

  if (requireZones) {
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
