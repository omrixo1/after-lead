import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  ChevronDown,
  MoreHorizontal,
  Package,
  Printer,
  Truck,
} from 'lucide-react'

import { MOTION_SPRING, useMotionEnabled } from '@afterlead/ui'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useI18n } from '@/lib/i18n'
import { formatMoneyTn } from '@/pages/home/home-format'
import { cn } from '@/lib/utils'

export type LotGroupHeaderStatus =
  | 'OPEN'
  | 'CLOSED'
  | 'HANDED_OVER'
  | 'DONE'
  | 'CANCELLED'
  | null

export type LotGroupHeaderProps = {
  /** null = groupe « Sans lot ». */
  lotId: string | null
  lotRef: string
  status?: LotGroupHeaderStatus
  carrierName?: string | null
  warehouseName?: string | null
  orderCount: number
  codSum?: number | null
  currency?: string
  collapsed: boolean
  onToggle: () => void
  /** Sélection groupe (table commandes). */
  checked?: boolean
  indeterminate?: boolean
  onCheckChange?: (checked: boolean) => void
  showCheckbox?: boolean
  /** Actions principales. */
  onPrintBordereaux?: () => void
  onPrintLotLabel?: () => void
  onOpenLot?: () => void
  onAddOrders?: () => void
  onCancelLot?: () => void
  onAssignToLot?: () => void
  canAssignToLot?: boolean
  className?: string
}

/** Couleur bordure gauche stable à partir du nom transporteur. */
export function carrierAccentColor(carrierName: string | null | undefined): string {
  const name = (carrierName ?? '').trim()
  if (!name) return '#a3a3a3'
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  const hues = [210, 160, 25, 280, 340, 190, 45]
  const hue = hues[h % hues.length]!
  return `hsl(${hue} 55% 42%)`
}

