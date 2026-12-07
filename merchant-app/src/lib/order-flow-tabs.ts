import type { MessageKey } from '@/lib/i18n'
import type { OrderStatusApi } from '@/lib/orders-api'
import { flowStepCount, ORDER_FLOW_STEPS, type OrderFlowStep } from '@/lib/order-flow'
import type { OrdersCountsResponse } from '@/lib/orders-api'

/** Primary order-list flow tabs (rest live under « Plus »). */
export type OrderFlowTabId =
  | 'toConfirm'
  | 'pending'
  | 'rescheduled'
  | 'unreachable'
  | 'awaitingStock'
  | 'awaitingParcel'
  | 'notReleased'
  | 'toPrepare'
  | 'toPack'
  | 'toLabel'
  | 'ready'
  | 'inDelivery'
  | 'releaseBlocked'
  | 'scheduled'

export type OrderFlowTabDef = {
  id: OrderFlowTabId
  /** i18n label (static fallback tabs). */
  labelKey?: MessageKey
  /** Resolved label (stage-generated tabs: the stage's own, possibly renamed, name). */
  label?: string
  /** API statuses listed under this tab (comma-joined in the URL). */
  statuses: readonly OrderStatusApi[]
  /** Optional sidebar/cockpit flow step that must match this tab’s count. */
  flowStep?: OrderFlowStep
  /** `released=0|1` query for warehouse handoff split. */
  released?: '0' | '1'
  /** Bloquées: shipmentLastError set, not released. */
  releaseBlocked?: boolean
  /** `scheduled=1|0`: held « livrer plus tard » orders only / every other order. */
  scheduled?: '0' | '1'
  /** Hide when warehouse release mode is AUTO_ON_CONFIRM. */
  hideWhenAutoRelease?: boolean
}

export const PARCEL_FLOW_TABS: readonly OrderFlowTabDef[] = [
  {
    id: 'toConfirm',
    labelKey: 'orders.flow.toConfirm',
    statuses: ORDER_FLOW_STEPS.toConfirm,
    flowStep: 'toConfirm',
  },
  {
    id: 'awaitingParcel',
    labelKey: 'orders.parcelShort',
    statuses: ORDER_FLOW_STEPS.awaitingParcel,
    flowStep: 'awaitingParcel',
  },
  {
    id: 'toLabel',
    labelKey: 'orders.flow.toLabel',
    statuses: ORDER_FLOW_STEPS.toLabel,
    flowStep: 'toLabel',
    scheduled: '0',
  },
  {
    id: 'ready',
    labelKey: 'orders.ready',
    statuses: ORDER_FLOW_STEPS.readyForCourier,
    flowStep: 'readyForCourier',
  },
  {
    id: 'inDelivery',
    labelKey: 'orders.flow.inDelivery',
    statuses: ORDER_FLOW_STEPS.inDelivery,
  },
] as const

export const CLASSIC_FLOW_TABS: readonly OrderFlowTabDef[] = [
  {
    id: 'toConfirm',
    labelKey: 'orders.flow.toConfirm',
    statuses: ORDER_FLOW_STEPS.toConfirm,
    flowStep: 'toConfirm',
  },
  {
    id: 'awaitingStock',
    labelKey: 'orders.stockShort',
    statuses: ['AWAITING_STOCK'],
  },
  {
    id: 'notReleased',
    labelKey: 'orders.flow.notReleased',
    statuses: ['CONFIRMED'],
    released: '0',
    hideWhenAutoRelease: true,
  },
  {
    id: 'toPrepare',
    labelKey: 'orders.flow.toPrepare',
    statuses: ['CONFIRMED'],
    released: '1',
  },
  {
    id: 'toPack',
    labelKey: 'orders.packing',
    statuses: ORDER_FLOW_STEPS.toPack,
    flowStep: 'toPack',
  },
  {
    id: 'ready',
    labelKey: 'orders.ready',
    statuses: ORDER_FLOW_STEPS.readyForCourier,
    flowStep: 'readyForCourier',
  },
  {
    id: 'inDelivery',
    labelKey: 'orders.flow.inDelivery',
    statuses: ORDER_FLOW_STEPS.inDelivery,
  },
] as const

