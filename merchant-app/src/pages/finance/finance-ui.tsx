import type { CSSProperties, ReactNode, Ref } from 'react'
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Package,
  Receipt,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react'
import { EmptyState, KpiCard, Skeleton, SkeletonKpi, SkeletonTabs } from '@afterlead/ui'

import { Button } from '@/components/ui/button'
import { millimesToLabel } from '@/lib/finance-api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export const FINANCE_KPI_GRID = 'grid grid-cols-2 gap-3 xl:grid-cols-4'

export function FinanceSection({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: string
  description?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={cn(
        ['overflow-hidden', 'rounded-xl', 'border', 'border-surface-border', 'bg-surface-2', 'shadow-card'],
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-100 px-4 py-3.5 dark:border-neutral-800">
        <div className="min-w-0">
          <h2 className="text-[14px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-50">
            {title}
          </h2>
          {description ? (
            <p className="mt-0.5 text-[12px] text-neutral-500 dark:text-neutral-400">{description}</p>
          ) : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      <div className="p-4">{children}</div>
    </section>
  )
}

export function FinanceMoneyKpi({
  label,
  millimes,
  hint,
  tone = 'neutral',
}: {
  label: string
  millimes: number
  hint?: ReactNode
  tone?: 'neutral' | 'positive' | 'negative' | 'accent'
}) {
  const dinars = millimes / 1000
  const formatted = millimesToLabel(millimes)
  return (
    <KpiCard
      className={cn(
        'h-full',
        tone === 'positive' && 'border-emerald-200/80 dark:border-emerald-900/50',
        tone === 'negative' && 'border-red-200/80 dark:border-red-900/40',
        tone === 'accent' && 'border-neutral-900/10 ring-1 ring-neutral-900/5 dark:border-neutral-600',
      )}
      label={label}
      value={dinars}
      format={() => formatted}
      valueTitle={formatted}
      hint={hint}
    />
  )
}

export function FinanceNetHero({
  netMillimes,
  marginPct,
  revenueLabel,
  marginLabel,
}: {
  netMillimes: number
  marginPct: number | null
  revenueLabel: string
  marginLabel: string
}) {
  const positive = netMillimes >= 0
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-xl border p-5 sm:p-6',
        positive
          ? 'border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-white dark:border-emerald-900/40 dark:from-emerald-950/40 dark:via-neutral-900 dark:to-neutral-900'
          : 'border-red-200 bg-gradient-to-br from-red-50 via-white to-white dark:border-red-900/40 dark:from-red-950/30 dark:via-neutral-900 dark:to-neutral-900',
      )}
    >
      <div className="relative z-[1] flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-neutral-500 dark:text-neutral-400">
            {revenueLabel}
          </p>
          <p
            className={cn(
              'mt-1 text-[32px] font-semibold leading-none tracking-tight tabular-nums sm:text-[40px]',
              positive
                ? 'text-emerald-800 dark:text-emerald-300'
                : 'text-red-800 dark:text-red-300',
            )}
          >
            {millimesToLabel(netMillimes)}
          </p>
          {marginPct != null ? (
            <p className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-neutral-600 dark:text-neutral-300">
              {positive ? (
                <ArrowUpRight className="size-4 text-emerald-600" aria-hidden />
              ) : (
                <ArrowDownRight className="size-4 text-red-600" aria-hidden />
              )}
              {marginLabel} {marginPct} %
            </p>
          ) : null}
        </div>
        <div
          className={cn(
            'flex size-12 items-center justify-center rounded-2xl',
            positive
              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
              : 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300',
          )}
        >
          <TrendingUp className="size-6" aria-hidden />
        </div>
      </div>
    </div>
  )
}

export function FinanceMonthlyBars({
  rows,
}: {
  rows: Array<{ month: string; revenue: number; costs: number; net: number }>
}) {
  const { t } = useI18n()
  if (rows.length === 0) return null
  const max = Math.max(1, ...rows.flatMap((r) => [r.revenue, r.costs, Math.abs(r.net)]))
  return (
    <div className="space-y-3">
      {rows.map((row) => (
        <div key={row.month} className="grid grid-cols-[72px_1fr] items-center gap-3">
          <span className="text-[12px] font-medium tabular-nums text-neutral-500">{row.month}</span>
          <div className="space-y-1">
            <BarRow color="#16a34a" value={row.revenue} max={max} />
            <BarRow color="#a3a3a3" value={row.costs} max={max} />
            <BarRow color={row.net >= 0 ? '#0f766e' : '#dc2626'} value={Math.abs(row.net)} max={max} />
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-4 pt-1 text-[11px] text-neutral-500">
        <LegendDot color="#16a34a" label={t('financeUi.legend.revenue')} />
        <LegendDot color="#a3a3a3" label={t('financeUi.legend.costs')} />
        <LegendDot color="#0f766e" label={t('financeUi.legend.net')} />
      </div>
    </div>
  )
}

function BarRow({ color, value, max }: { color: string; value: number; max: number }) {
  const pct = Math.min(100, Math.max(2, (value / max) * 100))
  return (
    <div className="h-2 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
      <div
        className="h-full rounded-full transition-[width] duration-500"
        style={{ width: `${pct}%`, background: color }}
      />
    </div>
  )
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="size-2 rounded-full" style={{ background: color }} />
      {label}
    </span>
  )
}

export function FinanceMatchBadge({ status }: { status: string }) {
  const { t } = useI18n()
  const tone =
    status === 'MATCHED'
      ? 'emerald'
      : status === 'PARTIAL'
        ? 'amber'
        : 'neutral'
  const label =
    status === 'MATCHED'
      ? t('financeUi.match.matched')
      : status === 'PARTIAL'
        ? t('financeUi.match.partial')
        : t('financeUi.match.unmatched')
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold',
        tone === 'emerald' &&
          'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
        tone === 'amber' &&
          'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
        tone === 'neutral' &&
          'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300',
      )}
    >
      {label}
    </span>
  )
}

