import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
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
  LoadingCrossfade,
  RevealOnMountProvider,
  RollingNumber,
  SkeletonBar,
  SkeletonChartPlot,
  surface,
  useBatchedReveal,
  useAfterFirstPaint,
} from '@afterlead/ui'

import {
  downloadChartCsv,
  downloadChartPng,
  type ChartSeriesDef,
} from '@/components/charts/chart-export'
import { formatChartCompact, formatChartCount, formatChartMoneyFull } from '@/components/charts/chart-format'
import { ChartLegend } from '@/components/charts/ChartLegend'
import { CHART_CSS_VARS, type ChartGroupBy } from '@/components/charts/chart-tokens'
import { IndexTable as DataTable, DataTableMoney, type DataTableColumn } from '@afterlead/ui'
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
  /** Chart body (ChartLine / ChartStackedBar). Receives hiddenKeys + measured plot width. */
  children: (ctx: { hiddenKeys: Set<string>; plotWidth: number }) => ReactNode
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
  /** Extra controls next to the ⋯ menu (e.g. Commandes | CA segmented). */
  toolbar?: ReactNode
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
  loading: loadingProp,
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
  toolbar,
}: ChartCardProps) {
  const loading = useBatchedReveal(Boolean(loadingProp))
  const { t, locale } = useI18n()
  const cardRef = useRef<HTMLDivElement>(null)
  // The card and its headline paint with the page; the plot (the expensive part) right after.
  const plotReady = useAfterFirstPaint()
  const plotRef = useRef<HTMLDivElement>(null)
  const [hidden, setHidden] = useState<Set<string>>(() => new Set())
  const [showTable, setShowTable] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [plotWidth, setPlotWidth] = useState(0)

  useEffect(() => {
    const el = plotRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let timer: ReturnType<typeof setTimeout> | undefined
    let measured = false
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0
      clearTimeout(timer)
      // First report right away (after layout, so no forced reflow); later resizes are debounced.
      if (!measured) {
        measured = true
        setPlotWidth(w)
      } else timer = setTimeout(() => setPlotWidth(w), 100)
    })
    ro.observe(el)
    return () => {
      clearTimeout(timer)
      ro.disconnect()
    }
  }, [])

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
  const showsChart = !loading && !error && !isEmpty
  // Always allow mount reveal (cached or not); useChartReveal skips only reduced-motion /
  // same-domain refetch morph. Keep provider true so children always get a mount wipe once.
  const [forceReveal] = useState(true)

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
          <h3 className="text-kpi-label inline-flex items-center gap-1 text-content">
            <span className={cn(titleHelp && 'border-b border-dotted border-content-secondary')}>{title}</span>
            {titleHelp ? <HelpTooltip text={titleHelp} side="bottom" /> : null}
          </h3>
          {subtitle != null && subtitle !== '' ? (
            <p className="text-body-sm mt-0.5 text-content-secondary">{subtitle}</p>
          ) : null}
          <LoadingCrossfade
            batch={false}
            loading={loading && headline == null}
            skeleton={<SkeletonBar value width={96} className="mt-3" />}
          >
            {headline != null || (delta != null && Number.isFinite(delta)) ? (
              <div className="mt-1 flex flex-wrap items-baseline gap-2">
                {headline != null ? (
                  <p className="text-chart-value nums text-foreground">
                    {typeof headline === 'string' || typeof headline === 'number' ? (
                      <RollingNumber value={headline} />
                    ) : (
                      headline
                    )}
                  </p>
                ) : null}
                {delta != null && Number.isFinite(delta) ? (
                  delta === 0 ? (
                    <p className="text-delta nums text-content-secondary">0%</p>
                  ) : (
                    <p
                      className="text-delta nums"
                      style={{ color: delta > 0 ? CHART_CSS_VARS.deltaUp : CHART_CSS_VARS.deltaDown }}
                    >
                      {delta > 0 ? '↗' : '↘'} <RollingNumber value={`${Math.abs(delta)}%`} />
                    </p>
                  )
                ) : null}
              </div>
            ) : null}
          </LoadingCrossfade>
        </div>
        <div className="flex items-center gap-1.5">
          {toolbar}
          {groupByOptions && groupBy != null && onGroupByChange ? (
            <div className="flex items-center gap-1.5">
              <span className="text-body-xs text-content-secondary">{t('chart.groupBy')}</span>
              <FilterSelect
                value={groupBy}
                onValueChange={(v) => onGroupByChange(v as ChartGroupBy)}
                aria-label={t('chart.groupBy')}
                className="h-7 min-w-[110px] text-label-sm"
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
                className="inline-flex size-7 items-center justify-center rounded-md text-content-secondary hover:bg-fill-hover hover:text-content"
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
                  <span className="text-label-sm" style={{ color: CHART_CSS_VARS.legend }}>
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

      <div ref={plotRef} className="mt-3 min-h-0 min-w-0 flex-1">
        {loading || showsChart ? (
          <LoadingCrossfade batch={false} loading={loading} skeleton={<ChartSkeleton height={height} />}>
            <RevealOnMountProvider value={forceReveal}>
              {plotReady ? (
                children({ hiddenKeys: hidden, plotWidth })
              ) : (
                <div aria-hidden style={{ height }} />
              )}
            </RevealOnMountProvider>
          </LoadingCrossfade>
        ) : error ? (
          <div className="flex h-full min-h-[160px] flex-col items-center justify-center gap-2 text-center">
            <p className="text-button text-content-secondary">{error}</p>
            {onRetry ? (
              <Button type="button" size="sm" variant="secondary" onClick={onRetry}>
                {t('chart.retry')}
              </Button>
            ) : null}
          </div>
        ) : (
          <div className="flex h-full min-h-[160px] items-center justify-center">
            <p className="text-body-md text-content-secondary">
              {emptyMessage ?? t('chart.empty')}
            </p>
          </div>
        )}
      </div>

      {legendBelow && loading ? (
        <div aria-hidden className="mt-3 h-4" />
      ) : showsChart && legendBelow ? (
        <ChartLegend series={series} hiddenKeys={hidden} onToggle={toggleSeries} />
      ) : null}

      {showTable && !loading && !isEmpty ? (
        <div className="mt-3 max-h-48 overflow-auto">
          <ChartDataTable
            data={data}
            series={series}
            xKey={xKey}
            money={money}
            locale={locale}
          />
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

type ChartRow = Record<string, unknown> & { __i: number }

function ChartDataTable({
  data,
  series,
  xKey,
  money,
  locale,
}: {
  data: Array<Record<string, unknown>>
  series: ChartSeriesDef[]
  xKey: string
  money?: boolean
  locale: string
}) {
  const rows = useMemo(
    () => data.map((row, i) => ({ ...row, __i: i }) as ChartRow),
    [data],
  )
  const columns = useMemo((): Array<DataTableColumn<ChartRow>> => {
    return [
      {
        id: xKey,
        header: xKey,
        cell: (r) => <span className="tabular-nums">{String(r[xKey] ?? '')}</span>,
        sortValue: (r) => String(r[xKey] ?? ''),
      },
      ...series.map((s) => ({
        id: s.key,
        header: s.label,
        align: 'end' as const,
        primary: true,
        cell: (r: ChartRow) => {
          const n = Number(r[s.key] ?? 0)
          return money ? (
            <DataTableMoney amount={n} />
          ) : (
            formatChartCount(n, locale)
          )
        },
        sortValue: (r: ChartRow) => Number(r[s.key] ?? 0),
      })),
    ]
  }, [locale, money, series, xKey])

  return (
    <DataTable
      rows={rows}
      columns={columns}
      rowKey={(r) => String(r.__i)}
      pageSize={Math.max(rows.length, 1)}
    />
  )
}

/** Chart loading: one soft grey block over the plot area — never fake bars or a fake line. */
function ChartSkeleton({ height = 240 }: { height?: number }) {
  return <SkeletonChartPlot height={height} className="skeleton-root" />
}

/** Chart pair grid — 2 cols only when each card can be ≥560 px (container query). */
export function ChartGrid({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="@container w-full min-w-0">
      <div className={cn('grid grid-cols-1 items-stretch gap-4 @min-[1160px]:grid-cols-2 min-[1920px]:gap-5', className)}>
        {children}
      </div>
    </div>
  )
}
