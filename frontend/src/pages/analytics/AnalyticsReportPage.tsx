import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Download } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  ANALYTICS_REPORTS,
  analyticsExportUrl,
  fetchAnalyticsReport,
  type AnalyticsFilters,
  type AnalyticsReportId,
} from '@/lib/analytics-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { getApiFetchBase } from '@/lib/api-base'
import { cn } from '@/lib/utils'
import { AnalyticsFilterBar, formatDelta } from '@/pages/analytics/AnalyticsFilterBar'

const PATH_TO_ID: Record<string, AnalyticsReportId> = Object.fromEntries(
  ANALYTICS_REPORTS.map((r) => [r.path, r.id]),
) as Record<string, AnalyticsReportId>

function money(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return '—'
  return new Intl.NumberFormat('fr-TN', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(n)
}

export function AnalyticsReportPage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const { reportPath } = useParams()
  const reportId = PATH_TO_ID[reportPath ?? ''] ?? 'orders'
  const meta = ANALYTICS_REPORTS.find((r) => r.id === reportId)

  const [filters, setFilters] = useState<AnalyticsFilters>({
    preset: '30d',
    dateBase: 'created',
    memberIds: [],
    connectionId: null,
    provider: null,
  })
  const [data, setData] = useState<Record<string, unknown> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!token) return
    setLoading(true)
    setError(null)
    try {
      const res = await fetchAnalyticsReport(token, reportId, filters)
      setData(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [token, reportId, filters])

  useEffect(() => {
    void load()
  }, [load])

  const filtersData = data?.filtersData as
    | { members?: Array<{ id: string; name: string }>; shops?: Array<{ id: string; name: string; provider: string }>; channels?: string[] }
    | undefined
  const emptyHints = (data?.emptyHints as string[]) ?? []
  const kpis = (data?.kpis as Record<string, { value?: number | null; delta?: number | null }>) ?? {}

  const exportTable = useMemo(() => {
    if (reportId === 'products') return 'profitability'
    if (reportId === 'teams') return 'members'
    if (reportId === 'delivery') return 'zones'
    if (reportId === 'agents') return 'agents'
    if (reportId === 'confirmations') return 'speedBuckets'
    if (reportId === 'presence') return 'heatmap'
    return 'statusBreakdown'
  }, [reportId])

  async function downloadCsv() {
    if (!token) return
    const path = analyticsExportUrl(reportId, exportTable, filters)
    const res = await fetch(`${getApiFetchBase()}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    const csv = await res.text()
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `analytics-${reportId}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
        <div>
          <Link to="/app/analytics" className="text-[12px] text-neutral-500 hover:text-neutral-800">
            ← {t('analytics.title')}
          </Link>
          <h1 className="text-[18px] font-semibold tracking-tight">
            {meta ? t(meta.titleKey as MessageKey) : reportId}
          </h1>
        </div>
        <Button type="button" variant="secondary" size="sm" onClick={() => void downloadCsv()}>
          <Download className="size-3.5" />
          CSV
        </Button>
      </div>

      <AnalyticsFilterBar
        filters={filters}
        onChange={setFilters}
        filtersData={filtersData}
        restricted={Boolean(data?.restricted)}
      />

      <div className="min-h-0 flex-1 overflow-auto p-4 md:p-6">
        {loading ? (
          <p className="text-sm text-neutral-500">{t('common.loading')}</p>
        ) : error ? (
          <p className="text-sm text-red-600">{error}</p>
        ) : (
          <>
            {emptyHints.length ? (
              <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                {emptyHints.map((h) => (
                  <p key={h}>{h}</p>
                ))}
              </div>
            ) : null}

            {Object.keys(kpis).length ? (
              <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {Object.entries(kpis).map(([key, kpi]) => (
                  <div
                    key={key}
                    className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900"
                  >
                    <p className="text-[12px] text-neutral-500">{key}</p>
                    <p className="mt-1 text-[20px] font-semibold tabular-nums tracking-tight">
                      {typeof kpi?.value === 'number'
                        ? key.toLowerCase().includes('rate') || key.toLowerCase().includes('share')
                          ? kpi.value == null
                            ? '—'
                            : `${kpi.value}%`
                          : money(kpi.value)
                        : kpi?.value == null
                          ? '—'
                          : String(kpi.value)}
                    </p>
                    <p
                      className={cn(
                        'mt-1 text-[12px] font-medium',
                        kpi?.delta == null
                          ? 'text-neutral-400'
                          : kpi.delta > 0
                            ? 'text-emerald-600'
                            : kpi.delta < 0
                              ? 'text-red-600'
                              : 'text-neutral-400',
                      )}
                    >
                      {formatDelta(kpi?.delta, typeof kpi?.value === 'number' ? kpi.value : undefined)}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}

            <ReportBody reportId={reportId} data={data ?? {}} />
          </>
        )}
      </div>
    </div>
  )
}

function ReportBody({ reportId, data }: { reportId: AnalyticsReportId; data: Record<string, unknown> }) {
  if (reportId === 'orders') {
    return (
      <div className="space-y-6">
        <TableCard title="Statuts" rows={(data.statusBreakdown as never) ?? []} />
        <TableCard title="Canaux" rows={(data.byChannel as never) ?? []} />
        <TableCard title="Gouvernorats" rows={(data.byGovernorate as never) ?? []} />
        <TableCard title="Plus hautes" rows={(data.highestOrders as never) ?? []} />
        <TableCard title="Plus basses" rows={(data.lowestOrders as never) ?? []} />
        <TableCard title="Top clients" rows={(data.topCustomers as never) ?? []} />
      </div>
    )
  }
  if (reportId === 'products') {
    const funnel = data.funnel as Record<string, number> | undefined
    return (
      <div className="space-y-6">
        {funnel ? (
          <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <p className="mb-2 text-[13px] font-semibold">Tunnel</p>
            <p className="text-[13px] text-neutral-600 dark:text-neutral-300">
              {funnel.created} → {funnel.confirmed} → {funnel.shipped} → {funnel.delivered}
            </p>
          </div>
        ) : null}
        <TableCard title="Rentabilité" rows={(data.profitability as never) ?? []} />
      </div>
    )
  }
  if (reportId === 'agents') {
    return (
      <div className="space-y-6">
        <TableCard title="Agents" rows={(data.agents as never) ?? []} />
        <TableCard title="Statuts" rows={(data.statusBreakdown as never) ?? []} />
        {data.sell ? (
          <pre className="overflow-auto rounded-xl bg-neutral-50 p-3 text-[12px] dark:bg-neutral-950">
            {JSON.stringify(data.sell, null, 2)}
          </pre>
        ) : null}
      </div>
    )
  }
  if (reportId === 'teams') {
    return <TableCard title="Équipe" rows={(data.members as never) ?? []} />
  }
  if (reportId === 'confirmations') {
    return (
      <div className="space-y-6">
        <TableCard title="Vitesse vs confirmation" rows={(data.speedBuckets as never) ?? []} />
        <TableCard title="Agents" rows={(data.agents as never) ?? []} />
        <TableCard title="Charge" rows={(data.workload as never) ?? []} />
        {data.queue ? (
          <pre className="overflow-auto rounded-xl bg-neutral-50 p-3 text-[12px] dark:bg-neutral-950">
            {JSON.stringify(data.queue, null, 2)}
          </pre>
        ) : null}
      </div>
    )
  }
  if (reportId === 'presence') {
    return <TableCard title="Heatmap" rows={(data.heatmap as never) ?? []} />
  }
  return (
    <div className="space-y-6">
      <TableCard title="Transporteurs" rows={(data.carriers as never) ?? []} />
      <TableCard title="Zones" rows={(data.zones as never) ?? []} />
      <TableCard title="Zones à éviter" rows={(data.avoidZones as never) ?? []} />
      <TableCard title="Colis bloqués" rows={(data.blocked as never) ?? []} />
      <TableCard title="Raisons de blocage" rows={(data.blockReasons as never) ?? []} />
    </div>
  )
}

function TableCard({ title, rows }: { title: string; rows: Array<Record<string, unknown>> }) {
  if (!rows?.length) {
    return (
      <div className="rounded-2xl border border-dashed border-neutral-200 p-4 text-[13px] text-neutral-500 dark:border-neutral-700">
        {title} — aucune donnée
      </div>
    )
  }
  const keys = Object.keys(rows[0]!).filter((k) => typeof rows[0]![k] !== 'object')
  return (
    <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
      <div className="border-b border-neutral-100 px-4 py-2.5 text-[13px] font-semibold dark:border-neutral-800">
        {title}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[12.5px]">
          <thead className="bg-neutral-50 text-neutral-500 dark:bg-neutral-950">
            <tr>
              {keys.map((k) => (
                <th key={k} className="px-3 py-2 font-medium">
                  {k}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 40).map((row, i) => (
              <tr key={i} className="border-t border-neutral-100 dark:border-neutral-800">
                {keys.map((k) => (
                  <td key={k} className="px-3 py-2 tabular-nums">
                    {row[k] == null ? '—' : String(row[k])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
