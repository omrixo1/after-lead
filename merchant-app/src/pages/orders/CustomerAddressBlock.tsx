import { Phone } from 'lucide-react'

import { statusTone } from '@/components/data-table'
import { AddressCard } from '@/components/address/AddressCard'
import { toAddressValue, type AddressValue } from '@/components/address/address-model'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

/** Patch sent to the API (same keys as the card). */
export type AddressPatch = Partial<AddressValue>

/**
 * Customer block of the confirmation card: name + badges on one line, then the shared delivery address card.
 */
export function CustomerAddressBlock({
  order,
  requireDelegation,
  onSave,
}: {
  order: {
    customerName: string
    phone2?: string | null
    shippingAddress: string
    shippingGov: string | null
    shippingCity: string
    shippingLocality?: string | null
    shippingLandmark?: string | null
    shippingZip?: string | null
    customerAddressRaw?: string | null
    history: { count: number; highRisk?: boolean; returnRate?: number; items?: Array<{ status?: string }> }
    probableDuplicate?: boolean
    phoneOrdersIn48h?: { count: number } | null
    externalChangedAt?: string | null
    relatedCount?: number
  }
  /** The order's carrier needs a délégation (picked from the list). */
  requireDelegation: boolean
  onSave: (patch: AddressPatch) => Promise<unknown> | void
}) {
  const { t } = useI18n()
  const history = order.history
  const badge = 'inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-medium'
  const returns = (history.items ?? []).filter((h) => h.status === 'RETURNED').length
  const historyText =
    history.count > 0
      ? t('confirmationQueue.customer.returning', { orders: history.count, returns }) +
        (history.highRisk ? t('confirmationQueue.customer.returnRate', { rate: history.returnRate ?? 0 }) : '')
      : ''

  return (
    <div className="min-w-0 space-y-2" data-testid="customer-block">
      <div className="flex h-8 items-center gap-2">
        <p className="min-w-0 shrink truncate text-[20px] font-semibold leading-tight text-neutral-900 dark:text-neutral-50" dir="auto">
          {order.customerName}
        </p>
        <div className="flex min-w-0 max-w-[65%] items-center gap-1.5 overflow-hidden">
          {history.count > 0 ? (
            <span
              title={historyText}
              className={cn(
                badge,
                'min-w-0 shrink truncate',
                history.highRisk
                  ? 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200'
                  : 'bg-neutral-100 text-neutral-700 dark:bg-white/[0.07] dark:text-neutral-200',
              )}
            >
              <span className="truncate">{historyText}</span>
            </span>
          ) : (
            <span className={cn(badge, 'bg-neutral-100 text-neutral-600 dark:bg-white/[0.07] dark:text-neutral-300')}>
              {t('confirmationQueue.customer.new')}
            </span>
          )}
          {order.probableDuplicate || (order.phoneOrdersIn48h?.count ?? 0) > 1 ? (
            <span className={cn(badge, 'bg-red-600 font-semibold text-white dark:bg-red-500')}>{t('orderDrawer.probableDuplicate')}</span>
          ) : null}
          {order.externalChangedAt ? (
            <span className={cn(badge, 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200')}>
              {t('orderDrawer.changedOnShop')}
            </span>
          ) : null}
          {(order.relatedCount ?? 0) > 0 ? (
            <span className={cn(badge, statusTone.amber)}>{t('confirmationQueue.customer.relatedCount', { count: order.relatedCount! + 1 })}</span>
          ) : null}
        </div>
        {order.phone2 ? (
          <span
            data-testid="customer-phone2"
            className="ms-auto inline-flex shrink-0 items-center gap-1 font-mono text-[13px] text-neutral-500 tabular-nums dark:text-neutral-400"
            dir="ltr"
          >
            <Phone className="size-3" aria-hidden />
            {order.phone2}
          </span>
        ) : null}
      </div>
      <AddressCard
        value={toAddressValue(order)}
        requireDelegation={requireDelegation}
        onSave={onSave}
        customerRaw={order.customerAddressRaw}
      />
    </div>
  )
}
