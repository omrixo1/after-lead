import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Maximize2, MoreHorizontal, Table2 } from 'lucide-react'
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  FilterSelect,
  FilterSelectItem,
  HelpTooltip,
  Skeleton,
  surface,
} from '@afterlead/ui'

import {
  downloadChartCsv,
  downloadChartPng,
  type ChartSeriesDef,
} from '@/components/charts/chart-export'
import { formatChartCompact, formatChartCount, formatChartMoneyFull } from '@/components/charts/chart-format'
import { ChartLegend } from '@/components/charts/ChartLegend'
import { CHART_CSS_VARS, type ChartGroupBy } from '@/components/charts/chart-tokens'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const GROUP_KEY: Record<ChartGroupBy, MessageKey> = {
  none: 'chart.group.none',
  status: 'chart.group.status',
  boutique: 'chart.group.boutique',
  livreur: 'chart.group.livreur',
  channel: 'chart.group.channel',
  governorate: 'chart.group.governorate',
  agent: 'chart.group.agent',
}

export type ChartCardProps = {
  title: string
  /** Optional definition tooltip (dotted underline on title §8). */
  titleHelp?: string
  /** Short definition under the title (e.g. "Commandes livrées"). */
  subtitle?: ReactNode
  /** Big header value 20px/650 (§8). */
  headline?: ReactNode
  /** Signed delta percent shown next to headline. */
  delta?: number | null
  series: ChartSeriesDef[]
  data: Array<Record<string, unknown>>
  xKey?: string
  money?: boolean
  /** Chart body (ChartLine / ChartStackedBar). Receives hiddenKeys. */
  children: (ctx: { hiddenKeys: Set<string> }) => ReactNode
  loading?: boolean
  error?: string | null
  onRetry?: () => void
  empty?: boolean
  emptyMessage?: string
  groupBy?: ChartGroupBy
  groupByOptions?: ChartGroupBy[]
  onGroupByChange?: (next: ChartGroupBy) => void
  className?: string
  /** Filename stem for CSV/PNG exports. */
  exportName?: string
  height?: number
  /** Prefer under-chart legend (§8) instead of totals row under title. */
  legendBelow?: boolean
}

