import { LAYOUT_STORAGE_KINDS, type LayoutElementDto, type LayoutPoint } from '@afterlead/shared'
import { elementPolygon } from '@/pages/wms/layout/layout-geo'

export type HitTarget =
  | { type: 'element'; clientKey: string; kind: string }
  | { type: 'room' }

function pointInPoly(px: number, py: number, points: LayoutPoint[]): boolean {
  if (points.length < 3) return false
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i]!.x
    const yi = points[i]!.y
    const xj = points[j]!.x
    const yj = points[j]!.y
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function aabbHits(el: LayoutElementDto, x: number, y: number): boolean {
  const rot = el.rotationDeg ?? 0
  if (!rot || Math.abs(rot) < 0.01) {
    return x >= el.x && x <= el.x + el.width && y >= el.y && y <= el.y + el.height
  }
  return pointInPoly(x, y, elementPolygon(el))
}

/** Paint order: higher zIndex on top. Storage preferred over zones at same stack. */
export function hitTestStack(
  elements: LayoutElementDto[],
  x: number,
  y: number,
  opts?: { visible?: Set<string>; locked?: Set<string> },
): string[] {
  const visible = opts?.visible
  const locked = opts?.locked
  const hits: Array<{ key: string; z: number; storage: boolean }> = []
  for (const el of elements) {
    if (visible && !visible.has(el.clientKey)) continue
    if (locked?.has(el.clientKey)) continue
    const poly = el.points && el.points.length >= 3 ? el.points : null
    const hit = poly ? pointInPoly(x, y, poly) : aabbHits(el, x, y)
    if (!hit) continue
    hits.push({
      key: el.clientKey,
      z: el.zIndex ?? 0,
      storage: LAYOUT_STORAGE_KINDS.includes(el.kind as (typeof LAYOUT_STORAGE_KINDS)[number]),
    })
  }
  hits.sort((a, b) => b.z - a.z || (a.storage === b.storage ? 0 : a.storage ? -1 : 1))
  return hits.map((h) => h.key)
}

/** Prefer top non-zone; if only zones, top zone. */
export function pickTopHit(stack: string[], elements: LayoutElementDto[]): string | null {
  if (!stack.length) return null
  const byKey = new Map(elements.map((e) => [e.clientKey, e]))
  const nonZone = stack.find((k) => byKey.get(k)?.kind !== 'ZONE')
  return nonZone ?? stack[0]!
}

export function cycleHit(
  stack: string[],
  current: string | null,
): string | null {
  if (!stack.length) return null
  if (!current || !stack.includes(current)) return stack[0]!
  const i = stack.indexOf(current)
  return stack[(i + 1) % stack.length]!
}

export type MarqueeMode = 'touch' | 'contain'

function elBounds(el: LayoutElementDto): { x: number; y: number; w: number; h: number } {
  if (el.points && el.points.length >= 3) {
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const p of el.points) {
      minX = Math.min(minX, p.x)
      minY = Math.min(minY, p.y)
      maxX = Math.max(maxX, p.x)
      maxY = Math.max(maxY, p.y)
    }
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
  }
  return { x: el.x, y: el.y, w: el.width, h: el.height }
}

function rectsOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

function rectContains(
  outer: { x: number; y: number; w: number; h: number },
  inner: { x: number; y: number; w: number; h: number },
): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  )
}

export function marqueeSelect(
  elements: LayoutElementDto[],
  box: { x: number; y: number; w: number; h: number },
  mode: MarqueeMode,
  opts?: { locked?: Set<string>; visible?: Set<string> },
): string[] {
  const locked = opts?.locked
  const visible = opts?.visible
  const norm = {
    x: Math.min(box.x, box.x + box.w),
    y: Math.min(box.y, box.y + box.h),
    w: Math.abs(box.w),
    h: Math.abs(box.h),
  }
  return elements
    .filter((el) => {
      if (locked?.has(el.clientKey)) return false
      if (visible && !visible.has(el.clientKey)) return false
      const b = elBounds(el)
      return mode === 'contain' ? rectContains(norm, b) : rectsOverlap(norm, b)
    })
    .map((el) => el.clientKey)
}

export function toggleSelection(prev: string[], key: string): string[] {
  return prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
}
