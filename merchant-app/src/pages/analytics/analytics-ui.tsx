import { useMemo, useState, type ReactNode } from 'react'
import { ArrowDownRight, ArrowUpRight, Download } from 'lucide-react'
import {
  InfoTip,
  LIFECYCLE_MUTED,
  LIFECYCLE_PROGRESS,
  ORDER_STATUS_TONE,
  StatusBadge,
  SkeletonBar,
  SkeletonChartCard,
  SkeletonTable,
  skeletonBarWidth,
  skeletonRootClass,
} from '@afterlead/ui'

import { MetricCard, type MetricSparkPoint } from '@/components/analytics'
import { Button } from '@/components/ui/button'
import { formatMoneyKpi } from '@/lib/analytics-format-kpi'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { CARD_AUTO_GRID } from '@/lib/page-layout'
import { cn } from '@/lib/utils'
import {
  formatCount,
  formatDurationHours,
  formatMoneyTn,
  formatPct,
  resolveDelta,
  statusMessageKey,
} from '@/pages/analytics/analytics-format'

export function AnalyticsDeltaPill({
  delta,
  value,
  invert = false,
}: {
  delta: number | null | undefined
  value: number
  invert?: boolean
}) {
  const { t } = useI18n()
  const resolved = resolveDelta(delta ?? null, value)
  if (resolved.kind === 'none') {
    return <span className="text-body-xs text-neutral-400">—</span>
  }
  if (resolved.kind === 'new') {
    return (
      <span className="rounded-full bg-neutral-100 px-1.5 py-0.5 text-body-xs text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
        {t('home.delta.new')}
      </span>
    )
  }
  if (resolved.kind === 'zero') {
    return (
      <span className="rounded-full bg-neutral-100 px-1.5 py-0.5 text-body-xs font-semibold tabular-nums text-neutral-500 dark:bg-neutral-800">
        ±0 %
      </span>
    )
  }
  const good = invert ? resolved.kind === 'down' : resolved.kind === 'up'
  const Icon = resolved.kind === 'up' ? ArrowUpRight : ArrowDownRight
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-body-xs font-semibold tabular-nums',
        good
          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
          : 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300',
      )}
    >
      <Icon className="size-3" aria-hidden />
      {`${resolved.pct > 0 ? '+' : ''}${resolved.pct} %`}
    </span>
  )
}

/** Same MetricCard chrome as Vue d’ensemble (optional spark series). */
export function AnalyticsKpi({
  label,
  value,
  delta,
  kind = 'count',
  hint: _hint,
  invert,
  series,
  definition,
  staggerIndex = 0,
  composition,
  displayOverride,
}: {
  label: string
  value: number | null | undefined
  delta?: number | null
  kind?: 'count' | 'money' | 'pct' | 'duration' | 'pct2' | 'multiplier'
  hint?: ReactNode
  invert?: boolean
  series?: MetricSparkPoint[]
  /** @deprecated Shown once in the page header / spark tooltip — not on every card. */
  compareLabel?: string | null
  definition?: string
  staggerIndex?: number
  composition?: Array<{ key: string; color: string; value: number }>
  /** Pre-formatted value (e.g. « 1,2 × »). */
  displayOverride?: string | null
}) {
  const n = value ?? 0
  const format =
    kind === 'money'
      ? (x: number) => formatMoneyKpi(x)
      : kind === 'pct' || kind === 'pct2'
        ? (x: number) => formatPct(x)
        : kind === 'duration'
          ? (x: number) => formatDurationHours(x)
          : kind === 'multiplier'
            ? (x: number) =>
                `${new Intl.NumberFormat('fr-TN', { maximumFractionDigits: 2 }).format(x)} ×`
            : (x: number) => formatCount(x)
  const display =
    displayOverride !== undefined ? displayOverride : value == null ? null : format(n)
  const sparkKind =
    kind === 'pct' || kind === 'pct2' || kind === 'duration' || kind === 'multiplier'
      ? 'ratio'
      : kind === 'count'
        ? 'bars'
        : 'line'
  return (
    <MetricCard
      title={label}
      definition={definition}
      value={display}
      delta={delta}
      deltaBase={value ?? null}
      deltaInvert={invert}
      series={series}
      sparkKind={sparkKind}
      staggerIndex={staggerIndex}
      composition={composition}
    />
  )
}

