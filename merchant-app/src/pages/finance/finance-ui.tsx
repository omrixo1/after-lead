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
 <div className="flex flex-wrap items-start justify-between gap-3 border-b border-subtle px-4 py-3.5 border-default">
 <div className="min-w-0">
 <h2 className="text-body-md tracking-tight text-ink text-ink-disabled">
 {title}
 </h2>
 {description ? (
 <p className="mt-0.5 text-body-sm text-ink-secondary text-ink-disabled">{description}</p>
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
 tone === 'positive' && 'border-tone-success/80 border-tone-success/50',
 tone === 'negative' && 'border-tone-critical/80 border-tone-critical/40',
 tone === 'accent' && 'border-default/10 ring-1 ring-default/5 border-default',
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
 'relative overflow-hidden rounded-[20px] border-0 p-5 shadow-card sm:p-6',
 positive
 ? 'border-tone-success bg-gradient-to-br bg-tone-success via-white to-white border-tone-success/40 bg-tone-success-fg/40 bg-surface-0 bg-surface-0'
 : 'border-tone-critical bg-gradient-to-br bg-tone-critical via-white to-white border-tone-critical/40 bg-tone-critical-fg/30 bg-surface-0 bg-surface-0',
 )}
 >
 <div className="relative z-[1] flex flex-wrap items-end justify-between gap-4">
 <div>
 <p className="text-th uppercase tracking-[0.06em] text-ink-secondary text-ink-disabled">
 {revenueLabel}
 </p>
 <p
 className={cn(
 'mt-1 text-display-md leading-none tracking-tight tabular-nums sm:text-display-lg',
 positive
 ? 'text-tone-success-fg text-tone-success'
 : 'text-tone-critical-fg text-tone-critical',
 )}
 >
 {millimesToLabel(netMillimes)}
 </p>
 {marginPct != null ? (
 <p className="mt-2 inline-flex items-center gap-1.5 text-body-md text-ink text-ink-disabled">
 {positive ? (
 <ArrowUpRight className="size-4 text-tone-success-fg" aria-hidden />
 ) : (
 <ArrowDownRight className="size-4 text-tone-critical-fg" aria-hidden />
 )}
 {marginLabel} {marginPct} %
 </p>
 ) : null}
 </div>
 <div
 className={cn(
 'flex size-12 items-center justify-center rounded-2xl',
 positive
 ? 'bg-tone-success text-tone-success-fg bg-tone-success/15 text-tone-success'
 : 'bg-tone-critical text-tone-critical-fg bg-tone-critical/15 text-tone-critical',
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
 <span className="text-body-sm tabular-nums text-ink-secondary">{row.month}</span>
 <div className="space-y-1">
 <BarRow color="#16a34a" value={row.revenue} max={max} />
 <BarRow color="#a3a3a3" value={row.costs} max={max} />
 <BarRow color={row.net >= 0 ? '#0f766e' : '#dc2626'} value={Math.abs(row.net)} max={max} />
 </div>
 </div>
 ))}
 <div className="flex flex-wrap gap-4 pt-1 text-body-xs text-ink-secondary">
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
 <div className="h-2 overflow-hidden rounded-full bg-fill bg-surface-0">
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
 'inline-flex items-center rounded-full px-2 py-0.5 text-body-xs',
 tone === 'emerald' &&
 'bg-tone-success text-tone-success-fg bg-tone-success/15 text-tone-success',
 tone === 'amber' &&
 'bg-tone-warning text-tone-warning-fg bg-tone-warning/15 text-tone-warning',
 tone === 'neutral' &&
 'bg-fill text-ink bg-surface-0 text-ink-disabled',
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
 { key: '0-7', tone: 'bg-tone-success' },
 { key: '8-15', tone: 'bg-tone-warning' },
 { key: '16-30', tone: 'bg-tone-warning' },
 { key: '30+', tone: 'bg-tone-critical' },
 ] as const
 const max = Math.max(1, ...buckets.map((b) => aging[b.key] ?? 0))
 return (
 <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
 {buckets.map((b) => {
 const n = aging[b.key] ?? 0
 return (
 <div
 key={b.key}
 className="rounded-[20px] bg-surface-2 shadow-card border-0 shadow-card p-4"
 >
 <div className="flex items-baseline justify-between gap-2">
 <p className="text-label-sm font-medium text-ink-secondary">
 {label} {b.key}
 </p>
 <p className="text-display-sm tabular-nums text-ink text-ink-disabled">
 {n}
 </p>
 </div>
 <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-fill bg-surface-0">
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
 <span className="text-label-sm font-medium text-ink-secondary text-ink-disabled">{label}</span>
 {children}
 </label>
 )
}

export const financeInputClass =
 'h-9 w-full rounded-lg border border-default bg-surface px-3 text-body-md text-ink outline-none transition-[border,box-shadow] placeholder:text-ink-disabled focus:border-default focus:ring-2 focus:ring-default/10 border-default bg-surface-0 text-ink-disabled focus:border-default focus:ring-subtle/10'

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
 'px-1 py-2.5 text-body-xs uppercase tracking-[0.04em] text-ink-secondary first:ps-0 last:pe-0'
 const thead = (
 <thead data-dt-column-header>
 <tr className="border-b border-subtle border-default">
 {headers.map((h) => (
 <th key={h || 'actions'} className={thClass}>
 {h}
 </th>
 ))}
 </tr>
 </thead>
 )
 const tbody = (
 <tbody className="[&_tr]:border-b [&_tr]:border-subtle [&_tr:last-child]:border-0 dark:[&_tr]:border-default/80">
 {children}
 </tbody>
 )

 if (!unified) {
 return (
 <div className="overflow-x-auto">
 <table className="min-w-full text-left text-body-md">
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
 <table className="min-w-full text-left text-body-md">{thead}</table>
 </div>
 </div>
 <div className="overflow-x-auto">
 <table className="min-w-full text-left text-body-md">{tbody}</table>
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
 <div className="space-y-3 rounded-[20px] bg-surface-2 shadow-card border-0 p-4 shadow-card lg:col-span-3">
 <Skeleton className="h-4 w-40" />
 <Skeleton className="h-3 w-56 max-w-full" />
 <Skeleton className="h-52 w-full rounded-lg" />
 </div>
 <div className="space-y-4 rounded-[20px] bg-surface-2 shadow-card border-0 p-4 shadow-card lg:col-span-2">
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
