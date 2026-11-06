import {
  LAYOUT_STORAGE_KINDS,
  centroid,
  elementPolygon,
  pointInPolygon,
  pointsBounds,
  type LayoutElementDto,
} from '@afterlead/shared'

export type LabelPlacement = {
  clientKey: string
  /** Hide the rack name label (aisle letter may still show). */
  hideName: boolean
  nameOffsetY: number
  /** For ZONE: preferred label anchor in meters. */
  areaAnchor?: { x: number; y: number }
}

type Box = { key: string; x: number; y: number; w: number; h: number }

function overlaps(a: Box, b: Box, pad = 2): boolean {
  return !(
    a.x + a.w + pad < b.x ||
    b.x + b.w + pad < a.x ||
    a.y + a.h + pad < b.y ||
    b.y + b.h + pad < a.y
  )
}

/** Largest free grid cell inside a zone, avoiding storage footprints. */
export function largestFreeSpotInZone(
  zone: LayoutElementDto,
  blockers: LayoutElementDto[],
): { x: number; y: number } {
  const poly =
    zone.points && zone.points.length >= 3
      ? zone.points
      : elementPolygon(zone)
  const b = pointsBounds(poly)
  const solids = blockers
    .filter((el) => LAYOUT_STORAGE_KINDS.includes(el.kind as (typeof LAYOUT_STORAGE_KINDS)[number]))
    .map((el) => pointsBounds(elementPolygon(el)))

  let best = { x: b.x + b.width / 2, y: b.y + b.height / 2, score: -1 }
  const cols = 8
  const rows = 6
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = b.x + ((c + 0.5) / cols) * b.width
      const y = b.y + ((r + 0.5) / rows) * b.height
      if (!pointInPolygon(x, y, poly)) continue
      let minDist = Infinity
      for (const s of solids) {
        const cx = s.x + s.width / 2
        const cy = s.y + s.height / 2
        minDist = Math.min(minDist, Math.hypot(x - cx, y - cy))
      }
      if (solids.length === 0) minDist = Math.min(b.width, b.height) / 2
      if (minDist > best.score) best = { x, y, score: minDist }
    }
  }
  if (best.score < 0) {
    const c = centroid(poly)
    return { x: c.x, y: c.y }
  }
  return { x: best.x, y: best.y }
}

/**
 * Resolve label collisions: offset overlapping rack names, hide if still colliding,
 * and place zone labels in the largest free spot.
 */
export function resolveLabelPlacements(
  elements: LayoutElementDto[],
  pxPerM: number,
  scale: number,
): Map<string, LabelPlacement> {
  const result = new Map<string, LabelPlacement>()
  const placed: Box[] = []

  for (const el of elements) {
    if (el.kind === 'ZONE') {
      const anchor = largestFreeSpotInZone(el, elements)
      result.set(el.clientKey, {
        clientKey: el.clientKey,
        hideName: false,
        nameOffsetY: 0,
        areaAnchor: anchor,
      })
      placed.push({
        key: el.clientKey,
        x: anchor.x * pxPerM * scale - 40,
        y: anchor.y * pxPerM * scale - 12,
        w: 80,
        h: 28,
      })
    }
  }

  const storage = elements.filter((el) =>
    LAYOUT_STORAGE_KINDS.includes(el.kind as (typeof LAYOUT_STORAGE_KINDS)[number]),
  )
  for (const el of storage) {
    const base: Box = {
      key: el.clientKey,
      x: el.x * pxPerM * scale + 4,
      y: el.y * pxPerM * scale + 4,
      w: Math.min(el.width * pxPerM * scale - 8, 72),
      h: 12,
    }
    let offsetY = 0
    let hide = false
    let attempts = 0
    while (attempts < 4 && placed.some((p) => overlaps({ ...base, y: base.y + offsetY }, p))) {
      offsetY += 12
      attempts++
    }
    if (attempts >= 4 && placed.some((p) => overlaps({ ...base, y: base.y + offsetY }, p))) {
      hide = true
    }
    result.set(el.clientKey, {
      clientKey: el.clientKey,
      hideName: hide,
      nameOffsetY: offsetY / (pxPerM * scale || 1),
    })
    if (!hide) {
      placed.push({ ...base, y: base.y + offsetY })
    }
  }

  return result
}
