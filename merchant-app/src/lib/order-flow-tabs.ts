import type { MessageKey } from '@/lib/i18n'
import type { OrderStatusApi } from '@/lib/orders-api'
import { flowStepCount, ORDER_FLOW_STEPS, type OrderFlowStep } from '@/lib/order-flow'
import type { OrdersCountsResponse } from '@/lib/orders-api'

/** Primary order-list flow tabs (rest live under « Plus »). */
export type OrderFlowTabId =
  | 'toConfirm'
  | 'awaitingStock'
  | 'awaitingParcel'
  | 'toPrepare'
  | 'toPack'
  | 'toLabel'
  | 'ready'
  | 'inDelivery'

export type OrderFlowTabDef = {
  id: OrderFlowTabId
  labelKey: MessageKey
  /** API statuses listed under this tab (comma-joined in the URL). */
  statuses: readonly OrderStatusApi[]
  /** Optional sidebar/cockpit flow step that must match this tab’s count. */
  flowStep?: OrderFlowStep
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
    id: 'toPrepare',
    labelKey: 'orders.flow.toPrepare',
    statuses: ['CONFIRMED'],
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

export const FLOW_TAB_IDS = new Set<string>([
  ...PARCEL_FLOW_TABS.map((t) => t.id),
  ...CLASSIC_FLOW_TABS.map((t) => t.id),
])

export function flowTabsForMode(parcelOnly: boolean): readonly OrderFlowTabDef[] {
  return parcelOnly ? PARCEL_FLOW_TABS : CLASSIC_FLOW_TABS
}

export function flowTabById(
  parcelOnly: boolean,
  id: string | null | undefined,
): OrderFlowTabDef | null {
  if (!id) return null
  return flowTabsForMode(parcelOnly).find((t) => t.id === id) ?? null
}

/** Expand a flow tab id into comma-joined API statuses; else `null` (caller maps UI→API). */
export function statusesForListFilter(
  parcelOnly: boolean,
  stage: string,
): string | null {
  if (stage === 'all' || !stage) return null
  if (stage === 'returns') return 'returns'
  const flow = flowTabById(parcelOnly, stage)
  if (flow) return flow.statuses.join(',')
  return null
}

export function flowTabCount(
  counts: OrdersCountsResponse | null | undefined,
  tab: OrderFlowTabDef,
): number {
  if (!counts) return 0
  if (tab.flowStep) return flowStepCount(counts, tab.flowStep)
  return tab.statuses.reduce((sum, s) => sum + (counts.byStatus[s] ?? 0), 0)
}

/**
 * UI stages that must not also appear under « Plus » (already represented on the strip).
 * Reportée / unreachable stay available under Plus for a narrower filter.
 */
export function flowStripUiStatuses(parcelOnly: boolean): Set<string> {
  const out = new Set<string>(['pending', 'ready', 'shipped', 'delivering', 'confirmed'])
  for (const tab of flowTabsForMode(parcelOnly)) out.add(tab.id)
  if (parcelOnly) out.add('parcel')
  else {
    out.add('stock')
    out.add('packing')
  }
  return out
}
