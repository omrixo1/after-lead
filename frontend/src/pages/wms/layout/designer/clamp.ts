import {
  elementPolygon,
  pointInPolygon,
  pointsBounds,
  polygonFullyInside,
  type LayoutElementDto,
  type LayoutPoint,
} from '@afterlead/shared'

/**
 * Keep an element fully inside the room by clamping its top-left toward the room
 * bounding box, then nudging toward the room centroid if still outside.
 * When `free` (Alt), returns the element unchanged.
 */
export function clampElementToRoom(
  el: LayoutElementDto,
  room: LayoutPoint[],
  free = false,
): LayoutElementDto {
  if (free || room.length < 3) return el
  if (polygonFullyInside(elementPolygon(el), room)) return el

  const bounds = pointsBounds(room)
  let x = Math.min(Math.max(el.x, bounds.x), Math.max(bounds.x, bounds.x + bounds.width - el.width))
  let y = Math.min(Math.max(el.y, bounds.y), Math.max(bounds.y, bounds.y + bounds.height - el.height))
  let next = { ...el, x, y }
  if (polygonFullyInside(elementPolygon(next), room)) return next

  // Pull toward centroid in small steps
  let cx = 0
  let cy = 0
  for (const p of room) {
    cx += p.x
    cy += p.y
  }
  cx /= room.length
  cy /= room.length

  for (let step = 0; step < 40; step++) {
    const poly = elementPolygon(next)
    if (polygonFullyInside(poly, room)) return next
    const dx = cx - (next.x + next.width / 2)
    const dy = cy - (next.y + next.height / 2)
    const len = Math.hypot(dx, dy) || 1
    next = {
      ...next,
      x: next.x + (dx / len) * 0.05,
      y: next.y + (dy / len) * 0.05,
    }
  }

  // Last resort: keep center inside room
  const centerInside = pointInPolygon(next.x + next.width / 2, next.y + next.height / 2, room)
  if (!centerInside) {
    next = { ...next, x: cx - next.width / 2, y: cy - next.height / 2 }
  }
  return next
}

export function clampPointPlacement(
  x: number,
  y: number,
  w: number,
  h: number,
  room: LayoutPoint[],
  free = false,
): { x: number; y: number } {
  if (free || room.length < 3) return { x, y }
  const clamped = clampElementToRoom(
    {
      clientKey: '_',
      kind: 'RACK',
      zoneType: null,
      name: '',
      x,
      y,
      width: w,
      height: h,
      rotationDeg: 0,
      zIndex: 0,
      config: {},
    },
    room,
    false,
  )
  return { x: clamped.x, y: clamped.y }
}
