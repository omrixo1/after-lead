import { memo, type ComponentType, type ReactNode } from 'react'
import {
  CheckCircle2,
  CircleHelp,
  Phone,
  Send,
  ShoppingCart,
  ThumbsDown,
  ThumbsUp,
  Truck,
  XCircle,
} from 'lucide-react'
import { Cell, Pie, PieChart } from 'recharts'

import { ChartBox } from '@/components/charts/ChartBox'
import { KPI_GLASS_CARD_BASE } from '@/components/analytics/analytics-dashboard-shared'
import type {
  DashboardConfirmationKpis,
  FirstAttemptSpeedBuckets,
} from '@/lib/dashboard-confirmation-kpis-api'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/Skeleton'

const DASHBOARD_CARD =
  'rounded-2xl border border-[#E5E7EB] bg-white/95 shadow-sm dark:border-border dark:bg-card/90'

const CHART_SUCCESS = 'var(--brand-green)'
const CHART_ACCENT = 'var(--brand-orange)'
const CHART_NAVY = 'var(--brand-navy)'
const CHART_MUTED = 'color-mix(in srgb, var(--brand-navy) 14%, transparent)'
const CHART_BLUE = '#2563EB'
const CHART_VIOLET = '#6366F1'
const CHART_RED = 'var(--brand-red)'

function formatPct(rate: number | null | undefined): string {
  if (rate == null) return 'N/A'
  return `${(rate * 100).toFixed(2)} %`
}

function formatCount(n: number): string {
  return Math.round(n).toLocaleString('fr-FR')
}

function formatDurationMinutes(m: number | null | undefined): string {
  if (m == null) return '—'
  if (m < 1) return `${Math.round(m * 60)} s`
  if (m < 60) return `${Math.round(m)} min`
  const h = Math.floor(m / 60)
  const rest = Math.round(m % 60)
  return rest > 0 ? `${h} h ${rest} min` : `${h} h`
}

function formatDurationHours(h: number | null | undefined): string {
  if (h == null) return '—'
  if (h < 1) return `${Math.round(h * 3600)} s`
  if (h < 24) return `${h.toFixed(1)} h`
  return `${(h / 24).toFixed(1)} j`
}

function formatTnd(n: number): string {
  return `${n.toLocaleString('fr-FR', { maximumFractionDigits: 3 })} TND`
}

function ChartCard({
  title,
  children,
  className,
  hint,
}: {
  title: string
  children: ReactNode
  className?: string
  hint?: string
}) {
  return (
    <article className={cn(DASHBOARD_CARD, 'flex flex-col p-4', className)}>
      <div className="mb-3 flex items-start justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {title}
        </h3>
        {hint ? (
          <span title={hint} className="text-muted-foreground/70">
            <CircleHelp className="size-3.5" aria-hidden />
          </span>
        ) : null}
      </div>
      {children}
    </article>
  )
}

function RateDonutChart({
  rate,
  emptyLabel = 'N/A',
  accent = CHART_SUCCESS,
}: {
  rate: number | null | undefined
  emptyLabel?: string
  accent?: string
}) {
  const hasRate = rate != null && !Number.isNaN(rate)
  const clamped = hasRate ? Math.min(1, Math.max(0, rate)) : 0
  const data = hasRate
    ? [
        { key: 'done', value: clamped },
        { key: 'rest', value: 1 - clamped },
      ]
    : [{ key: 'empty', value: 1 }]

  return (
    <div className="relative mx-auto h-[148px] w-full max-w-[200px]">
      <ChartBox className="h-[148px] w-full">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            cx="50%"
            cy="50%"
            innerRadius={52}
            outerRadius={68}
            startAngle={90}
            endAngle={-270}
            stroke="none"
            isAnimationActive={false}
          >
            {hasRate ? (
              <>
                <Cell fill={accent} />
                <Cell fill={CHART_MUTED} />
              </>
            ) : (
              <Cell fill={CHART_MUTED} />
            )}
          </Pie>
        </PieChart>
      </ChartBox>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-bold tabular-nums text-[var(--brand-black)] dark:text-[var(--brand-white)]">
          {hasRate ? formatPct(rate) : emptyLabel}
        </span>
      </div>
    </div>
  )
}

