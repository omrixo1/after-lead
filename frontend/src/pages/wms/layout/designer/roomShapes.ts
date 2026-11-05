import { quantizeM } from '@/pages/wms/layout/designer/units'

export type LayoutPoint = { x: number; y: number }

export type ReadyShapeId =
  | 'rectangle'
  | 'l_shape'
  | 'u_shape'
  | 't_shape'
  | 'trapezoid'
  | 'triangle'
  | 'custom'

export type ShapeDims = {
  /** Outer width (m) */
  w: number
  /** Outer depth (m) */
  d: number
  /** L/U/T cut width (m) */
  cutW?: number
  /** L/U/T cut depth (m) */
  cutD?: number
  /** Trapezoid top width (m) */
  topW?: number
}

export const DEFAULT_SHAPE_DIMS: Record<ReadyShapeId, ShapeDims> = {
  rectangle: { w: 20, d: 15 },
  l_shape: { w: 20, d: 15, cutW: 8, cutD: 6 },
  u_shape: { w: 20, d: 15, cutW: 10, cutD: 8 },
  t_shape: { w: 20, d: 15, cutW: 8, cutD: 6 },
  trapezoid: { w: 20, d: 12, topW: 14 },
  triangle: { w: 20, d: 15 },
  custom: { w: 20, d: 15 },
}

function q(p: LayoutPoint): LayoutPoint {
  return { x: quantizeM(p.x), y: quantizeM(p.y) }
}

/** Build ready-shape polygons in meters (top-left origin). */
export function buildReadyShape(id: ReadyShapeId, dims: ShapeDims): LayoutPoint[] {
  const w = Math.max(0.5, dims.w)
  const d = Math.max(0.5, dims.d)
  const cutW = Math.min(Math.max(0.5, dims.cutW ?? w / 2), w - 0.5)
  const cutD = Math.min(Math.max(0.5, dims.cutD ?? d / 2), d - 0.5)
  const topW = Math.min(Math.max(0.5, dims.topW ?? w * 0.7), w)

  let pts: LayoutPoint[]
  switch (id) {
    case 'rectangle':
      pts = [
        { x: 0, y: 0 },
        { x: w, y: 0 },
        { x: w, y: d },
        { x: 0, y: d },
      ]
      break
    case 'l_shape':
      // Outer W×D with cut-out cutW×cutD at bottom-right
      pts = [
        { x: 0, y: 0 },
        { x: w, y: 0 },
        { x: w, y: d - cutD },
        { x: w - cutW, y: d - cutD },
        { x: w - cutW, y: d },
        { x: 0, y: d },
      ]
      break
    case 'u_shape': {
      const arm = (w - cutW) / 2
      pts = [
        { x: 0, y: 0 },
        { x: w, y: 0 },
        { x: w, y: d },
        { x: w - arm, y: d },
        { x: w - arm, y: cutD },
        { x: arm, y: cutD },
        { x: arm, y: d },
        { x: 0, y: d },
      ]
      break
    }
    case 't_shape': {
      const stemW = cutW
      const stemLeft = (w - stemW) / 2
      const barD = cutD
      pts = [
        { x: 0, y: 0 },
        { x: w, y: 0 },
        { x: w, y: barD },
        { x: stemLeft + stemW, y: barD },
        { x: stemLeft + stemW, y: d },
        { x: stemLeft, y: d },
        { x: stemLeft, y: barD },
        { x: 0, y: barD },
      ]
      break
    }
    case 'trapezoid': {
      const inset = (w - topW) / 2
      pts = [
        { x: inset, y: 0 },
        { x: inset + topW, y: 0 },
        { x: w, y: d },
        { x: 0, y: d },
      ]
      break
    }
    case 'triangle':
      pts = [
        { x: w / 2, y: 0 },
        { x: w, y: d },
        { x: 0, y: d },
      ]
      break
    default:
      pts = [
        { x: 0, y: 0 },
        { x: w, y: 0 },
        { x: w, y: d },
        { x: 0, y: d },
      ]
  }
  return pts.map(q)
}