export function formatLotCod(
  amount: number,
  locale: string,
  currency = 'TND',
): string {
  const loc = locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en-GB' : 'fr-TN'
  if (currency === 'TND') return formatMoneyTn(amount, loc)
  return new Intl.NumberFormat(loc, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(amount) + ` ${currency}`
}

/** Contenu visuel 52px — réutilisable table / drawer. */
export function LotGroupHeaderBar({
  lotId,
  lotRef,
  status = null,
  carrierName,
  warehouseName,
  orderCount,
  codSum,
  currency = 'TND',
  collapsed,
  onToggle,
  checked = false,
  indeterminate = false,
  onCheckChange,
  showCheckbox = false,
  onPrintBordereaux,
  onPrintLotLabel,
  onOpenLot,
  onAddOrders,
  onCancelLot,
  onAssignToLot,
  canAssignToLot = false,
  className,
}: LotGroupHeaderProps) {
  const { t, locale } = useI18n()
  const motionEnabled = useMotionEnabled()
  const isLot = Boolean(lotId)
  const rawCarrier = (carrierName ?? '').trim()
  const carrierLabel =
    rawCarrier &&
    rawCarrier !== '—' &&
    rawCarrier.toLowerCase() !== 'none' &&
    rawCarrier.toLowerCase() !== 'null'
      ? rawCarrier
      : t('lots.noCarrier')
  const accent = isLot ? carrierAccentColor(rawCarrier && carrierLabel !== t('lots.noCarrier') ? rawCarrier : null) : 'transparent'
  const parcelLabel = t('lots.parcelsCount', { count: orderCount })
  const codLabel =
    codSum != null && Number.isFinite(codSum)
      ? t('lots.groupCod', { amount: formatLotCod(codSum, locale, currency) })
      : null

  return (
    <div
      role="button"
      tabIndex={0}
      aria-expanded={!collapsed}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onToggle()
        }
      }}
      className={cn(
        'flex h-[52px] w-full cursor-pointer items-center gap-2.5 px-3 select-none',
        'bg-neutral-50 dark:bg-neutral-900',
        'border-b border-neutral-200/80 dark:border-white/[0.08]',
        'hover:bg-neutral-100/80 dark:hover:bg-neutral-900/80',
        className,
      )}
      style={isLot ? { borderLeft: `3px solid ${accent}` } : { borderLeft: '3px solid transparent' }}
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
          transition={
            motionEnabled
              ? { ...MOTION_SPRING.snappy, duration: 0.15 }
              : { duration: 0 }
          }
          className="inline-flex"
        >
          <ChevronDown className="size-4" />
        </motion.span>
      </span>

      <span
        className={cn(
          'inline-flex size-7 shrink-0 items-center justify-center rounded-lg',
          isLot
            ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
            : 'bg-neutral-200 text-neutral-600 dark:bg-white/10 dark:text-neutral-300',
        )}
      >
        <Package className="size-3.5" />
      </span>

      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
        {isLot ? (
          <>
            <span className="text-[13px] font-semibold tracking-tight text-neutral-900 dark:text-white">
              {lotRef}
            </span>
            {status ? (
              <span
                className={cn(
                  'inline-flex h-5 items-center rounded-full px-2 text-[10px] font-semibold uppercase tracking-wide',
                  status === 'OPEN'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                    : status === 'CLOSED'
                      ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200'
                      : 'bg-neutral-200 text-neutral-700 dark:bg-white/10 dark:text-neutral-300',
                )}
              >
                {t(`lots.status.${status}` as never)}
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1 text-[12px] text-neutral-600 dark:text-neutral-300">
              <Truck className="size-3 opacity-70" />
              {carrierLabel}
            </span>
            {warehouseName ? (
              <>
                <span className="text-neutral-300 dark:text-neutral-600">·</span>
                <span className="text-[12px] text-neutral-600 dark:text-neutral-300">
                  {warehouseName}
                </span>
              </>
            ) : null}
            <span className="text-neutral-300 dark:text-neutral-600">·</span>
            <span className="text-[12px] font-medium tabular-nums text-neutral-800 dark:text-neutral-100">
              {parcelLabel}
            </span>
            {codLabel ? (
              <>
                <span className="text-neutral-300 dark:text-neutral-600">·</span>
                <span className="text-[12px] font-medium tabular-nums text-neutral-800 dark:text-neutral-100">
                  {codLabel}
                </span>
              </>
            ) : null}
          </>
        ) : (
          <>
            <span className="text-[13px] font-semibold tracking-tight text-neutral-800 dark:text-neutral-100">
              {t('lots.ungrouped')}
            </span>
            <span className="text-neutral-300 dark:text-neutral-600">·</span>
            <span className="text-[12px] font-medium tabular-nums">{parcelLabel}</span>
            <span className="text-neutral-300 dark:text-neutral-600">—</span>
            <span className="text-[12px] text-neutral-500 dark:text-neutral-400">
              {t('lots.ungroupedHintShort')}
            </span>
          </>
        )}
      </div>

      <div
        className="ms-auto flex shrink-0 items-center gap-1.5"
        onClick={(e) => e.stopPropagation()}
      >
        {isLot ? (
          <>
            {onPrintBordereaux ? (
              <button
                type="button"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 text-[12px] font-medium text-neutral-800 hover:bg-neutral-50 dark:border-white/10 dark:bg-white/[0.06] dark:text-neutral-100 dark:hover:bg-white/10"
                onClick={onPrintBordereaux}
              >
                <Printer className="size-3.5" />
                {t('lots.printBordereaux')}
              </button>
            ) : null}
            {onPrintLotLabel ? (
              <button
                type="button"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 text-[12px] font-medium text-neutral-800 hover:bg-neutral-50 dark:border-white/10 dark:bg-white/[0.06] dark:text-neutral-100 dark:hover:bg-white/10"
                onClick={onPrintLotLabel}
              >
                <Package className="size-3.5" />
                {t('lots.printLotLabel')}
              </button>
            ) : null}
            {(onOpenLot || onAddOrders || onCancelLot) ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  className="inline-flex size-8 items-center justify-center rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 dark:border-white/10 dark:bg-white/[0.06] dark:hover:bg-white/10"
                  aria-label={t('orders.actionsCol')}
                >
                  <MoreHorizontal className="size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {onOpenLot ? (
                    <DropdownMenuItem
                      onSelect={() => onOpenLot()}
                    >
                      {t('lots.openLot')}
                    </DropdownMenuItem>
                  ) : null}
                  {onAddOrders ? (
                    <DropdownMenuItem onSelect={() => onAddOrders()}>
                      {t('lots.addOrders')}
                    </DropdownMenuItem>
                  ) : null}
                  {onCancelLot ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="text-red-600 focus:text-red-600"
                        onSelect={() => onCancelLot()}
                      >
                        {t('lots.cancel')}
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </>
        ) : canAssignToLot && onAssignToLot ? (
          <button
            type="button"
            className="inline-flex h-8 items-center rounded-lg bg-neutral-900 px-2.5 text-[12px] font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-100"
            onClick={onAssignToLot}
          >
            {t('lots.assignBulkPack')}
          </button>
        ) : null}
        {isLot && lotId && onOpenLot == null ? (
          <Link
            to={`/app/orders/lots?lot=${encodeURIComponent(lotId)}`}
            className="sr-only"
          >
            {lotRef}
          </Link>
        ) : null}
      </div>
    </div>
  )
}

/** Ligne table pleine largeur (colSpan). */
export function LotGroupHeaderRow({
  colSpan,
  ...props
}: LotGroupHeaderProps & { colSpan: number }) {
  return (
    <tr className="group/lot-header">
      <td colSpan={colSpan} className="p-0 align-middle">
        <LotGroupHeaderBar {...props} />
      </td>
    </tr>
  )
}