function SegmentedDonutChart({
  segments,
  centerLabel,
}: {
  segments: { name: string; value: number; color: string }[]
  centerLabel: string
}) {
  const total = segments.reduce((a, s) => a + s.value, 0)
  const data = total > 0 ? segments.filter((s) => s.value > 0) : [{ name: 'empty', value: 1, color: CHART_MUTED }]

  return (
    <div className="relative mx-auto h-[148px] w-full max-w-[200px]">
      <ChartBox className="h-[148px] w-full">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            cx="50%"
            cy="50%"
            innerRadius={52}
            outerRadius={68}
            startAngle={90}
            endAngle={-270}
            stroke="none"
            isAnimationActive={false}
          >
            {data.map((s) => (
              <Cell key={s.name} fill={'color' in s ? s.color : CHART_MUTED} />
            ))}
          </Pie>
        </PieChart>
      </ChartBox>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-2 text-center">
        <span className="text-sm font-bold leading-tight tabular-nums text-[var(--brand-black)] dark:text-[var(--brand-white)]">
          {centerLabel}
        </span>
      </div>
    </div>
  )
}

function AttemptGauge({ minutes }: { minutes: number | null }) {
  const max = 180
  const pct = minutes == null ? 0 : Math.min(1, minutes / max)
  const angle = pct * 180

  return (
    <div className="relative mx-auto flex h-[120px] w-full max-w-[220px] items-end justify-center">
      <svg viewBox="0 0 200 110" className="h-full w-full" aria-hidden>
        <path
          d="M 20 100 A 80 80 0 0 1 180 100"
          fill="none"
          stroke={CHART_MUTED}
          strokeWidth="14"
          strokeLinecap="round"
        />
        <path
          d="M 20 100 A 80 80 0 0 1 180 100"
          fill="none"
          stroke={CHART_ACCENT}
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={`${(angle / 180) * 251} 251`}
        />
      </svg>
      <div className="absolute bottom-1 text-center">
        <p className="text-lg font-bold tabular-nums text-[var(--brand-black)] dark:text-[var(--brand-white)]">
          {formatDurationMinutes(minutes)}
        </p>
      </div>
    </div>
  )
}

const PipelineMiniCard = memo(function PipelineMiniCard({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string
  value: number
  icon: ComponentType<{ className?: string }>
  tone: 'sky' | 'amber' | 'rose' | 'green' | 'blue' | 'cyan' | 'red' | 'emerald'
}) {
  const tones = {
    sky: 'bg-[#EFF6FF] text-[#2563EB] dark:bg-sky-950/40 dark:text-sky-300',
    amber: 'bg-[#FFFBEB] text-[#D97706] dark:bg-amber-950/40 dark:text-amber-300',
    rose: 'bg-[#FFF1F2] text-[var(--brand-red)] dark:bg-red-950/40',
    green: 'bg-[#ECFDF5] text-[var(--brand-green)] dark:bg-emerald-950/40',
    blue: 'bg-[#EFF6FF] text-[#1D4ED8] dark:bg-blue-950/40',
    cyan: 'bg-[#ECFEFF] text-[#0891B2] dark:bg-cyan-950/40',
    red: 'bg-[#FEF2F2] text-[var(--brand-red)] dark:bg-red-950/40',
    emerald: 'bg-[#ECFDF5] text-emerald-700 dark:bg-emerald-950/40',
  }
  return (
    <div
      className={cn(
        DASHBOARD_CARD,
        'flex items-center gap-3 p-3 transition-shadow hover:shadow-md',
      )}
    >
      <div
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-lg',
          tones[tone],
        )}
      >
        <Icon className="size-4" aria-hidden />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[11px] font-medium text-muted-foreground">{label}</p>
        <p className="text-lg font-bold tabular-nums leading-tight text-[var(--brand-black)] dark:text-[var(--brand-white)]">
          {formatCount(value)}
        </p>
      </div>
    </div>
  )
})

function speedBucketSegments(buckets: FirstAttemptSpeedBuckets) {
  return [
    { name: '< 15 min', value: buckets.under15m, color: CHART_SUCCESS },
    { name: '< 1 h', value: buckets.under1h, color: CHART_BLUE },
    { name: '< 3 h', value: buckets.under3h, color: CHART_VIOLET },
    { name: '> 3 h', value: buckets.over3h, color: CHART_ACCENT },
  ]
}

export function ConfirmationKpisDashboardSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Chargement du tableau de bord">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-[72px] rounded-2xl" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-[220px] rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        <Skeleton className="h-[220px] rounded-2xl lg:col-span-1" />
        <Skeleton className="h-[220px] rounded-2xl lg:col-span-1" />
        <Skeleton className="h-[220px] rounded-2xl lg:col-span-1" />
      </div>
      <Skeleton className="h-[280px] rounded-2xl" />
      <div className="grid gap-3 lg:grid-cols-2">
        <Skeleton className="h-[280px] rounded-2xl" />
        <Skeleton className="h-[280px] rounded-2xl" />
      </div>
    </div>
  )
}

export type ConfirmationKpisDashboardProps = {
  data: DashboardConfirmationKpis
}

export function ConfirmationKpisDashboard({ data }: ConfirmationKpisDashboardProps) {
  const p = data.pipeline
  const costs = data.orderCosts
  const speedSegments = speedBucketSegments(data.firstAttemptSpeedBuckets)
  const speedTotal = speedSegments.reduce((a, s) => a + s.value, 0)

  const costSegments = [
    { name: 'Logistique', value: costs.fulfillmentCostTnd, color: CHART_BLUE },
    { name: 'Confirmation', value: costs.confirmationCostTnd, color: CHART_VIOLET },
    { name: 'Retours', value: costs.returnCostTnd, color: CHART_RED },
  ]
  const costTotal = costSegments.reduce((a, s) => a + s.value, 0)

  return (
    <div className="space-y-4">
      {data.totalLeads === 0 ? (
        <div
          className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-6 text-center dark:border-border dark:bg-muted/20"
          role="status"
        >
          <p className="text-sm font-medium text-[#1F2937] dark:text-foreground">
            Aucun lead sur cette période
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Élargissez la plage de dates ou changez de boutique / filtres.
          </p>
        </div>
      ) : null}

      <section aria-label="Pipeline confirmation">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <PipelineMiniCard label="Prospects" value={p.prospects} icon={ShoppingCart} tone="sky" />
          <PipelineMiniCard label="En cours" value={p.inProgress} icon={Phone} tone="amber" />
          <PipelineMiniCard label="Annulé" value={p.cancelled} icon={ThumbsDown} tone="rose" />
          <PipelineMiniCard label="Confirmé" value={p.confirmed} icon={ThumbsUp} tone="green" />
          <PipelineMiniCard label="Expédié" value={p.shipped} icon={Send} tone="blue" />
          <PipelineMiniCard label="En livraison" value={p.inDelivery} icon={Truck} tone="cyan" />
          <PipelineMiniCard label="Livraison échouée" value={p.deliveryFailed} icon={XCircle} tone="red" />
          <PipelineMiniCard label="Livrée" value={p.delivered} icon={CheckCircle2} tone="emerald" />
        </div>
      </section>

      <section
        aria-label="Taux de performance"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <ChartCard title="Taux confirmation global" hint="Confirmées / total leads">
          <RateDonutChart rate={data.globalConfirmationRate} accent={CHART_SUCCESS} />
        </ChartCard>
        <ChartCard title="Taux confirmation absolu" hint="Confirmées / (confirmées + annulées)">
          <RateDonutChart rate={data.absoluteConfirmationRate} accent={CHART_VIOLET} />
        </ChartCard>
        <ChartCard title="Taux livraison global" hint="Livrées / confirmées">
          <RateDonutChart rate={data.globalDeliveryRate} accent={CHART_BLUE} />
        </ChartCard>
        <ChartCard title="Taux livraison absolu" hint="Livrées / (livrées + retours)">
          <RateDonutChart rate={data.absoluteDeliveryRate} accent={CHART_ACCENT} />
        </ChartCard>
      </section>

      <section
        aria-label="Conversion et vélocité"
        className="grid grid-cols-1 gap-3 md:grid-cols-3"
      >
        <ChartCard title="Taux conversion global" hint="Livrées / total leads">
          <RateDonutChart rate={data.globalConversionRate} accent={CHART_SUCCESS} />
        </ChartCard>
        <ChartCard title="Moyenne 1ʳᵉ tentative" hint="Délai lead → premier appel">
          <AttemptGauge minutes={data.avgFirstAttemptMinutes} />
          <p className="mt-2 text-center text-[11px] text-muted-foreground">
            {data.firstAttemptSampleSize > 0
              ? `${formatCount(data.firstAttemptSampleSize)} appels horodatés`
              : 'Aucun appel sur la période'}
          </p>
        </ChartCard>
        <ChartCard title="Vitesse 1ʳᵉ tentative">
          {speedTotal > 0 ? (
            <>
              <SegmentedDonutChart
                segments={speedSegments}
                centerLabel={`${formatCount(speedTotal)} appels`}
              />
              <ul className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                {speedSegments.map((s) => (
                  <li key={s.name} className="flex items-center gap-1.5">
                    <span className="size-2 shrink-0 rounded-full" style={{ background: s.color }} />
                    <span className="text-muted-foreground">{s.name}</span>
                    <span className="ml-auto font-semibold tabular-nums">{formatCount(s.value)}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="flex h-[148px] items-center justify-center text-sm text-muted-foreground">
              Aucune donnée
            </div>
          )}
        </ChartCard>
      </section>

      <ChartCard title="Échec de la confirmation par raison" className="min-h-[200px]">
        {data.cancellationReasons.length === 0 ? (
          <p className="flex min-h-[140px] items-center justify-center text-sm text-muted-foreground">
            Pas de données disponibles
          </p>
        ) : (
          <ul className="space-y-2">
            {data.cancellationReasons.slice(0, 8).map((row) => {
              const pct =
                data.cancelledCount > 0 ? (row.count / data.cancelledCount) * 100 : 0
              return (
                <li key={row.slug}>
                  <div className="mb-1 flex justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-foreground">{row.label}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {formatCount(row.count)} ({pct.toFixed(0)} %)
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[#E5E7EB] dark:bg-muted">
                    <div
                      className="h-full rounded-full bg-[var(--brand-orange)] transition-all"
                      style={{ width: `${Math.max(pct, 2)}%` }}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </ChartCard>

      <section aria-label="Délais et coûts" className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <article className={cn(DASHBOARD_CARD, KPI_GLASS_CARD_BASE, 'p-4')}>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Temps moyen lead → livré
          </h3>
          <p className="mt-2 text-3xl font-bold tabular-nums text-[var(--brand-black)] dark:text-[var(--brand-white)]">
            {formatDurationHours(data.avgLeadToDeliveredHours)}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {data.leadToDeliveredSampleSize > 0
              ? `${formatCount(data.leadToDeliveredSampleSize)} livraisons clôturées`
              : 'Aucune livraison Pack & Pick sur la période'}
          </p>
          <div className="mt-4 space-y-2">
            {[
              { label: 'Confirmation', color: CHART_MUTED, pct: 25 },
              { label: 'Exécution', color: CHART_BLUE, pct: 25 },
              { label: 'Ramassage', color: CHART_NAVY, pct: 25 },
              { label: 'Livraison', color: CHART_SUCCESS, pct: 25 },
            ].map((phase) => (
              <div
                key={phase.label}
                className="flex items-center justify-between gap-2 rounded-lg bg-[#F8FAFC]/80 px-3 py-2 dark:bg-muted/30"
              >
                <span className="flex items-center gap-2 text-xs">
                  <span className="size-2 rounded-full" style={{ background: phase.color }} />
                  {phase.label}
                </span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {data.avgLeadToDeliveredHours != null
                    ? formatDurationHours(data.avgLeadToDeliveredHours * (phase.pct / 100))
                    : '—'}
                </span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[10px] text-muted-foreground">
            Répartition indicative — le détail par phase sera affiché lorsque l’historique des statuts
            sera exploitable.
          </p>
        </article>

        <ChartCard title="Coûts de commande">
          {costTotal > 0 ? (
            <>
              <SegmentedDonutChart
                segments={costSegments}
                centerLabel={formatTnd(costs.totalCostTnd)}
              />
              <ul className="mt-3 space-y-1.5 text-[11px]">
                {costSegments.map((s) => (
                  <li key={s.name} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <span className="size-2 rounded-full" style={{ background: s.color }} />
                      {s.name}
                    </span>
                    <span className="font-semibold tabular-nums">{formatTnd(s.value)}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="flex h-[148px] items-center justify-center text-sm text-muted-foreground">
              Aucun coût sur la période
            </div>
          )}
        </ChartCard>
      </section>
    </div>
  )
}
