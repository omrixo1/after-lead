import type { OrderStatus } from '@prisma/client'

/**
 * Map Shipper `contact_task_status` (and related tokens) → After Lead status.
 * Public docs only show `"called"`; dashboard confirmation-stats also mention
 * confirmed / failed / closed_unreachable. Unknown tokens leave the order alone.
 */
export type ShipperContactOutcome = {
  status: OrderStatus | null
  reasonCode:
    | 'confirmedByShipper'
    | 'cancelledByShipper'
    | 'unreachableByShipper'
    | 'recallByShipper'
    | null
}

function token(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s-]+/g, '_')
}

const CONFIRMED = new Set([
  'confirmed',
  'confirm',
  'success',
  'succeeded',
  'ok',
  'done',
  'accepted',
  'validated',
])
const CANCELLED = new Set([
  'canceled',
  'cancelled',
  'rejected',
  'refuse',
  'refused',
  'failed',
  'closed_failed',
])
const UNREACHABLE = new Set([
  'unreachable',
  'closed_unreachable',
  'no_answer',
  'noanswer',
  'unavailable',
])
const RECALL = new Set([
  'callback',
  'call_back',
  'recall',
  'postponed',
  'reschedule',
  'later',
])
/** Still in progress — do not transition. */
const PENDING = new Set([
  'called',
  'calling',
  'pending',
  'in_progress',
  'inprogress',
  'queued',
  'open',
  'new',
])

export function mapShipperContactTask(raw: string | null | undefined): ShipperContactOutcome {
  if (!raw?.trim()) return { status: null, reasonCode: null }
  const t = token(raw)
  if (PENDING.has(t)) return { status: null, reasonCode: null }
  if (CONFIRMED.has(t) || t.includes('confirm')) {
    return { status: 'CONFIRMED', reasonCode: 'confirmedByShipper' }
  }
  if (CANCELLED.has(t) || t.includes('cancel') || t.includes('reject')) {
    return { status: 'CANCELLED', reasonCode: 'cancelledByShipper' }
  }
  if (UNREACHABLE.has(t) || t.includes('unreachable')) {
    return { status: 'UNREACHABLE', reasonCode: 'unreachableByShipper' }
  }
  if (RECALL.has(t) || t.includes('callback') || t.includes('recall')) {
    return { status: 'POSTPONED', reasonCode: 'recallByShipper' }
  }
  return { status: null, reasonCode: null }
}
