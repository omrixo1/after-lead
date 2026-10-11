import { CalendarClock } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import type { FulfillmentAppSettings } from '@/lib/app-settings-api'
import { orderFulfillmentConfigTypeForLabels } from '@/lib/cod-delivery-column-display'
import {
  resolveOrderDeliveryStatus,
  type FulfillmentConfigType,
} from '@/lib/order-delivery-status'
import {
  ORDER_DELIVERY_CHANNEL_HINT,
  orderDeliveryBadgeClass,
} from '@/lib/order-delivery-status-ui'
import type { CodConfirmationStatus, CodOrderConfirmation, ShopifyOrder } from '@/lib/shopify-api'
import { codShowsInternalDeliveryPipeline, dtf } from '@/pages/cod-confirmations/lib/cod-labels'
import { cn } from '@/lib/utils'

export type CodDeliveryStatusColumnProps = {
  order: ShopifyOrder
  conf: CodOrderConfirmation | undefined
  status: CodConfirmationStatus
  fulfillmentSettings: FulfillmentAppSettings | null
}

export function CodDeliveryStatusColumn({
  order,
  conf,
  status,
}: CodDeliveryStatusColumnProps) {
  const orderFulfillmentCtx = orderFulfillmentConfigTypeForLabels(
    order,
    conf,
  ) as FulfillmentConfigType | null
  const resolved = resolveOrderDeliveryStatus({
    fulfillmentConfigType: orderFulfillmentCtx,
    executionFulfillmentType: order.executionFulfillmentType,
    erpOrderStatus: order.erp_order_status,
    channelFulfillmentStatus: order.fulfillment_status,
    codStatus: status,
    deliveryType: conf?.deliveryType ?? null,
    internalDeliveryStatus: conf?.internalDeliveryStatus,
    codScheduledDeliveryAt: conf?.scheduledDeliveryAt,
  })

  return (
    <div className="flex min-w-0 flex-col items-end gap-0.5 py-0.5 leading-tight">
      <Badge
        variant="secondary"
        title={resolved.source === 'channel' ? ORDER_DELIVERY_CHANNEL_HINT : undefined}
        className={cn(
          'inline-flex h-5 max-w-[148px] truncate border-0 px-1.5 py-0 text-[10px] font-normal leading-none',
          orderDeliveryBadgeClass(resolved.code, resolved.source),
          resolved.source === 'channel' && 'opacity-80',
        )}
      >
        {resolved.label}
      </Badge>
      {codShowsInternalDeliveryPipeline(status) &&
      conf?.deliveryType === 'internal' &&
      resolved.code === 'scheduled' &&
      conf.scheduledDeliveryAt ? (
        <span
          className="inline-flex w-max max-w-[132px] items-center justify-end gap-1 whitespace-nowrap text-[10px] font-medium tabular-nums text-violet-700 dark:text-violet-200"
          title={dtf.format(new Date(conf.scheduledDeliveryAt))}
        >
          <CalendarClock className="size-3 shrink-0 opacity-80" aria-hidden />
          <span>{dtf.format(new Date(conf.scheduledDeliveryAt))}</span>
        </span>
      ) : null}
    </div>
  )
}