export function AnalyticsSection({
  title,
  tip,
  /** @deprecated Prefer `tip`. */
  description,
  onExport,
  children,
  actions,
}: {
  title: string
  tip?: string
  description?: string
  onExport?: () => void
  children: ReactNode
  actions?: ReactNode
}) {
  const hint = tip ?? description
  return (
    <section className="rounded-xl border border-surface-border bg-surface-2 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-neutral-100 px-4 py-3 dark:border-neutral-800">
        <div className="min-w-0 flex flex-wrap items-center gap-1.5">
          <h2 className="text-body-md tracking-tight text-neutral-900 dark:text-neutral-50">
            {title}
          </h2>
          {hint ? <InfoTip text={hint} /> : null}
        </div>
        <div className="flex items-center gap-2">
          {actions}
          {onExport ? (
            <Button type="button" size="sm" variant="secondary" onClick={onExport}>
              <Download className="size-3.5" />
              CSV
            </Button>
          ) : null}
        </div>
      </div>
      <div className="p-4">{children}</div>
    </section>
  )
}

export function StatusDot({ status }: { status: string }) {
  const { t } = useI18n()
  const tone = ORDER_STATUS_TONE[status] ?? 'neutral'
  const progress = LIFECYCLE_PROGRESS[status] ?? null
  const muted = LIFECYCLE_MUTED.has(status)
  const key = statusMessageKey(status)
  let label: string
  try {
    label = t(key as MessageKey)
  } catch {
    label = status
  }
  return (
    <StatusBadge tone={tone} progress={progress} muted={muted}>
      {label.startsWith('workflow.') ? status : label}
    </StatusBadge>
  )
}

export function HorizontalBarList({
  items,
  valueKey = 'count',
}: {
  items: Array<Record<string, unknown> & { label: string; color?: string }>
  valueKey?: string
}) {
  const max = Math.max(1, ...items.map((i) => Number(i[valueKey] ?? 0)))
  return (
    <ul className="space-y-2.5">
      {items.map((item, idx) => {
        const value = Number(item[valueKey] ?? 0)
        const pct = item.pct != null ? Number(item.pct) : (value / max) * 100
        return (
          <li key={idx} className="min-w-0">
            <div className="mb-1 flex items-center justify-between gap-2 text-[12.5px]">
              <span className="flex min-w-0 items-center gap-2 truncate font-medium text-neutral-800 dark:text-neutral-100">
                {item.status ? <StatusDot status={String(item.status)} /> : item.label}
              </span>
              <span className="shrink-0 tabular-nums text-neutral-500">
                {formatCount(value)}
                {item.pct != null ? ` · ${formatPct(Number(item.pct))}` : ''}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
              <div
                className="h-full rounded-full transition-[width] duration-500"
                style={{
                  width: `${Math.min(100, Math.max(0, pct))}%`,
                  background: item.color ?? '#fc5a31',
                }}
              />
            </div>
          </li>
        )
      })}
    </ul>
  )
}

export function FunnelChart({
  steps,
}: {
  steps: Array<{ label: string; value: number; dropOff?: number | null }>
}) {
  const max = Math.max(1, ...steps.map((s) => s.value))
  return (
    <div className="space-y-2">
      {steps.map((step, i) => (
        <div key={step.label} className="flex items-center gap-3">
          <div className="w-28 shrink-0 text-label-sm font-medium text-neutral-600 dark:text-neutral-300">
            {step.label}
          </div>
          <div className="min-w-0 flex-1">
            <div
              className="flex h-9 items-center rounded-lg bg-primary/90 px-3 text-body-md font-semibold tabular-nums text-primary-foreground transition-[width]"
              style={{ width: `${Math.max(12, (step.value / max) * 100)}%` }}
            >
              {formatCount(step.value)}
            </div>
          </div>
          {i > 0 && step.dropOff != null ? (
            <span className="w-16 shrink-0 text-end text-body-xs tabular-nums text-red-600 dark:text-red-400">
              −{formatPct(step.dropOff)}
            </span>
          ) : (
            <span className="w-16" />
          )}
        </div>
      ))}
    </div>
  )
}

