import { useState, type MouseEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  IconButton,
  RollingNumber,
  surface,
} from '@afterlead/ui'
import { ArrowUpRight, MoreHorizontal } from 'lucide-react'

import {
  MetricSparkline,
} from '@/components/analytics/MetricSparkline'
import type { MetricSparkKind, MetricSparkPoint } from '@/components/analytics/metric-spark-path'
import '@/components/analytics/metric-spark.css'
import { Tooltip as UiTooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { formatAnalyticsDeltaChip, resolveAnalyticsDelta } from '@/lib/analytics-delta'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export type { MetricSparkPoint, MetricSparkKind }

export type MetricCardProps = {
  title: string
  definition?: string
  value: string | number | null | undefined
  /** Relative delta % from (current − previous) ÷ previous; null → Nouveau / — */
  delta?: number | null
  deltaInvert?: boolean
  /** Numeric current used only for Nouveau vs — when delta is null. */
  deltaBase?: number | null
  /**
   * @deprecated Shown once in the page header / spark tooltip — not on every card.
   */
  compareLabel?: string | null
  series?: MetricSparkPoint[]
  /** count → bars when sparse; ratio → line with gaps; line/money → area line. */
  sparkKind?: MetricSparkKind
  /** Stagger draw animation across the grid (40 ms). */
  staggerIndex?: number
  href?: string
  onExport?: () => void
  onHide?: () => void
  loading?: boolean
  className?: string
  rolling?: boolean
}

function deltaTone(
  delta: number | null | undefined,
  current: number,
  invert: boolean,
  newLabel: string,
): { text: string; className: string } {
  const chip = formatAnalyticsDeltaChip(resolveAnalyticsDelta(delta, current), newLabel)
  if (chip.tone === 'neutral') return { text: chip.text, className: 'text-content-secondary' }
  const good = invert ? chip.tone === 'down' : chip.tone === 'up'
  return {
    text: chip.text,
    className: good ? 'text-[color:var(--chart-delta-up)]' : 'text-[color:var(--chart-delta-down)]',
  }
}

/**
 * Shopify MetricCard — clickable card, 24/500 value, delta chip only,
 * 56 px full-bleed pure-SVG sparkline (deferred after first paint).
 */
export function MetricCard({
  title,
  definition,
  value,
  delta,
  deltaInvert = false,
  deltaBase,
  series,
  sparkKind = 'line',
  staggerIndex = 0,
  href,
  onExport,
  onHide,
  loading,
  className,
  rolling = true,
}: MetricCardProps) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const base =
    deltaBase != null && Number.isFinite(deltaBase)
      ? deltaBase
      : typeof value === 'number' && Number.isFinite(value)
        ? value
        : value != null && value !== '' && value !== '—'
          ? 1
          : 0
  const tone = deltaTone(delta, base, deltaInvert, t('home.delta.new'))
  const empty = value == null || value === ''
  const [hidden, setHidden] = useState(false)

  if (hidden) return null

  const titleInner = (
    <span
      className={cn(
        'text-label text-content',
        definition && 'cursor-help border-b border-dotted border-content-secondary',
      )}
    >
      {title}
    </span>
  )

  function go(e?: MouseEvent) {
    if (!href) return
    // Don’t navigate when the ⋯ menu was the target.
    const el = e?.target as HTMLElement | undefined
    if (el?.closest('[data-metric-menu]')) return
    navigate(href)
  }

  return (
    <div
      role={href ? 'link' : undefined}
      tabIndex={href ? 0 : undefined}
      onClick={href ? go : undefined}
      onKeyDown={
        href
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                go()
              }
            }
          : undefined
      }
      className={cn(
        surface.card,
        'group relative flex h-full flex-col overflow-hidden transition-colors',
        href && 'cursor-pointer hover:bg-black/[0.03] dark:hover:bg-white/[0.04]',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2 p-4 pb-2">
        {definition ? (
          <UiTooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex max-w-[calc(100%-2.5rem)]" onClick={(e) => e.stopPropagation()}>
                {titleInner}
              </span>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-64">
              {definition}
            </TooltipContent>
          </UiTooltip>
        ) : (
          titleInner
        )}
        <div className="flex items-center gap-0.5" data-metric-menu onClick={(e) => e.stopPropagation()}>
          {href ? (
            <ArrowUpRight
              className="size-4 text-content-secondary opacity-0 transition-opacity group-hover:opacity-100"
              aria-hidden
            />
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton
                type="button"
                variant="tertiary"
                size="icon-sm"
                label={t('analyticsUi.menu.report')}
                icon={<MoreHorizontal className="size-4" aria-hidden />}
                className="size-7 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
              />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[11rem]">
              {href ? (
                <DropdownMenuItem onSelect={() => navigate(href)}>
                  {t('analyticsUi.menu.report')}
                </DropdownMenuItem>
              ) : null}
              {onExport ? (
                <DropdownMenuItem onSelect={() => onExport()}>{t('analyticsUi.menu.export')}</DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                onSelect={() => {
                  setHidden(true)
                  onHide?.()
                }}
              >
                {t('analyticsUi.menu.hide')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="flex flex-col gap-1 px-4">
        {/* typography-ignore — Shopify MetricCard value 24/500 */}
        <div className="min-h-[28px] text-[24px] font-medium leading-7 tracking-[-0.1px] tabular-nums text-content">
          {loading ? (
            <span className="skeleton-bar inline-block h-5 w-20" aria-hidden />
          ) : empty ? (
            <span className="text-content-secondary">—</span>
          ) : rolling ? (
            <RollingNumber value={value as string | number} />
          ) : (
            value
          )}
        </div>
        {!loading ? (
          <span className={cn('text-delta tabular-nums', tone.className)}>{tone.text}</span>
        ) : (
          <span className="skeleton-bar inline-block h-3 w-12" aria-hidden />
        )}
      </div>

      <div className="mt-auto pt-3">
        {loading ? (
          <div className="skeleton-bar h-14 w-full rounded-none" aria-hidden />
        ) : (
          <MetricSparkline
            series={series ?? []}
            kind={sparkKind}
            staggerIndex={staggerIndex}
            defer
            /* Never « Pas de données » when the KPI value itself exists (incl. 0). */
            emptyLabel={empty ? t('analyticsUi.noSpark') : undefined}
          />
        )}
      </div>
    </div>
  )
}
