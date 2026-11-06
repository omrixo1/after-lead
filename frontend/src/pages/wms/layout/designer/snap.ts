import { LAYOUT_STORAGE_KINDS, type LayoutElementDto, type LayoutPoint } from '@afterlead/shared'

export type SnapGuide = {
  kind: 'v' | 'h'
  pos: number
  label?: string
  from?: number
  to?: number
}

export type SnapResult = {
  x: number
  y: number
  guides: SnapGuide[]
}

export type SnapOptions = {
  gridM?: number
  thresholdM?: number
  disabled?: boolean
  room?: LayoutPoint[]
  elements?: LayoutElementDto[]
  ignoreKeys?: Set<string>
  minAisleM?: number
}

const DEFAULT_GRID = 0.5
const DEFAULT_THRESH = 0.15

function collectAnchors(
  elements: LayoutElementDto[],
  ignore: Set<string> | undefined,
): { xs: number[]; ys: number[] } {
  const xs: number[] = []
  const ys: number[] = []
  for (const el of elements) {
    if (ignore?.has(el.clientKey)) continue
    xs.push(el.x, el.x + el.width / 2, el.x + el.width)
    ys.push(el.y, el.y + el.height / 2, el.y + el.height)
  }
  return { xs, ys }
}

function nearest(value: number, candidates: number[], thresh: number): number | null {
  let best: number | null = null
  let bestD = thresh
  for (const c of candidates) {
    const d = Math.abs(c - value)
    if (d <= bestD) {
      bestD = d
      best = c
    }
  }
  return best
}

/** Snap a point (e.g. drag top-left) to grid / edges / room walls. */
export function snapPoint(
  x: number,
  y: number,
  opts: SnapOptions = {},
): SnapResult {
  if (opts.disabled) return { x, y, guides: [] }
  const grid = opts.gridM ?? DEFAULT_GRID
  const thresh = opts.thresholdM ?? DEFAULT_THRESH
  const guides: SnapGuide[] = []
  let nx = Math.round(x / grid) * grid
  let ny = Math.round(y / grid) * grid

  const anchors = collectAnchors(opts.elements ?? [], opts.ignoreKeys)
  if (opts.room?.length) {
    for (const p of opts.room) {
      anchors.xs.push(p.x)
      anchors.ys.push(p.y)
    }
  }

  const sx = nearest(x, anchors.xs, thresh)
  const sy = nearest(y, anchors.ys, thresh)
  if (sx != null) {
    nx = sx
    guides.push({ kind: 'v', pos: sx })
  }
  if (sy != null) {
    ny = sy
    guides.push({ kind: 'h', pos: sy })
  }

  return { x: nx, y: ny, guides }
}

export function snapSize(w: number, h: number, gridM = DEFAULT_GRID): { w: number; h: number } {
  return {
    w: Math.max(gridM, Math.round(w / gridM) * gridM),
    h: Math.max(gridM, Math.round(h / gridM) * gridM),
  }
}

export type AisleGap = {
  aKey: string
  bKey: string
  gapM: number
  midX: number
  midY: number
  /** 'y' = gap between rows (vertical separation); 'x' = side-by-side. */
  axis: 'x' | 'y'
  warn: boolean
}

/** Live aisle gaps between roughly parallel storage units. */
export function aisleGaps(
  elements: LayoutElementDto[],
  minAisleM = 1.2,
): AisleGap[] {
  const racks = elements.filter((e) =>
    LAYOUT_STORAGE_KINDS.includes(e.kind as (typeof LAYOUT_STORAGE_KINDS)[number]),
  )
  const out: AisleGap[] = []
  for (let i = 0; i < racks.length; i++) {
    for (let j = i + 1; j < racks.length; j++) {
      const a = racks[i]!
      const b = racks[j]!
      const aRot = ((a.rotationDeg ?? 0) % 180 + 180) % 180
      const bRot = ((b.rotationDeg ?? 0) % 180 + 180) % 180
      if (Math.abs(aRot - bRot) > 20 && Math.abs(aRot - bRot) < 160) continue

      // Prefer vertical separation (aisle between rows)
      const aBottom = a.y + a.height
      const bTop = b.y
      const aTop = a.y
      const bBottom = b.y + b.height
      let gap = 0
      let midY = 0
      let midX = (Math.max(a.x, b.x) + Math.min(a.x + a.width, b.x + b.width)) / 2
      let axis: 'x' | 'y' = 'y'
      if (bTop >= aBottom - 0.05) {
        gap = bTop - aBottom
        midY = (aBottom + bTop) / 2
        axis = 'y'
      } else if (aTop >= bBottom - 0.05) {
        gap = aTop - bBottom
        midY = (bBottom + aTop) / 2
        axis = 'y'
      } else {
        // Horizontal aisle
        const aRight = a.x + a.width
        const bLeft = b.x
        if (bLeft >= aRight - 0.05) {
          gap = bLeft - aRight
          midX = (aRight + bLeft) / 2
          midY = (Math.max(a.y, b.y) + Math.min(a.y + a.height, b.y + b.height)) / 2
          axis = 'x'
        } else if (a.x >= b.x + b.width - 0.05) {
          gap = a.x - (b.x + b.width)
          midX = (b.x + b.width + a.x) / 2
          midY = (Math.max(a.y, b.y) + Math.min(a.y + a.height, b.y + b.height)) / 2
          axis = 'x'
        } else {
          continue
        }
      }
      if (gap <= 0 || gap > 8) continue
      // Require some horizontal/vertical overlap
      const overlapX =
        Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
      const overlapY =
        Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
      if (overlapX < 0.5 && overlapY < 0.5) continue
      out.push({
        aKey: a.clientKey,
        bKey: b.clientKey,
        gapM: gap,
        midX,
        midY,
        axis,
        warn: gap < minAisleM,
      })
    }
  }
  return out
}

export function formatMeters(m: number): string {
  return `${m.toFixed(2)} m`
}
