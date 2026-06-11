import { Clock, Package, StickyNote, Truck, UserRound } from 'lucide-react'

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { FulfillmentAppSettings } from '@/lib/app-settings-api'
import type { CodConfirmationStatus, CodOrderConfirmation, ShopifyOrder } from '@/lib/shopify-api'
import {
  codDeliveryColumnUiLabel,
  getCodDeliveryColumnDisplay,
  isCodDeliveryFulfillmentCenter,
} from '@/lib/cod-delivery-column-display'
import { deliveryMenuToneClass } from '@/pages/cod-confirmations/lib/cod-labels'
import { cn } from '@/lib/utils'

export type CodDeliveryBadgeProps = {
  order: ShopifyOrder
  conf: CodOrderConfirmation | undefined
  status: CodConfirmationStatus
  deliveryDropdownOptions: Array<'internal' | 'externe' | 'fulfillment'>
  fulfillmentSettings: FulfillmentAppSettings | null
}

export function CodDeliveryBadge({
  order,
  conf,
  status,
  deliveryDropdownOptions,
  fulfillmentSettings,
}: CodDeliveryBadgeProps) {
  const d = getCodDeliveryColumnDisplay(order, conf, deliveryDropdownOptions)
  const deliveryFc = isCodDeliveryFulfillmentCenter(order, d, deliveryDropdownOptions)
  const deliveryLabel = codDeliveryColumnUiLabel(d, order, conf, fulfillmentSettings)
  const availFrom = conf?.deliveryAvailableFrom?.trim()
  const availTo = conf?.deliveryAvailableTo?.trim()
  const availNote = conf?.deliveryAvailableNote?.trim()
  const hasAvailRange = Boolean(availFrom && availTo)
  const noteOnlyInternal = d === 'internal' && !hasAvailRange && Boolean(availNote)
  const showNoteHint = d === 'internal' && Boolean(availNote) && (hasAvailRange || noteOnlyInternal)
  const displayClass = cn(
    'inline-flex min-h-7 min-w-[108px] max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium shadow-xs',
    'cursor-default opacity-95',
    deliveryMenuToneClass(d, { fulfillmentCenter: deliveryFc }),
  )
  const labelInner = (
    <span className="inline-flex min-w-0 items-center gap-1 truncate">
      {d === 'internal' ? (
        <UserRound className="size-3 shrink-0 opacity-80" aria-hidden />
      ) : deliveryFc ? (
        <Package className="size-3 shrink-0 opacity-80" aria-hidden />
      ) : d === 'shipper' ? (
        <Truck className="size-3 shrink-0 opacity-80" aria-hidden />
      ) : null}
      <span className="truncate">{deliveryLabel}</span>
      {d === 'internal' && hasAvailRange ? (
        <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap font-normal text-muted-foreground">
          <Clock className="size-3 opacity-90" aria-hidden />
          <span className="tabular-nums">
            {availFrom}–{availTo}
          </span>
        </span>
      ) : null}
      {showNoteHint && availNote ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              tabIndex={0}
              className="inline-flex shrink-0 rounded-sm p-0.5 text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
              aria-label={`Note client : ${availNote}`}
            >
              <StickyNote className="size-3" aria-hidden />
            </button>
          </TooltipTrigger>
          <TooltipContent side="top" className="max-w-[252px] text-xs">
            {availNote}
          </TooltipContent>
        </Tooltip>
      ) : null}
    </span>
  )
  const availSuffix =
    d === 'internal' && hasAvailRange
      ? ` Créneau client ${availFrom}–${availTo}.`
      : d === 'internal' && noteOnlyInternal && availNote
        ? ` Note client : ${availNote}.`
        : ''
  const deliveryAriaLabel =
    status === 'confirmed'
      ? `Livraison figée : commande COD confirmée. ${d == null ? 'À définir.' : deliveryLabel}${availSuffix}`
      : d == null
        ? 'Mode de livraison à définir au stade Pack & Pick (plusieurs modes actifs)'
        : `Mode de livraison : ${deliveryLabel} (lecture seule dans le tableau)${availSuffix}`
  return (
    <div className="flex min-w-0 max-w-[min(100%,252px)] flex-row flex-nowrap items-center gap-x-1.5 py-0.5">
      <div className="shrink-0">
        <div className={displayClass} role="status" aria-label={deliveryAriaLabel}>
          {labelInner}
        </div>
      </div>
    </div>
  )
}
