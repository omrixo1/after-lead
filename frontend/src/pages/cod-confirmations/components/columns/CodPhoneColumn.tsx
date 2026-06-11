import { COD_FLAGGED_CLIENT_TEXT_CLASS } from '@/lib/cod-blacklist-ui'
import type { CodOrderConfirmation, ShopifyOrder } from '@/lib/shopify-api'
import { codRowEffectivePhoneRaw, formatPhoneForTable } from '@/pages/cod-confirmations/lib/cod-labels'
import { cn } from '@/lib/utils'

export type CodPhoneColumnProps = {
  order: ShopifyOrder
  conf: CodOrderConfirmation | undefined
}

export function CodPhoneColumn({ order, conf }: CodPhoneColumnProps) {
  const phone = codRowEffectivePhoneRaw(order, conf)
  const formatted = formatPhoneForTable(phone)
  const flagged = Boolean(order.blacklisted_customer)
  if (!formatted) {
    return <span className="text-muted-foreground">—</span>
  }
  return (
    <a
      href={formatted.href}
      className={cn(
        'inline-flex max-w-full items-center justify-end gap-1 font-mono text-[11px] font-semibold tabular-nums underline-offset-2 hover:underline',
        flagged
          ? cn(COD_FLAGGED_CLIENT_TEXT_CLASS, 'hover:text-[#C25555] dark:hover:text-[#F0B8B8]')
          : 'text-slate-900 hover:text-[#1F2937] dark:text-foreground dark:hover:text-primary',
      )}
      title={phone}
    >
      {formatted.prefix ? (
        <span
          className={cn(
            'text-[10px] font-medium',
            flagged ? COD_FLAGGED_CLIENT_TEXT_CLASS : 'text-[#1F2937] dark:text-primary',
          )}
        >
          {formatted.prefix}
        </span>
      ) : null}
      <span>{formatted.number}</span>
    </a>
  )
}
