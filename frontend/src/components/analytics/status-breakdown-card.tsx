import type { AnalyticsStatusBreakdown } from '@/lib/analytics-api'
import { cn } from '@/lib/utils'

import { DualMoney } from '@/components/analytics/dual-money'
import { AnalyticsCard, SectionDesc, SectionTitle } from '@/components/analytics/analytics-dashboard-ui'
import { StatusDonut } from '@/components/analytics/status-donut'

const DONUT_COLORS: Record<string, string> = {
  CONFIRMED: '#8B5CF6',
  SHIPPED: '#10B981',
  CANCELLED: '#F43F5E',
  RETURNED: '#F59E0B',
  PENDING: '#3B82F6',
  OPEN: '#6366F1',
}

const DONUT_DOT_CLASS: Record<string, string> = {
  CONFIRMED: 'bg-violet-500',
  SHIPPED: 'bg-emerald-500',
  CANCELLED: 'bg-rose-500',
  RETURNED: 'bg-amber-500',
  PENDING: 'bg-blue-500',
  OPEN: 'bg-indigo-500',
}

const STATUS_LABEL: Record<string, string> = {
  PENDING: 'En attente',
  OPEN: 'Ouverte',
  CONFIRMED: 'Confirmée',
  SHIPPED: 'Livrée',
  CANCELLED: 'Annulée',
  RETURNED: 'Retournée',
}

function buildDonutRows(statusBreakdown: AnalyticsStatusBreakdown[] | undefined) {
  return (
    statusBreakdown
      ?.filter((s) => s.count > 0)
      .map((s) => ({
        id: s.status,
        name: STATUS_LABEL[s.status] ?? s.status,
        value: s.revenue ?? 0,
        count: s.count,
        status: s.status,
      })) ?? []
  )
}

export function StatusBreakdownCard({
  statusBreakdown,
  fxRate,
  animateReady = true,
}: {
  statusBreakdown: AnalyticsStatusBreakdown[] | undefined
  fxRate: number | null
  animateReady?: boolean
}) {
  const rows = buildDonutRows(statusBreakdown)
  const totalRevenue = rows.reduce((s, d) => s + d.value, 0)
  const totalOrders = rows.reduce((s, d) => s + d.count, 0)

  const slices = rows.map((d) => ({
    id: d.status,
    label: d.name,
    value: d.value,
    color: DONUT_COLORS[d.status] ?? '#94a3b8',
  }))

  return (
    <AnalyticsCard accent="violet">
      <SectionTitle>Répartition par statut</SectionTitle>
      <SectionDesc>Part du revenu par statut commande</SectionDesc>

      <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="shrink-0 sm:pt-1">
          <StatusDonut
            data={slices}
            totalAmount={totalRevenue}
            fxRate={fxRate}
            orderCount={totalOrders}
            animate={animateReady}
          />
        </div>

        {rows.length > 0 ? (
          <ul className="min-w-0 flex-1 space-y-1.5 sm:max-w-[280px]">
            {rows.map((d) => {
              const pct = totalRevenue > 0 ? d.value / totalRevenue : 0
              return (
                <li
                  key={d.status}
                  className="group flex items-center gap-2.5 rounded-xl border border-transparent px-2.5 py-2 transition-colors hover:border-[#E5E7EB] hover:bg-[#F9FAFB] dark:hover:border-border dark:hover:bg-muted/30"
                >
                  <span
                    className={cn(
                      'size-2.5 shrink-0 rounded-full ring-2 ring-white dark:ring-[var(--brand-black)]',
                      DONUT_DOT_CLASS[d.status] ?? 'bg-slate-400',
                    )}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-medium text-[#1F2937] dark:text-foreground">
                        {d.name}
                      </span>
                      <span className="shrink-0 text-xs font-semibold tabular-nums text-[#4338CA] dark:text-indigo-300">
                        {(pct * 100).toFixed(0)} %
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-baseline justify-between gap-2">
                      <span className="text-[11px] tabular-nums text-[#9CA3AF]">
                        {d.count.toLocaleString('fr-FR')} cmd.
                      </span>
                      <DualMoney
                        value={d.value}
                        fxRate={fxRate}
                        className="text-xs font-semibold tabular-nums text-[#374151] dark:text-foreground"
                        secondaryClassName="text-[10px] font-normal"
                      />
                    </div>
                    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-[#EEF2FF] dark:bg-indigo-950/40">
                      <div
                        className={cn(
                          'h-full rounded-full transition-[width] duration-500 ease-out',
                          DONUT_DOT_CLASS[d.status] ?? 'bg-slate-400',
                        )}
                        style={{ width: `${Math.max(pct * 100, 2)}%` }}
                      />
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : null}
      </div>
    </AnalyticsCard>
  )
}
