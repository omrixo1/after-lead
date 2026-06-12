import { academySuccessBgSoft } from '@/lib/academy-ui'
import type { ShopifyOrder } from '@/lib/shopify-api'
import { cn } from '@/lib/utils'

export type OrderDeliveryStatusSource = 'pack_pick' | 'cod' | 'erp' | 'channel' | 'fc'

export function orderDeliveryDisplayLabel(order: ShopifyOrder): string {
  return order.delivery?.label ?? order.fulfillment_status ?? '—'
}

export function orderDeliveryIsChannelReported(order: ShopifyOrder): boolean {
  return order.delivery?.source === 'channel'
}

/** Classes badge colonne Livraison (All Orders) — alignées sur cod-labels pipeline. */
export function orderDeliveryBadgeClass(
  code: string | undefined,
  source: OrderDeliveryStatusSource | undefined,
): string {
  if (source === 'channel') {
    return cn(
      'border border-border/70 bg-muted/50 text-muted-foreground dark:bg-muted/30',
    )
  }
  const c = (code ?? '').toLowerCase()
  if (c === 'delivered' || c === 'shipped' || c === 'handed_to_carrier') {
    return academySuccessBgSoft
  }
  if (c === 'scheduled') {
    return 'bg-violet-100 text-violet-900 dark:bg-violet-950/35 dark:text-violet-100'
  }
  if (c === 'out_for_delivery') {
    return 'bg-blue-100 text-blue-900 dark:bg-blue-950/35 dark:text-blue-100'
  }
  if (c === 'returned') {
    return 'bg-orange-100 text-orange-900 dark:bg-orange-950/35 dark:text-orange-100'
  }
  if (c === 'cancelled' || c === 'failed' || c === 'fc_dispatch_error') {
    return 'bg-rose-100 text-rose-900 dark:bg-rose-950/35 dark:text-rose-100'
  }
  if (
    c === 'pending' ||
    c === 'pending_handover' ||
    c === 'pending_fc_dispatch' ||
    c === 'not_in_pipeline'
  ) {
    return 'bg-amber-100 text-amber-950 dark:bg-amber-950/35 dark:text-amber-100'
  }
  return 'bg-slate-100 text-slate-700 dark:bg-muted dark:text-muted-foreground'
}

export const ORDER_DELIVERY_CHANNEL_HINT =
  'Statut rapporté par le canal (non vérifié ERP)'
