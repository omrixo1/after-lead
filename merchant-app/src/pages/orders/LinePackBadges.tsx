import {
  linePackDisplay,
  type LinePackDisplay,
  type LinePackDisplayInput,
  type OfferChoice,
} from '@afterlead/shared'

import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

function formatPct(n: number) {
  const r = Math.round(n * 10) / 10
  return Number.isInteger(r) ? String(r) : r.toFixed(1)
}

const pillClass =
  'inline-flex h-5 items-center rounded-md px-1.5 text-label-sm font-medium'

/** Shared Pack ×N / ×N / −% pills (drawer line, banner, articles popover, mobile card). */
export function LinePackBadges({
  display,
  className,
}: {
  display: LinePackDisplay
  className?: string
}) {
  const { t } = useI18n()
  if (!display.packN && !display.qtyN && !(display.discountPct && display.discountPct > 0)) {
    return null
  }
  return (
    <span className={cn('inline-flex flex-wrap items-center gap-1.5', className)}>
      {display.packN && display.packN > 1 ? (
        <span className={cn(pillClass, 'bg-surface-secondary text-content')}>
          {t('orderDrawer.packQty', { n: display.packN })}
        </span>
      ) : null}
      {display.qtyN && display.qtyN > 1 ? (
        <span className={cn(pillClass, 'bg-surface-secondary text-content')}>
          {t('orderDrawer.qtyMult', { n: display.qtyN })}
        </span>
      ) : null}
      {display.discountPct && display.discountPct > 0 ? (
        <span className={cn(pillClass, 'bg-success-soft text-success-strong')}>
          {t('orderDrawer.lineDiscount', { pct: formatPct(display.discountPct) })}
        </span>
      ) : null}
    </span>
  )
}

/** Compute display then render — used when the caller has the line + offer choices. */
export function LinePackBadgesFromLine({
  line,
  choices,
  className,
}: {
  line: LinePackDisplayInput
  choices?: OfferChoice[]
  className?: string
}) {
  return <LinePackBadges display={linePackDisplay(line, choices)} className={className} />
}

export { linePackDisplay, formatPct }