/** Strip-end / Plus filter for release failures (all reservation modes). */
export const RELEASE_BLOCKED_TAB: OrderFlowTabDef = {
  id: 'releaseBlocked',
  labelKey: 'orders.flow.releaseBlocked',
  statuses: ['CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL'],
  releaseBlocked: true,
}

/** « Programmées »: confirmed « livrer plus tard » orders held until their release day (all modes). */
export const SCHEDULED_TAB: OrderFlowTabDef = {
  id: 'scheduled',
  labelKey: 'orders.flow.scheduled',
  statuses: ['CONFIRMED'],
  scheduled: '1',
}

export const FLOW_TAB_IDS = new Set<string>([
  ...PARCEL_FLOW_TABS.map((t) => t.id),
  ...CLASSIC_FLOW_TABS.map((t) => t.id),
  SCHEDULED_TAB.id,
  RELEASE_BLOCKED_TAB.id,
])

export type WarehouseReleaseModeUi = 'AUTO_ON_CONFIRM' | 'BATCH_SCHEDULE' | 'MANUAL'

export function flowTabsForMode(
  parcelOnly: boolean,
  releaseMode: WarehouseReleaseModeUi = 'MANUAL',
): readonly OrderFlowTabDef[] {
  const base = parcelOnly ? PARCEL_FLOW_TABS : CLASSIC_FLOW_TABS
  const filtered =
    releaseMode === 'AUTO_ON_CONFIRM'
      ? base.filter((t) => !t.hideWhenAutoRelease)
      : base
  return [...filtered, SCHEDULED_TAB, RELEASE_BLOCKED_TAB]
}

export function flowTabById(
  parcelOnly: boolean,
  id: string | null | undefined,
  releaseMode: WarehouseReleaseModeUi = 'MANUAL',
): OrderFlowTabDef | null {
  if (!id) return null
  return flowTabsForMode(parcelOnly, releaseMode).find((t) => t.id === id) ?? null
}

/** Expand a flow tab id into comma-joined API statuses; else `null` (caller maps UI→API). */
export function statusesForListFilter(
  parcelOnly: boolean,
  stage: string,
  releaseMode: WarehouseReleaseModeUi = 'MANUAL',
): string | null {
  if (stage === 'all' || !stage) return null
  if (stage === 'returns') return 'returns'
  const flow = flowTabById(parcelOnly, stage, releaseMode)
  if (flow) return flow.statuses.join(',')
  return null
}

export function flowTabCount(
  counts: OrdersCountsResponse | null | undefined,
  tab: OrderFlowTabDef,
): number {
  if (!counts) return 0
  if (tab.releaseBlocked) return counts.releaseBlocked ?? 0
  if (tab.scheduled === '1') return counts.scheduled ?? 0
  if (tab.released === '0') return counts.confirmedUnreleased ?? 0
  if (tab.released === '1') return counts.confirmedReleased ?? 0
  if (tab.flowStep) return flowStepCount(counts, tab.flowStep)
  return tab.statuses.reduce((sum, s) => sum + (counts.byStatus[s] ?? 0), 0)
}

/**
 * UI stages that must not also appear under « Plus » (already represented on the strip).
 * Reportée / unreachable stay available under Plus for a narrower filter.
 */
export function flowStripUiStatuses(
  parcelOnly: boolean,
  releaseMode: WarehouseReleaseModeUi = 'MANUAL',
): Set<string> {
  const out = new Set<string>(['pending', 'ready', 'shipped', 'delivering', 'confirmed'])
  for (const tab of flowTabsForMode(parcelOnly, releaseMode)) out.add(tab.id)
  if (parcelOnly) out.add('parcel')
  else {
    out.add('stock')
    out.add('packing')
  }
  return out
}
