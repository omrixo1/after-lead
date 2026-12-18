import type { ReactNode } from 'react'
import type { LinePackDisplay } from '@afterlead/shared'
import { Package } from 'lucide-react'

import { dt } from '@/components/data-table'
import { SkeletonBar } from '@afterlead/ui'
import { useI18n } from '@/lib/i18n'
import { moneyLabel } from '@/lib/orders-api'
import { fullLineTitleTooltip, shortVariantLabel } from '@/lib/variant-display'
import { formatPct } from '@/pages/orders/LinePackBadges'
import { cn } from '@/lib/utils'

export type OrderLineSummaryProps = {
  product: string
  variant: string | null
  qty: number
  unitPrice?: number
  currency?: string
  discountPct?: number
  packDisplay: LinePackDisplay
  grossLabel?: string
  netLabel?: string
  imageUrl?: string | null
  sku?: string | null
  isBundle?: boolean
  bundleCount?: number
  showPreparedChip?: boolean
  preparedReady?: number
  preparedNeed?: number
  preparedLoading?: boolean
  /** Compact list / card row: qty chip + thumb + titles (+ optional trailing). No price column. */
  density?: 'full' | 'compact'
  trailing?: ReactNode
  className?: string
}

function qtyChipLabel(
  packDisplay: LinePackDisplay,
  qty: number,
  t: (key: 'orderDrawer.packQty' | 'orderDrawer.qtyMult', vars: { n: number }) => string,
): string {
  if (packDisplay.packN && packDisplay.packN > 1) {
    return t('orderDrawer.packQty', { n: packDisplay.packN })
  }
  const n = packDisplay.qtyN && packDisplay.qtyN > 1 ? packDisplay.qtyN : Math.max(1, qty)
  return t('orderDrawer.qtyMult', { n })
}

export function OrderLineSummary({
  product,
  variant,
  qty,
  unitPrice = 0,
  currency = 'TND',
  discountPct = 0,
  packDisplay,
  grossLabel,
  netLabel,
  imageUrl,
  sku,
  isBundle,
  bundleCount,
  showPreparedChip,
  preparedReady = 0,
  preparedNeed = 1,
  preparedLoading,
  density = 'full',
  trailing,
  className,
}: OrderLineSummaryProps) {
  const { t } = useI18n()
  const compact = density === 'compact'
  const chip = qtyChipLabel(packDisplay, qty, t)
  const unitLabel = moneyLabel(unitPrice, currency)
  const discounted = discountPct > 0
  const showPrice = !compact && netLabel != null
  const distinguishing = variant ? shortVariantLabel(product, variant) : null
  const primary = distinguishing ?? product
  const showProductSub = Boolean(distinguishing)
  const tooltip = fullLineTitleTooltip(product, variant, sku)

  return (
    <div
      title={tooltip || undefined}
      className={cn(
        'grid items-start gap-2.5',
        showPrice ? 'grid-cols-[auto_44px_minmax(0,1fr)_auto]' : 'grid-cols-[auto_36px_minmax(0,1fr)_auto]',
        className,
      )}
    >
      <span
        className={cn(
          'inline-flex h-5 shrink-0 items-center justify-center rounded-md bg-surface-secondary px-1.5 text-label-sm font-semibold tabular-nums text-content',
          compact && 'h-[22px] min-w-[28px]',
        )}
      >
        {chip}
      </span>

      <div
        className={cn(
          'relative shrink-0 overflow-hidden rounded-lg bg-surface-secondary shadow-[0_0_0_1px_rgba(0,0,0,0.07)] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.08)]',
          compact ? 'size-9' : 'size-11',
        )}
      >
        {imageUrl ? (
          <img src={imageUrl} alt="" className="size-full object-cover" />
        ) : (
          <span className="flex size-full items-center justify-center text-content-secondary">
            <Package className={compact ? 'size-3.5' : 'size-4'} strokeWidth={1.75} aria-hidden />
          </span>
        )}
      </div>

      <div className="min-w-0">
        <p className={cn('truncate font-medium text-content', compact ? 'text-body-md' : undefined)}>
          {primary}
        </p>
        {showProductSub ? (
          <p className="mt-0.5 truncate text-body-sm text-content-secondary">{product}</p>
        ) : null}
        {!compact ? (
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
        ) : null}
      </div>

      {showPrice ? (
        <div className={cn('min-w-[88px] text-end tabular-nums', dt.nums)}>
          <span className="block text-body-xs text-content-secondary">
            {t('orderDrawer.unitTimesQty', { unit: unitLabel, qty })}
          </span>
          <span className="block font-semibold text-content">{netLabel}</span>
          {discounted && grossLabel ? (
            <s className="block text-body-xs font-normal text-content-secondary">{grossLabel}</s>
          ) : null}
        </div>
      ) : (
        <div className="flex shrink-0 items-center self-center">{trailing}</div>
      )}
    </div>
  )
}
