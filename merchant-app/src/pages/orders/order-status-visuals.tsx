import {
  BadgeCheck,
  CalendarClock,
  CircleCheck,
  CircleCheckBig,
  CirclePause,
  CircleX,
  ClipboardCheck,
  Clock,
  Hourglass,
  MapPin,
  Package,
  PackageCheck,
  PackageMinus,
  PackageX,
  PhoneOff,
  Repeat,
  RotateCcw,
  SearchX,
  Store,
  TriangleAlert,
  Truck,
  Undo2,
  Warehouse,
  type LucideIcon,
} from 'lucide-react'

import {
  LIFECYCLE_MUTED,
  LIFECYCLE_PROGRESS,
  LIFECYCLE_SOFT_TONE,
  softTone,
  type LifecycleProgress,
  type SoftTone,
} from '@afterlead/ui'

import type { MessageKey } from '@/lib/i18n'
import { API_TO_UI_STATUS, type OrderStatusApi } from '@/lib/orders-api'
import type { OrderUiStatus } from '@/pages/orders/order-actions'
import { cn } from '@/lib/utils'

export type { LifecycleProgress }

export const ORDER_STATUS_ICON: Record<OrderStatusApi, LucideIcon> = {
  PENDING: Clock,
  CONFIRMED: CircleCheck,
  AWAITING_STOCK: Hourglass,
  AWAITING_PARCEL: Hourglass,
  AT_FULFILLMENT: Warehouse,
  PACKING: Package,
  READY_TO_SHIP: PackageCheck,
  POSTPONED: CalendarClock,
  SHIPPED: Truck,
  OUT_FOR_DELIVERY: MapPin,
  DELIVERY_FAILED: TriangleAlert,
  DELIVERED: CircleCheckBig,
  PAID: BadgeCheck,
  CANCELLED: CircleX,
  RETURN_IN_TRANSIT: Undo2,
  RETURNED: PackageX,
  UNREACHABLE: PhoneOff,
  ON_HOLD: CirclePause,
  PARTIALLY_DELIVERED: PackageMinus,
  LOST: SearchX,
  STORE_PICKUP: Store,
  RETURN_REQUESTED: RotateCcw,
  EXCHANGE_REQUESTED: Repeat,
  RETURN_QC: ClipboardCheck,
}

export function OrderStatusIcon({ status, className }: { status: OrderStatusApi; className?: string }) {
  const Icon = ORDER_STATUS_ICON[status] ?? Clock
  return <Icon aria-hidden className={className} />
}

export function statusTone(status: OrderStatusApi): SoftTone {
  return (LIFECYCLE_SOFT_TONE[status] as SoftTone | undefined) ?? 'neutral'
}

export function statusProgress(status: OrderStatusApi): LifecycleProgress {
  return LIFECYCLE_PROGRESS[status] ?? 'incomplete'
}

export function statusMuted(status: OrderStatusApi): boolean {
  return LIFECYCLE_MUTED.has(status)
}

/** 8px dot in the stage colour (workflow) or the lifecycle tone. */
export function StatusDot({ status, color, className }: { status: OrderStatusApi; color?: string | null; className?: string }) {
  const tone = softTone[statusTone(status)].dot
  return (
    <span
      aria-hidden
      className={cn('size-2 shrink-0 rounded-full', !color && tone, className)}
      style={color ? { background: color } : undefined}
    />
  )
}

export const ORDER_UI_STATUS_LABEL_KEY: Record<OrderUiStatus, MessageKey> = {
  pending: 'orders.pending',
  confirmed: 'orders.confirmedSingular',
  fulfillment: 'orders.atFulfillment',
  stock: 'orders.stockShort',
  parcel: 'orders.parcelShort',
  packing: 'orders.packingSingular',
  ready: 'orders.ready',
  rescheduled: 'orders.rescheduledSingular',
  shipped: 'orders.shippedSingular',
  delivering: 'orders.inDeliveryNow',
  deliveryFailed: 'orders.deliveryFailedSingular',
  delivered: 'orders.deliveredSingular',
  returnPending: 'orders.returnPending',
  cancelled: 'orders.cancelledSingular',
  returnReceived: 'orders.returnReceived',
  paid: 'orders.paidSingular',
  unreachable: 'orders.unreachableSingular',
  storePickup: 'orders.storePickup',
  returnRequested: 'orders.returnRequested',
  exchangeRequested: 'orders.exchangeRequested',
  returnQc: 'orders.returnQc',
  onHold: 'orders.onHold',
  partiallyDelivered: 'orders.partiallyDelivered',
  lost: 'orders.lost',
}

export function orderStatusLabelKey(status: OrderStatusApi): MessageKey {
  return ORDER_UI_STATUS_LABEL_KEY[API_TO_UI_STATUS[status] as OrderUiStatus] ?? 'orders.pending'
}