export function ChartCard({
  title,
  titleHelp,
  subtitle,
  headline,
  delta,
  series,
  data,
  xKey = 'day',
  money = false,
  children,
  loading,
  error,
  onRetry,
  empty,
  emptyMessage,
  groupBy,
  groupByOptions,
  onGroupByChange,
  className,
  exportName = 'chart',
  height = 240,
  legendBelow = true,
}: ChartCardProps) {
  const { t, locale } = useI18n()
  const cardRef = useRef<HTMLDivElement>(null)
  const [hidden, setHidden] = useState<Set<string>>(() => new Set())
  const [showTable, setShowTable] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)

  const totals = useMemo(() => {
    const map = new Map<string, number>()
    for (const s of series) {
      let sum = 0
      for (const row of data) sum += Number(row[s.key] ?? 0)
      map.set(s.key, sum)
    }
    return map
  }, [data, series])

  const isEmpty = empty ?? (data.length === 0 || series.every((s) => (totals.get(s.key) ?? 0) === 0))

  function toggleSeries(key: string) {
    setHidden((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else {
        // Keep at least one series visible.
        if (series.length - next.size <= 1) return prev
        next.add(key)
      }
      return next
    })
  }

  async function enterFullscreen() {
    const el = cardRef.current
    if (!el) return
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else {
        await el.requestFullscreen()
        setFullscreen(true)
      }
    } catch {
      setFullscreen((v) => !v)
    }
  }

  const body = (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="inline-flex items-center gap-1 text-[13px] font-semibold text-foreground">
            <span className={cn(titleHelp && 'border-b border-dotted border-muted-foreground')}>{title}</span>
            {titleHelp ? <HelpTooltip text={titleHelp} side="bottom" /> : null}
          </h3>
          {subtitle != null && subtitle !== '' ? (
            <p className="mt-0.5 text-[12px] text-muted-foreground">{subtitle}</p>
          ) : null}
          {headline != null || (delta != null && Number.isFinite(delta)) ? (
            <div className="mt-1 flex flex-wrap items-baseline gap-2">
              {headline != null ? (
                <p className="text-[20px] font-semibold leading-7 tabular-nums text-foreground">
                  {headline}
                </p>
              ) : null}
              {delta == null || !Number.isFinite(delta) ? (
                <p className="text-[12px] font-semibold tabular-nums text-muted-foreground">—</p>
              ) : delta === 0 ? (
                <p className="text-[12px] font-semibold tabular-nums text-muted-foreground">0%</p>
              ) : (
                <p
                  className="text-[12px] font-semibold tabular-nums"
                  style={{ color: delta > 0 ? CHART_CSS_VARS.deltaUp : CHART_CSS_VARS.deltaDown }}
                >
                  {delta > 0 ? '↗' : '↘'} {Math.abs(delta)}%
                </p>
              )}
            </div>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5">
          {groupByOptions && groupBy != null && onGroupByChange ? (
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-neutral-400">{t('chart.groupBy')}</span>
              <FilterSelect
                value={groupBy}
                onValueChange={(v) => onGroupByChange(v as ChartGroupBy)}
                aria-label={t('chart.groupBy')}
                className="h-7 min-w-[110px] text-[12px]"
              >
                {groupByOptions.map((opt) => (
                  <FilterSelectItem key={opt} value={opt}>
                    {t(GROUP_KEY[opt])}
                  </FilterSelectItem>
                ))}
              </FilterSelect>
            </div>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="inline-flex size-7 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                aria-label={t('chart.menu')}
              >
                <MoreHorizontal className="size-4" aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[200px]">
              <DropdownMenuItem
                onSelect={() => downloadChartCsv(exportName, data, xKey, series)}
                disabled={isEmpty || loading}
              >
                {t('chart.downloadCsv')}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => void downloadChartPng(exportName, cardRef.current)}
                disabled={isEmpty || loading}
              >
                {t('chart.downloadPng')}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void enterFullscreen()}>
                <Maximize2 className="size-3.5 opacity-70" aria-hidden />
                {t('chart.fullscreen')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setShowTable((v) => !v)}>
                <Table2 className="size-3.5 opacity-70" aria-hidden />
                {showTable ? t('chart.hideTable') : t('chart.showTable')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {!loading && !error && !isEmpty && !legendBelow ? (
        <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5">
          {series.map((s) => {
            const off = hidden.has(s.key)
            const total = totals.get(s.key) ?? 0
            const display = money
              ? formatChartCompact(total, { money: true, locale })
              : formatChartCount(total, locale)
            return (
              <li key={s.key}>
                <button
                  type="button"
                  onClick={() => toggleSeries(s.key)}
                  className={cn(
                    'inline-flex items-baseline gap-1.5 text-start transition-opacity',
                    off && 'opacity-40',
                  )}
                  aria-pressed={!off}
                >
                  <span
                    className="mt-1 size-2 shrink-0 rounded-full"
                    style={{ background: s.color }}
                    aria-hidden
                  />
                  <span className="text-[12px]" style={{ color: CHART_CSS_VARS.legend }}>
                    {s.label}
                  </span>
                  <span
                    className="text-[12.5px] font-semibold tabular-nums text-foreground"
                    title={money ? formatChartMoneyFull(total) : undefined}
                  >
                    {display}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}

      <div className="mt-3 min-h-0 flex-1">
        {loading ? (
          <ChartSkeleton height={height} />
        ) : error ? (
          <div className="flex h-full min-h-[160px] flex-col items-center justify-center gap-2 text-center">
            <p className="text-[13px] text-neutral-500">{error}</p>
            {onRetry ? (
              <Button type="button" size="sm" variant="secondary" onClick={onRetry}>
                {t('chart.retry')}
              </Button>
            ) : null}
          </div>
        ) : isEmpty ? (
          <div className="flex h-full min-h-[160px] items-center justify-center">
            <p className="text-[13px] text-neutral-500">
              {emptyMessage ?? t('chart.empty')}
            </p>
          </div>
        ) : (
          children({ hiddenKeys: hidden })
        )}
      </div>

      {!loading && !error && !isEmpty && legendBelow ? (
        <ChartLegend series={series} hiddenKeys={hidden} onToggle={toggleSeries} />
      ) : null}

      {showTable && !loading && !isEmpty ? (
        <div className="mt-3 max-h-48 overflow-auto rounded-lg border border-surface-border">
          <table className="w-full text-left text-[12px]">
            <thead className="sticky top-0 bg-neutral-50 dark:bg-neutral-950">
              <tr>
                <th className="px-2 py-1.5 font-medium text-neutral-500">{xKey}</th>
                {series.map((s) => (
                  <th key={s.key} className="px-2 py-1.5 font-medium text-neutral-500">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((row, i) => (
                <tr key={i} className="border-t border-neutral-100 dark:border-neutral-800">
                  <td className="px-2 py-1 tabular-nums">{String(row[xKey] ?? '')}</td>
                  {series.map((s) => (
                    <td key={s.key} className="px-2 py-1 tabular-nums">
                      {money
                        ? formatChartMoneyFull(Number(row[s.key] ?? 0))
                        : formatChartCount(Number(row[s.key] ?? 0), locale)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  )

  return (
    <div
      ref={cardRef}
      className={cn(
        surface.card,
        'flex h-full flex-col p-4',
        fullscreen && 'fixed inset-4 z-50 overflow-auto bg-surface-2',
        className,
      )}
    >
      {body}
    </div>
  )
}

export function ChartSkeleton({ height = 240 }: { height?: number }) {
  return (
    <div className="flex flex-col gap-2" style={{ height }} aria-busy="true">
      <div className="flex gap-3">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-3 w-16" />
        <Skeleton className="h-3 w-24" />
      </div>
      <Skeleton className="min-h-0 flex-1 w-full rounded-lg" />
    </div>
  )
}

/** 2-col ≥1280px grid for equal-height chart cards. */
export function ChartGrid({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('grid grid-cols-1 gap-4 xl:grid-cols-2 xl:items-stretch', className)}>
      {children}
    </div>
  )
}