export function FinanceAgingBars({
  aging,
  label,
}: {
  aging: Record<string, number>
  label: string
}) {
  const buckets = [
    { key: '0-7', tone: 'bg-emerald-500' },
    { key: '8-15', tone: 'bg-amber-500' },
    { key: '16-30', tone: 'bg-orange-500' },
    { key: '30+', tone: 'bg-red-500' },
  ] as const
  const max = Math.max(1, ...buckets.map((b) => aging[b.key] ?? 0))
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {buckets.map((b) => {
        const n = aging[b.key] ?? 0
        return (
          <div
            key={b.key}
            className="rounded-xl border border-surface-border bg-surface-2 shadow-card p-4"
          >
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-[12px] font-medium text-neutral-500">
                {label} {b.key}
              </p>
              <p className="text-[22px] font-semibold tabular-nums text-neutral-900 dark:text-neutral-50">
                {n}
              </p>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
              <div
                className={cn('h-full rounded-full transition-[width] duration-500', b.tone)}
                style={{ width: `${(n / max) * 100}%` }}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function FinanceField({
  label,
  children,
  className,
}: {
  label: string
  children: ReactNode
  className?: string
}) {
  return (
    <label className={cn('flex min-w-[140px] flex-1 flex-col gap-1.5', className)}>
      <span className="text-[12px] font-medium text-neutral-500 dark:text-neutral-400">{label}</span>
      {children}
    </label>
  )
}

export const financeInputClass =
  'h-9 w-full rounded-lg border border-neutral-300 bg-white px-3 text-[13px] text-neutral-900 outline-none transition-[border,box-shadow] placeholder:text-neutral-400 focus:border-neutral-900 focus:ring-2 focus:ring-neutral-900/10 dark:border-neutral-600 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:border-neutral-400 dark:focus:ring-neutral-100/10'

export function FinanceEmpty({
  title,
  description,
  icon = 'wallet',
  action,
}: {
  title: string
  description?: string
  icon?: 'wallet' | 'receipt' | 'users' | 'package' | 'banknote'
  action?: ReactNode
}) {
  const Icon =
    icon === 'receipt'
      ? Receipt
      : icon === 'users'
        ? Users
        : icon === 'package'
          ? Package
          : icon === 'banknote'
            ? Banknote
            : Wallet
  return (
    <EmptyState
      icon={Icon}
      title={title}
      description={description}
      action={action}
      className="border-0 bg-transparent py-10"
    />
  )
}

export function FinanceTable({
  headers,
  children,
  empty,
  stickyTop = 0,
  stickyAddon,
  stickyChromeRef,
  stickyChromeStuck = false,
}: {
  headers: string[]
  children: ReactNode
  empty?: boolean
  /** Offset for unified sticky chrome (toolbar + column header). */
  stickyTop?: number | string
  /** When set, toolbar + column header share one sticky block (DataTable pattern). */
  stickyAddon?: ReactNode
  stickyChromeRef?: Ref<HTMLDivElement>
  stickyChromeStuck?: boolean
}) {
  if (empty) return null
  const unified = stickyAddon != null
  const thClass =
    'px-1 py-2.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500 first:ps-0 last:pe-0'
  const thead = (
    <thead data-dt-column-header>
      <tr className="border-b border-neutral-100 dark:border-neutral-800">
        {headers.map((h) => (
          <th key={h || 'actions'} className={thClass}>
            {h}
          </th>
        ))}
      </tr>
    </thead>
  )
  const tbody = (
    <tbody className="[&_tr]:border-b [&_tr]:border-neutral-100 [&_tr:last-child]:border-0 dark:[&_tr]:border-neutral-800/80">
      {children}
    </tbody>
  )

  if (!unified) {
    return (
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-[13px]">
          {thead}
          {tbody}
        </table>
      </div>
    )
  }

  const topStyle = { top: stickyTop } satisfies CSSProperties
  return (
    <div className="min-w-0">
      <div
        ref={stickyChromeRef}
        data-dt-sticky-chrome
        className={cn(
          'sticky z-20 bg-surface-2 transition-[box-shadow,border-color] duration-150',
          stickyChromeStuck &&
            'shadow-[0_1px_0_rgba(0,0,0,0.06)] dark:shadow-[0_1px_0_rgba(0,0,0,0.35)]',
        )}
        style={topStyle}
      >
        {stickyAddon}
        <div className="overflow-x-auto overflow-y-clip">
          <table className="min-w-full text-left text-[13px]">{thead}</table>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-[13px]">{tbody}</table>
      </div>
    </div>
  )
}

export function FinanceSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <SkeletonTabs count={6} />
      <Skeleton className="h-36 w-full rounded-xl" />
      <div className={FINANCE_KPI_GRID}>
        {Array.from({ length: 8 }).map((_, i) => (
          <SkeletonKpi key={i} />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-3 rounded-xl border border-surface-border bg-surface-2 p-4 shadow-card lg:col-span-3">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-56 max-w-full" />
          <Skeleton className="h-52 w-full rounded-lg" />
        </div>
        <div className="space-y-4 rounded-xl border border-surface-border bg-surface-2 p-4 shadow-card lg:col-span-2">
          <Skeleton className="h-4 w-28" />
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-3">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-3.5 w-16" />
              </div>
            ))}
          </div>
          <Skeleton className="h-4 w-32" />
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-3">
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-3.5 w-14" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export { Button }
