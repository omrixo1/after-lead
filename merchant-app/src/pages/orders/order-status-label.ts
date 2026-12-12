// i18n-ignore-file — shared status/stage label helper; callers pass t().
import type { SoftTone } from '@afterlead/ui'
import type { MessageKey } from '@/lib/i18n'
import type { StageLabelSource } from '@/lib/stage-label'
import type { OrderUiStatus } from '@/pages/orders/order-actions'
import { ORDER_UI_STATUS_LABEL_KEY } from '@/pages/orders/order-status-visuals'

type StageLabelFn = (stage: StageLabelSource) => string

type OrderLike = {
  status: string
  stageName?: string | null
  stageStatus?: string | null
  stageNameI18n?: StageLabelSource['nameI18n']
}

const STATUS_KEY = ORDER_UI_STATUS_LABEL_KEY as Record<string, MessageKey>

/** Same label the list row and drawer header must show. */
export function orderListStatusLabel(
  order: OrderLike,
  t: (key: MessageKey) => string,
  stageLabel: StageLabelFn,
  uiToApi: Record<string, string>,
): string {
  if (
    order.stageName &&
    (!order.stageStatus || order.stageStatus === (uiToApi[order.status] ?? order.status))
  ) {
    return stageLabel({
      name: order.stageName,
      globalStatus: order.stageStatus ?? null,
      nameI18n: order.stageNameI18n,
    })
  }
  const key = STATUS_KEY[order.status]
  return key ? t(key) : order.status
}

/** Status pill tone aligned with Commandes list rows. */
export const ORDER_ROW_STATUS_TONE: Record<OrderUiStatus, SoftTone> = {
  pending: 'warning',
  confirmed: 'info',
  fulfillment: 'info',
  stock: 'caution',
  parcel: 'caution',
  packing: 'info',
  ready: 'info',
  rescheduled: 'warning',
  shipped: 'info',
  delivering: 'info',
  deliveryFailed: 'caution',
  delivered: 'success',
  returnPending: 'warning',
  cancelled: 'neutral',
  returnReceived: 'neutral',
  paid: 'neutral',
  unreachable: 'neutral',
  storePickup: 'info',
  returnRequested: 'warning',
  exchangeRequested: 'warning',
  returnQc: 'caution',
  onHold: 'info',
  partiallyDelivered: 'info',
  lost: 'neutral',
}

export function orderRowStatusTone(order: OrderLike): SoftTone {
  return ORDER_ROW_STATUS_TONE[order.status as OrderUiStatus] ?? 'stone'
}