export function RatioTabs({
  volume,
  ratio,
}: {
  volume: ReactNode
  ratio: ReactNode
}) {
  const { t } = useI18n()
  const [tab, setTab] = useState<'volume' | 'ratio'>('volume')
  return (
    <div>
      <div className="mb-3 inline-flex rounded-lg border border-neutral-200 p-0.5 dark:border-neutral-700">
        {(
          [
            { id: 'volume' as const, label: t('analytics.tab.volume') },
            { id: 'ratio' as const, label: t('analytics.tab.ratio') },
          ] as const
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setTab(opt.id)}
            className={cn(
              'h-7 rounded-md px-2.5 text-button',
              tab === opt.id
                ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                : 'text-neutral-500',
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>
      {tab === 'volume' ? volume : ratio}
    </div>
  )
}

function sortText(v: unknown): string {
  return v == null ? '' : String(v)
}

export function SortableTable({
  columns,
  rows,
}: {
  columns: Array<{ key: string; label: string; align?: 'start' | 'end'; format?: 'count' | 'money' | 'pct' | 'duration' | 'text' }>
  rows: Array<Record<string, unknown>>
}) {
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null)
  const sorted = useMemo(() => {
    if (!sort) return rows
    return [...rows].sort((a, b) => {
      const av = a[sort.key]
      const bv = b[sort.key]
      const an = typeof av === 'number' ? av : Number(av)
      const bn = typeof bv === 'number' ? bv : Number(bv)
      if (Number.isFinite(an) && Number.isFinite(bn)) {
        return sort.dir === 'asc' ? an - bn : bn - an
      }
      return sort.dir === 'asc'
        ? sortText(av).localeCompare(sortText(bv))
        : sortText(bv).localeCompare(sortText(av))
    })
  }, [rows, sort])

  if (!rows.length) {
    return <p className="py-6 text-center text-body-md text-neutral-500">—</p>
  }

  return (
    <div className="max-h-[420px] overflow-auto">
      <table className="w-full min-w-[640px] text-left text-[12.5px]">
        <thead className="sticky top-0 z-10 bg-neutral-50 dark:bg-neutral-950">
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={cn('px-3 py-2 font-medium text-neutral-500', c.align === 'end' && 'text-end')}>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 hover:text-neutral-800 dark:hover:text-neutral-200"
                  onClick={() =>
                    setSort((prev) =>
                      prev?.key === c.key
                        ? { key: c.key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
                        : { key: c.key, dir: 'desc' },
                    )
                  }
                >
                  {c.label}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row, i) => (
            <tr key={i} className="border-t border-neutral-100 dark:border-neutral-800">
              {columns.map((c) => {
                const raw = row[c.key]
                let display: ReactNode = raw == null ? '—' : String(raw)
                if (c.format === 'count' && typeof raw === 'number') display = formatCount(raw)
                if (c.format === 'money' && typeof raw === 'number') display = formatMoneyTn(raw)
                if (c.format === 'pct') display = formatPct(typeof raw === 'number' ? raw : null)
                if (c.format === 'duration') display = formatDurationHours(typeof raw === 'number' ? raw : null)
                if (c.key === 'status' && typeof raw === 'string') display = <StatusDot status={raw} />
                if (/Rate$/.test(c.key) && typeof raw === 'number') {
                  display = (
                    <span className="inline-flex w-full items-center gap-2">
                      <span className="h-1.5 min-w-[48px] flex-1 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                        <span
                          className="block h-full rounded-full bg-emerald-500"
                          style={{ width: `${Math.min(100, raw)}%` }}
                        />
                      </span>
                      <span className="w-14 text-end tabular-nums">{formatPct(raw)}</span>
                    </span>
                  )
                }
                return (
                  <td
                    key={c.key}
                    className={cn('px-3 py-2 tabular-nums', c.align === 'end' && 'text-end')}
                  >
                    {display}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function EmptyHint({ messages }: { messages: string[] }) {
  if (!messages.length) return null
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-body-md text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
      {messages.map((m) => (
        <p key={m}>{m}</p>
      ))}
    </div>
  )
}

/** Auto-fit MetricCard rail — columns follow panel width (see CARD_AUTO_GRID). */
export const KPI_GRID = CARD_AUTO_GRID

/** Report tab: header chips stay live; body = MetricCards + charts + table (counts match final layout). */
export function AnalyticsReportSkeleton({
  kpiCount = 6,
  chartCount = 2,
  chartHeight = 240,
  tableCols = 6,
}: {
  kpiCount?: number
  chartCount?: number
  chartHeight?: number
  tableCols?: number
} = {}) {
  return (
    <div aria-busy="true" className={cn(skeletonRootClass, 'flex flex-col gap-4')}>
      <div className={KPI_GRID}>
        {Array.from({ length: kpiCount }).map((_, i) => (
          <div
            key={i}
            className="flex h-[150px] flex-col overflow-hidden rounded-[20px] border border-surface-border bg-surface-2 shadow-card"
          >
            <div className="flex min-h-0 flex-1 flex-col px-4 pb-1 pt-3">
              <SkeletonBar width={skeletonBarWidth(i)} className="max-w-[140px]" />
              <span className="mt-1 flex h-7 items-center">
                <SkeletonBar value width={72} />
              </span>
              <SkeletonBar width={56} className="mt-1 h-4 rounded-full" />
            </div>
            <div className="mt-auto h-12 w-full bg-surface-secondary/40" aria-hidden />
          </div>
        ))}
      </div>
      {chartCount > 0 ? (
        <div className={cn('grid gap-4', chartCount > 1 && 'lg:grid-cols-2')}>
          {Array.from({ length: chartCount }).map((_, i) => (
            <SkeletonChartCard key={i} height={chartHeight} />
          ))}
        </div>
      ) : null}
      <SkeletonTable rows={8} columns={tableCols} />
    </div>
  )
}

/** Confirmations tab — funnel 2×4 + rates/speed/upsell section titles + MetricCards + table. */
export function ConfirmationsReportSkeleton() {
  return (
    <div aria-busy="true" className={cn(skeletonRootClass, 'flex flex-col gap-4')}>
      <div className="rounded-[20px] border border-surface-border bg-surface-2 p-3 shadow-card">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex flex-col gap-1.5 rounded-xl border border-surface-border px-3 py-2.5">
              <SkeletonBar width={skeletonBarWidth(i)} className="max-w-[100px]" />
              <SkeletonBar value width={48} />
              <SkeletonBar width={40} className="h-4 rounded-full" />
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <SkeletonBar width={96} className="h-5 max-w-[140px]" />
        <div className={KPI_GRID}>
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="flex h-[150px] flex-col overflow-hidden rounded-[20px] border border-surface-border bg-surface-2 shadow-card"
            >
              <div className="flex min-h-0 flex-1 flex-col px-4 pb-1 pt-3">
                <SkeletonBar width={skeletonBarWidth(i)} className="max-w-[140px]" />
                <span className="mt-1 flex h-7 items-center">
                  <SkeletonBar value width={72} />
                </span>
                <div className="mt-1.5 h-1.5 w-full rounded-full bg-surface-secondary/50" />
                <SkeletonBar width={56} className="mt-1 h-4 rounded-full" />
              </div>
              <div className="mt-auto h-12 w-full bg-surface-secondary/40" aria-hidden />
            </div>
          ))}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex h-[150px] flex-col overflow-hidden rounded-[20px] border border-surface-border bg-surface-2 shadow-card">
          <div className="flex flex-col gap-1 px-4 pb-1 pt-3">
            <SkeletonBar width={120} className="max-w-[160px]" />
            <span className="flex h-7 items-center">
              <SkeletonBar value width={96} />
            </span>
          </div>
          <div className="mt-auto h-12 w-full bg-surface-secondary/40" aria-hidden />
        </div>
        <div className="flex min-h-[150px] flex-col gap-3 rounded-[20px] border border-surface-border bg-surface-2 p-4 shadow-card">
          <SkeletonBar width={140} className="max-w-[180px]" />
          <div className="h-8 w-full rounded-lg bg-surface-secondary/50" aria-hidden />
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <SkeletonBar key={i} width={64} className="h-4" />
            ))}
          </div>
        </div>
      </div>
      <SkeletonTable rows={8} columns={7} />
    </div>
  )
}
