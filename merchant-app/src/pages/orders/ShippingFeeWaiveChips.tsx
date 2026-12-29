import { SHIPPING_FEE_WAIVE_REASONS, type ShippingFeeWaiveReason } from '@afterlead/shared'

import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const LABEL: Record<ShippingFeeWaiveReason, MessageKey> = {
  commercial: 'confirmationQueue.delivery.waive.commercial',
  shopify_error: 'confirmationQueue.delivery.waive.shopify',
  loyal: 'confirmationQueue.delivery.waive.loyal',
}

export function ShippingFeeWaiveChips({
  onPick,
  disabled,
}: {
  onPick: (reason: ShippingFeeWaiveReason) => void
  disabled?: boolean
}) {
  const { t } = useI18n()
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
      <span className="text-body-xs text-content-secondary">{t('confirmationQueue.delivery.waiveHint')}</span>
      {SHIPPING_FEE_WAIVE_REASONS.map((reason) => (
        <button
          key={reason}
          type="button"
          disabled={disabled}
          onClick={() => onPick(reason)}
          className={cn(
            'rounded-md bg-fill px-1.5 py-0.5 text-body-xs text-content-secondary hover:text-content',
            disabled && 'opacity-60',
          )}
        >
          {t(LABEL[reason])}
        </button>
      ))}
    </div>
  )
}
