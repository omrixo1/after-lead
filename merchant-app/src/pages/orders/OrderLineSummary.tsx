import type { LinePackDisplay } from '@afterlead/shared'

import { dt } from '@/components/data-table'
import { SkeletonBar } from '@afterlead/ui'
import { useI18n } from '@/lib/i18n'
import { moneyLabel } from '@/lib/orders-api'
import { formatPct } from '@/pages/orders/LinePackBadges'
import { cn } from '@/lib/utils'

export type OrderLineSummaryProps = {
  product: string
  variant: string | null
  qty: number
  unitPrice: number
  currency: string
  discountPct: number
  packDisplay: LinePackDisplay
  grossLabel: string
  netLabel: string
  imageUrl?: string | null
  isBundle?: boolean
  bundleCount?: number
  showPreparedChip?: boolean
  preparedReady?: number
  preparedNeed?: number
  preparedLoading?: boolean
  className?: string
}

const thumbChipClass =
  'absolute -end-1 -top-1 max-w-[calc(100%+4px)] truncate rounded-md bg-content px-1 py-0.5 text-details font-semibold text-card shadow-sm'

export function OrderLineSummary({
  product,
  variant,
  qty,
  unitPrice,
  currency,
  discountPct,
  packDisplay,
  grossLabel,
  netLabel,
  imageUrl,
  isBundle,
  bundleCount,
  showPreparedChip,
  preparedReady = 0,
  preparedNeed = 1,
  preparedLoading,
  className,
}: OrderLineSummaryProps) {
  const { t } = useI18n()

  const thumbLabel =
    packDisplay.packN && packDisplay.packN > 1
      ? t('orderDrawer.packQty', { n: packDisplay.packN })
      : packDisplay.qtyN && packDisplay.qtyN > 1
        ? t('orderDrawer.qtyMult', { n: packDisplay.qtyN })
        : null

  const unitLabel = moneyLabel(unitPrice, currency)
  const discounted = discountPct > 0

  return (
    <div
      className={cn('grid items-start gap-3 grid-cols-[44px_1fr_auto]', className)}
    >
      <div className="relative size-11 shrink-0 overflow-hidden rounded-lg bg-surface-secondary shadow-[0_0_0_1px_rgba(0,0,0,0.07)] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.08)]">
        {imageUrl ? (
          <img src={imageUrl} alt="" className="size-full object-cover" />
        ) : (
          <span className="flex size-full items-center justify-center text-body-xs text-content-secondary">
            {(product || '?').slice(0, 2).toUpperCase()}
          </span>
        )}
        {thumbLabel ? (
          <span className={thumbChipClass}>{thumbLabel}</span>
        ) : (
          <em className="absolute -end-1.5 -top-1.5 inline-grid min-w-[18px] place-items-center rounded-full bg-content px-1 text-details font-semibold not-italic text-card">
            {qty}
          </em>
        )}
      </div>

      <div className="min-w-0">
        {variant ? (
          <p className="truncate font-medium text-content">{variant}</p>
        ) : (
          <p className="truncate font-medium text-content">{product}</p>
        )}
        {variant ? (
          <p className="mt-0.5 truncate text-body-sm text-content-secondary">{product}</p>
        ) : null}
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {discounted && packDisplay.discountPct && packDisplay.discountPct > 0 ? (
            <span className="inline-flex h-5 items-center rounded-md bg-success-soft px-1.5 text-label-sm font-medium text-success-strong">
              {t('orderDrawer.lineDiscount', { pct: formatPct(packDisplay.discountPct) })}
            </span>
          ) : null}
          {isBundle ? (
            <span className="inline-flex h-5 items-center rounded-md bg-caution-soft px-1.5 text-label-sm font-medium text-caution-strong">
              {bundleCount && bundleCount > 0
                ? t('packs.badgeCount', { count: bundleCount })
                : t('packs.badge')}
            </span>
          ) : null}
          {showPreparedChip ? (
            preparedLoading ? (
              <SkeletonBar width={120} className="!h-5" />
            ) : (
              <span className="inline-flex h-5 items-center rounded-md bg-success-soft px-1.5 text-label-sm font-medium text-success-strong">
                {t('orderDrawer.preparedBagsReady', {
                  ready: preparedReady,
                  need: Math.max(1, preparedNeed || 1),
                })}
              </span>
            )
          ) : null}
        </div>
      </div>

      <div className={cn('min-w-[88px] text-end tabular-nums', dt.nums)}>
        <span className="block text-body-xs text-content-secondary">
          {t('orderDrawer.unitTimesQty', { unit: unitLabel, qty })}
        </span>
        <span className="block font-semibold text-content">{netLabel}</span>
        {discounted ? (
          <s className="block text-body-xs font-normal text-content-secondary">{grossLabel}</s>
        ) : null}
      </div>
    </div>
  )
}