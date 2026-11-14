import type { WmsPackQueueRow, WmsPickBoard } from '@/lib/inventory-api'

/** Station header ref: « #1026 » (Shopify numbers may already carry the #), else the id suffix. */
export function stationOrderRef(order: { id: string; externalNumber: string | null }): string {
  return order.externalNumber ? `#${order.externalNumber.replace(/^#/, '')}` : order.id.slice(-6)
}

/**
 * Next single-order pick task after `currentTaskId`: mine first, then the oldest unassigned one
 * (to claim). Wave tasks are left to the wave consolidation screen.
 */
export function nextPickTask(
  board: WmsPickBoard,
  meId: string | null,
  currentTaskId: string,
): { id: string; claim: boolean } | null {
  const open = board.tasks.filter((t) => t.id !== currentTaskId && !t.waveId && t.done < t.total)
  const mine = open.find((t) => meId != null && t.assignee?.id === meId)
  if (mine) return { id: mine.id, claim: false }
  const free = open.find((t) => !t.assignee)
  return free ? { id: free.id, claim: true } : null
}

/** Next order at the pack station, in queue order; orders nobody is packing yet come first. */
export function nextPackOrder(rows: WmsPackQueueRow[], currentOrderId: string): string | null {
  const others = rows.filter((r) => r.id !== currentOrderId)
  return (others.find((r) => r.packStatus !== 'OPEN') ?? others[0])?.id ?? null
}
