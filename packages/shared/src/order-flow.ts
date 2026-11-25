/**
 * Canonical order flow: the ONE definition of which order stages exist, in which
 * order, in which group, and for which reservation mode. Settings › Order workflow,
 * the Orders tabs and the Home cards are all generated from the merchant's stage
 * list through these helpers (stage `enabled` flag + this order).
 *
 *   SHELF:       Pending → Postponed → Confirmed (À préparer) → Awaiting stock → Packing
 *                → Ready to ship → Shipped → Out for delivery → Delivered → COD collected
 *                | Delivery failed → Return in progress → Returned | Cancelled
 *   PARCEL_ONLY: Pending → Postponed → Awaiting parcel → To label → Ready to ship → Shipped → …
 *
 * The WMS on/off toggle changes NOTHING here: only the reservation mode does.
 */

export type FlowMode = 'SHELF' | 'PARCEL_ONLY'

export type FlowGroup =
  | 'confirmation'
  | 'preparation'
  | 'shipping'
  | 'delivery'
  | 'closing'
  | 'other'

export const FLOW_GROUPS: readonly FlowGroup[] = [
  'confirmation',
  'preparation',
  'shipping',
  'delivery',
  'closing',
  'other',
]

/** Minimal stage shape the flow helpers need (API stage rows satisfy it). */
export type FlowStageLike = {
  globalStatus: string
  /** Null = valid in both modes. Only the system "To label" twin (CONFIRMED) uses PARCEL_ONLY. */
  modeScope?: string | null
}

type FlowMeta = {
  rank: number
  group: FlowGroup
  /** Statuses that only exist in one reservation mode. */
  mode?: FlowMode
  /** Only relevant when the merchant uses a fulfillment center. */
  needsFulfillment?: true
}

const FLOW_META: Record<string, FlowMeta> = {
  PENDING: { rank: 10, group: 'confirmation' },
  POSTPONED: { rank: 20, group: 'confirmation' },
  UNREACHABLE: { rank: 25, group: 'confirmation' },
  ON_HOLD: { rank: 28, group: 'confirmation' },
  AWAITING_PARCEL: { rank: 32, group: 'preparation', mode: 'PARCEL_ONLY' },
  // CONFIRMED is the shelf "À préparer"; its PARCEL_ONLY twin is "To label" (see flowRank).
  CONFIRMED: { rank: 35, group: 'preparation' },
  AWAITING_STOCK: { rank: 40, group: 'preparation', mode: 'SHELF' },
  PACKING: { rank: 50, group: 'preparation', mode: 'SHELF' },
  READY_TO_SHIP: { rank: 60, group: 'shipping' },
  AT_FULFILLMENT: { rank: 65, group: 'shipping', needsFulfillment: true },
  SHIPPED: { rank: 70, group: 'shipping' },
  OUT_FOR_DELIVERY: { rank: 80, group: 'delivery' },
  DELIVERED: { rank: 90, group: 'delivery' },
  PARTIALLY_DELIVERED: { rank: 95, group: 'delivery' },
  DELIVERY_FAILED: { rank: 100, group: 'delivery' },
  RETURN_IN_TRANSIT: { rank: 110, group: 'delivery' },
  PAID: { rank: 120, group: 'closing' },
  RETURNED: { rank: 130, group: 'closing' },
  CANCELLED: { rank: 140, group: 'closing' },
  LOST: { rank: 150, group: 'closing' },
}

/** Rank of the PARCEL_ONLY "To label" twin: right after Awaiting parcel. */
const TO_LABEL_RANK = 34

const OTHER_RANK = 200

function metaOf(status: string): FlowMeta {
  return FLOW_META[status] ?? { rank: OTHER_RANK, group: 'other' }
}

/** Position of a stage in the canonical flow (lower = earlier). */
export function flowRank(stage: FlowStageLike): number {
  if (stage.globalStatus === 'CONFIRMED' && stage.modeScope === 'PARCEL_ONLY') return TO_LABEL_RANK
  return metaOf(stage.globalStatus).rank
}

export function flowGroup(stage: FlowStageLike): FlowGroup {
  return metaOf(stage.globalStatus).group
}

/** Reservation mode a stage is tied to (null = both). */
export function flowStageMode(stage: FlowStageLike): FlowMode | null {
  if (stage.modeScope === 'SHELF' || stage.modeScope === 'PARCEL_ONLY') return stage.modeScope
  return metaOf(stage.globalStatus).mode ?? null
}

/** Mode scope a NEW stage on this status must get (so mode-only statuses stay mode-only). */
export function defaultModeScopeForStatus(status: string): FlowMode | null {
  return metaOf(status).mode ?? null
}

export function stageActiveInMode(stage: FlowStageLike, mode: FlowMode): boolean {
  const scope = flowStageMode(stage)
  return scope === null || scope === mode
}

/** True for stages that only make sense when a fulfillment center is used. */
export function stageNeedsFulfillment(stage: FlowStageLike): boolean {
  return metaOf(stage.globalStatus).needsFulfillment === true
}

/** Sort comparator: canonical flow order, then the merchant's own order within a status. */
export function compareFlowStages<T extends FlowStageLike & { position: number }>(a: T, b: T): number {
  return flowRank(a) - flowRank(b) || a.position - b.position
}

/** Statuses merged into a single « In delivery » tab (counts shown separately in its tooltip). */
export const IN_DELIVERY_STATUSES = ['SHIPPED', 'OUT_FOR_DELIVERY'] as const
