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
  /** Rate cards compare in points (« ↗ +19,5 pts »), not a relative %. */
  deltaUnit?: 'pct' | 'pts'
  deltaInvert?: boolean
  /** Numeric current used only for Nouveau vs — when delta is null. */
  deltaBase?: number | null
  /** Previous-period value — required for correct « Nouveau » vs % change. */
  deltaPrevious?: number | null
  /** When false, hide the delta chip entirely (no comparison period). */
  deltaCompare?: boolean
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
  /** Thin stacked bar under the delta (rate denominator parts). */
  composition?: Array<{ key: string; color: string; value: number }>
}

function deltaPill(
  delta: number | null | undefined,
  current: number,
  previous: number | null | undefined,
  invert: boolean,
  newLabel: string,
  unit: 'pct' | 'pts',
  ptsLabel: string,
  locale: string,
): { text: string; className: string } | null {
  if (unit === 'pts') {
    if (delta == null || !Number.isFinite(delta)) return null
    const nf = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
    if (delta === 0) {
      return { text: `0 ${ptsLabel}`, className: 'bg-surface-secondary text-content-secondary' }
    }
    const up = delta > 0
    const good = invert ? !up : up
    return {
      text: `${up ? '↗' : '↘'} ${up ? '+' : '−'}${nf.format(Math.abs(delta))} ${ptsLabel}`,
      className: good
        ? 'bg-[color-mix(in_srgb,var(--chart-delta-up)_12%,transparent)] text-[color:var(--chart-delta-up)]'
        : 'bg-[color-mix(in_srgb,var(--chart-delta-down)_12%,transparent)] text-[color:var(--chart-delta-down)]',
    }
  }
  const resolved = resolveAnalyticsDelta(delta, current, previous)
  if (resolved.kind === 'none') return null
  const chip = formatAnalyticsDeltaChip(resolved, newLabel)
  if (chip.tone === 'neutral') {
    return {
      text: chip.text,
      className: 'bg-surface-secondary text-content-secondary',
    }
  }
  const good = invert ? chip.tone === 'down' : chip.tone === 'up'
  return {
    text: chip.text,
    className: good
      ? 'bg-[color-mix(in_srgb,var(--chart-delta-up)_12%,transparent)] text-[color:var(--chart-delta-up)]'
      : 'bg-[color-mix(in_srgb,var(--chart-delta-down)_12%,transparent)] text-[color:var(--chart-delta-down)]',
  }
}

/**
 * Shopify MetricCard — ~150 px: title, value, delta pill, 48 px full-bleed spark.
 */
export function MetricCard({
  title,
  definition,
  value,
  delta,
  deltaUnit = 'pct',
  deltaInvert = false,
  deltaBase,
  deltaPrevious,
  deltaCompare = true,
  series,
  sparkKind = 'line',
  staggerIndex = 0,
  href,
  onExport,
  onHide,
  loading,
  className,
  rolling = true,
  composition,
}: MetricCardProps) {
  const { t, locale } = useI18n()
  const numberLocale = locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en-GB' : 'fr-TN'
  const navigate = useNavigate()
  const base =
    deltaBase != null && Number.isFinite(deltaBase)
      ? deltaBase
      : typeof value === 'number' && Number.isFinite(value)
        ? value
        : value != null && value !== '' && value !== '—'
          ? 1
          : 0
  const pill = deltaCompare
    ? deltaPill(delta, base, deltaPrevious, deltaInvert, t('home.delta.new'), deltaUnit, t('orders.kpi.pts'), numberLocale)
    : null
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
        'group relative flex h-[150px] flex-col overflow-hidden transition-colors',
        href && 'cursor-pointer hover:bg-black/[0.03] dark:hover:bg-white/[0.04]',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2 px-4 pb-1 pt-3">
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

      <div className="flex min-h-0 flex-1 flex-col px-4">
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
        {/* Composition on its own line under the value (6 px), before the delta pill. */}
        {!loading && !empty && composition && composition.some((p) => p.value > 0) ? (
          <div
            className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-surface-secondary"
            aria-hidden
          >
            {composition
              .filter((p) => p.value > 0)
              .map((p) => {
                const total = composition.reduce((s, x) => s + Math.max(0, x.value), 0) || 1
                return (
                  <span
                    key={p.key}
                    className="h-full"
                    style={{ width: `${(p.value / total) * 100}%`, background: p.color }}
                  />
                )
              })}
          </div>
        ) : null}
        {!loading ? (
          pill ? (
            <span
              className={cn(
                'mt-1 inline-flex w-fit items-center rounded-full px-2 py-0.5 text-body-xs font-medium leading-4 tabular-nums',
                pill.className,
              )}
            >
              {pill.text}
            </span>
          ) : null
        ) : loading && deltaCompare ? (
          <span className="skeleton-bar mt-1 inline-block h-4 w-14 rounded-full" aria-hidden />
        ) : null}
      </div>

      {/* Full-bleed spark under the body — never when the value is empty (« — »). */}
      <div className="mt-auto w-full shrink-0">
        {loading ? (
          <div className="skeleton-bar h-12 w-full rounded-none" aria-hidden />
        ) : empty ? null : (
          <MetricSparkline
            series={series ?? []}
            kind={sparkKind}
            staggerIndex={staggerIndex}
            defer
            emptyLabel={undefined}
          />
        )}
      </div>
    </div>
  )
}
