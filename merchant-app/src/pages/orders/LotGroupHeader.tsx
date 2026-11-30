import { motion } from 'motion/react'
import { ChevronDown, Printer, Truck } from 'lucide-react'

import { formatMoney } from '@afterlead/shared'
import { MOTION_SPRING, useMotionEnabled } from '@afterlead/ui'
import { Button } from '@/components/ui/button'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export type LotGroupHeaderProps = {
  carrierName: string | null
  carrierKey: string | null
  /** Tunis calendar day of the lot, « 2026-11-30 ». */
  day: string
  orderCount: number
  codSum?: number | null
  currency?: string
  collapsed: boolean
  onToggle: () => void
  checked?: boolean
  indeterminate?: boolean
  onCheckChange?: (checked: boolean) => void
  showCheckbox?: boolean
  onPrintBordereau?: () => void
  onHandOver?: () => void
  printBusy?: boolean
  handOverBusy?: boolean
  className?: string
}

/** « 2026-11-30 » → « 30/11 ». */
export function lotDayLabel(day: string): string {
  const [, month, date] = day.split('-')
  return month && date ? `${date}/${month}` : day
}

function LotCarrierLogo({ carrierKey }: { carrierKey: string | null }) {
  if (!carrierKey || carrierKey === 'internal') {
    return (
      <span
        aria-hidden
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary dark:bg-primary/20"
      >
        <Truck className="size-4" />
      </span>
    )
  }
  const shipper = carrierKey === 'shipper'
  return (
    <span
      aria-hidden
      style={shipper ? { backgroundColor: '#7ddb40' } : undefined}
      className={cn(
        'inline-flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-black/5 dark:border-white/10',
        shipper ? '' : cn('p-1', appLogoBg(carrierKey), 'dark:bg-neutral-900'),
      )}
    >
      <img src={appLogoSrc(carrierKey)} alt="" className="size-full object-contain" loading="lazy" />
    </span>
  )
}

/**
 * Header of a lot in « Prêt à expédier »: livreur logo + name · day · parcels · COD, then the two actions
 * (print the bordereau, hand the lot over to the courier). Click = fold / unfold the lot's parcels.
 */
export function LotGroupHeaderBar({
  carrierName,
  carrierKey,
  day,
  orderCount,
  codSum,
  currency = 'TND',
  collapsed,
  onToggle,
  checked = false,
  indeterminate = false,
  onCheckChange,
  showCheckbox = false,
  onPrintBordereau,
  onHandOver,
  printBusy = false,
  handOverBusy = false,
  className,
}: LotGroupHeaderProps) {
  const { t } = useI18n()
  const motionEnabled = useMotionEnabled()
  const name = (carrierName ?? '').trim() || t('lots.noCarrier')
  const codLabel =
    codSum != null && Number.isFinite(codSum) ? t('lots.groupCod', { amount: formatMoney(codSum, currency) }) : null

  return (
    <div
      role="button"
      tabIndex={0}
      aria-expanded={!collapsed}
      aria-label={collapsed ? t('lots.expandGroup') : t('lots.collapseGroup')}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onToggle()
        }
      }}
      className={cn(
        'flex min-h-[52px] w-full cursor-pointer flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1.5 select-none',
        'bg-neutral-50 dark:bg-neutral-900',
        'border-b border-neutral-200/80 dark:border-white/[0.08]',
        'hover:bg-neutral-100/80 dark:hover:bg-neutral-900/80',
        className,
      )}
    >
      {showCheckbox ? (
        <input
          type="checkbox"
          checked={checked}
          ref={(el) => {
            if (el) el.indeterminate = Boolean(indeterminate)
          }}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => onCheckChange?.(e.target.checked)}
          aria-label={t('lots.selectGroup')}
          className="size-3.5 shrink-0 accent-neutral-900 dark:accent-neutral-100"
        />
      ) : null}

      <span className="inline-flex size-6 shrink-0 items-center justify-center text-neutral-600 dark:text-neutral-300">
        <motion.span
          animate={{ rotate: collapsed ? -90 : 0 }}
          transition={motionEnabled ? { ...MOTION_SPRING.snappy, duration: 0.15 } : { duration: 0 }}
          className="inline-flex"
        >
          <ChevronDown className="size-4" />
        </motion.span>
      </span>

      <div className="flex min-w-0 flex-1 items-center gap-2">
        <LotCarrierLogo carrierKey={carrierKey} />
        <span className="truncate text-[13px] font-semibold tracking-tight text-neutral-900 dark:text-white">
          {t('lot.title', { carrier: name, date: lotDayLabel(day) })}
        </span>
        <span className="shrink-0 text-[12px] font-medium tabular-nums text-neutral-700 dark:text-neutral-200">
          · {t('lots.parcelsCount', { count: orderCount })}
        </span>
        {codLabel ? (
          <span className="hidden shrink-0 text-[12px] font-medium tabular-nums text-neutral-700 sm:inline dark:text-neutral-200">
            · {codLabel}
          </span>
        ) : null}
      </div>

      <div className="ms-auto flex shrink-0 items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
        {onPrintBordereau ? (
          <Button type="button" variant="secondary" size="sm" loading={printBusy} onClick={onPrintBordereau}>
            <Printer />
            {t('lot.printBordereau')}
          </Button>
        ) : null}
        {onHandOver ? (
          <Button type="button" size="sm" loading={handOverBusy} onClick={onHandOver}>
            <Truck />
            {t('lot.handOver')}
          </Button>
        ) : null}
      </div>
    </div>
  )
}

/** Full-width table row (colSpan). */
export function LotGroupHeaderRow({ colSpan, ...props }: LotGroupHeaderProps & { colSpan: number }) {
  return (
    <tr className="group/lot-header">
      <td colSpan={colSpan} className="p-0 align-middle">
        <LotGroupHeaderBar {...props} />
      </td>
    </tr>
  )
}
