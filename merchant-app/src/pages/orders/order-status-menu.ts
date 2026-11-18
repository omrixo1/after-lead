import type { MessageKey } from '@/lib/i18n'
import { ALLOWED_TRANSITIONS_API, type OrderStatusApi } from '@/lib/orders-api'
import type { WorkflowStage } from '@/lib/workflow-api'
import type { OrderAction, OrderActionId } from '@/pages/orders/order-actions'

/** Actions that move the order to a status without carrying `toStatus` (dedicated endpoints). */
const IMPLIED_TARGET: Partial<Record<OrderActionId, OrderStatusApi>> = {
  send_packing: 'PACKING',
  send_shipper: 'AT_FULFILLMENT',
  receive_return: 'RETURNED',
  cancel_shipment: 'CONFIRMED',
  cancel_shipper: 'CONFIRMED',
}

export const NEXT_STATUS_HINT: Partial<Record<OrderActionId, MessageKey>> = {
  confirm: 'ordersUi.next.hint.confirm',
  postpone: 'ordersUi.next.hint.postpone',
  mark_unreachable: 'ordersUi.next.hint.unreachable',
  cancel: 'ordersUi.next.hint.cancel',
  send_packing: 'ordersUi.next.hint.packing',
  send_shipper: 'ordersUi.next.hint.shipper',
  mark_store_pickup: 'ordersUi.next.hint.storePickup',
  mark_delivered: 'ordersUi.next.hint.delivered',
  request_return: 'ordersUi.next.hint.requestReturn',
  request_exchange: 'ordersUi.next.hint.requestExchange',
  accept_exchange: 'ordersUi.next.hint.acceptExchange',
  withdraw_request: 'ordersUi.next.hint.withdraw',
  start_return: 'ordersUi.next.hint.startReturn',
  receive_return: 'ordersUi.next.hint.receiveReturn',
  reactivate: 'ordersUi.next.hint.reactivate',
  cancel_shipment: 'ordersUi.next.hint.cancelShipment',
  cancel_shipper: 'ordersUi.next.hint.cancelShipper',
}

/** Logistics statuses are reached through stations only, never by a stage move. */
const STATION_ONLY = new Set<OrderStatusApi>(['AT_FULFILLMENT', 'PACKING', 'READY_TO_SHIP', 'SHIPPED'])

export type NextStatusEntry = {
  key: string
  status: OrderStatusApi
  label: string
  color: string | null
  hint: MessageKey
  destructive: boolean
} & ({ kind: 'action'; action: OrderAction } | { kind: 'move'; stageId: string })

export function actionTarget(action: OrderAction): OrderStatusApi | null {
  return action.toStatus ?? IMPLIED_TARGET[action.id] ?? null
}

/**
 * Next statuses offered by the status pill: transitions allowed by the
 * workflow graph (with their dialogs), then custom workflow stages
 * (siblings of the current status, or non-default stages of a target).
 */
export function buildNextStatuses({
  current,
  currentStageId,
  actions,
  stages,
  stageLabel,
  statusLabel,
  reservationMode,
}: {
  current: OrderStatusApi | undefined
  currentStageId: string | null | undefined
  actions: OrderAction[]
  stages: WorkflowStage[]
  stageLabel: (stage: WorkflowStage) => string
  statusLabel: (status: OrderStatusApi) => string
  reservationMode?: 'SHELF' | 'PARCEL_ONLY'
}): NextStatusEntry[] {
  const graph = new Set(current ? ALLOWED_TRANSITIONS_API[current] ?? [] : [])
  const enabled = stages.filter((s) => s.enabled)
  const defaultStage = (status: OrderStatusApi) =>
    enabled.find((s) => s.globalStatus === status && s.isDefault) ?? enabled.find((s) => s.globalStatus === status)

  const entries: NextStatusEntry[] = []
  const targets = new Set<OrderStatusApi>()
  for (const action of actions) {
    const target = actionTarget(action)
    const hint =
      action.id === 'confirm' && reservationMode === 'PARCEL_ONLY'
        ? ('ordersUi.next.hint.confirmParcel' as MessageKey)
        : NEXT_STATUS_HINT[action.id]
    if (!target || !hint || target === current) continue
    if (action.toStatus && current && !graph.has(target)) continue
    if (targets.has(target)) continue
    targets.add(target)
    const stage = defaultStage(target)
    entries.push({
      kind: 'action',
      key: `action:${action.id}`,
      status: target,
      label: stage ? stageLabel(stage) : statusLabel(target),
      color: stage?.color ?? null,
      hint,
      destructive: Boolean(action.destructive),
      action,
    })
  }

  for (const stage of enabled) {
    if (stage.id === currentStageId || STATION_ONLY.has(stage.globalStatus)) continue
    const sibling = stage.globalStatus === current && (Boolean(currentStageId) || !stage.isDefault)
    const extraTarget = targets.has(stage.globalStatus) && stage.id !== defaultStage(stage.globalStatus)?.id
    if (!sibling && !extraTarget) continue
    entries.push({
      kind: 'move',
      key: `move:${stage.id}`,
      status: stage.globalStatus,
      label: stageLabel(stage),
      color: stage.color ?? null,
      hint: sibling ? 'ordersUi.next.hint.sameStatus' : 'ordersUi.next.hint.customStage',
      destructive: false,
      stageId: stage.id,
    })
  }
  return entries
}
