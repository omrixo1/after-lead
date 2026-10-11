import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { COD_FLAGGED_CLIENT_TEXT_CLASS } from '@/lib/cod-blacklist-ui'
import { customerLabel, type ShopifyOrder } from '@/lib/shopify-api'
import { cn } from '@/lib/utils'

export type CodClientColumnProps = {
  order: ShopifyOrder
}

export function CodClientColumn({ order }: CodClientColumnProps) {
  const flagged = Boolean(order.blacklisted_customer)
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1">
      {flagged ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              className={cn('shrink-0 cursor-default', COD_FLAGGED_CLIENT_TEXT_CLASS)}
              aria-label="Client blacklisté"
            >
              ⛔
            </span>
          </TooltipTrigger>
          <TooltipContent side="bottom">Client blacklisté</TooltipContent>
        </Tooltip>
      ) : null}
      <span className={cn('min-w-0 truncate', flagged && COD_FLAGGED_CLIENT_TEXT_CLASS)}>
        {customerLabel(order)}
      </span>
    </span>
  )
}
