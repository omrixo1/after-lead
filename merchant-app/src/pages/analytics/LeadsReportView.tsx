import { EmptyState, IndexTable as DataTable, type DataTableColumn } from '@afterlead/ui'
import { Phone } from 'lucide-react'

import { useI18n } from '@/lib/i18n'
import { AnalyticsKpi, AnalyticsReportSkeleton, AnalyticsSection, KPI_GRID } from '@/pages/analytics/analytics-ui'
import { formatCount, formatPct } from '@/pages/analytics/analytics-format'

type Campaign = {
  id: string
  label: string
  imported: number
  reached: number
  confirmed: number
  delivered: number
  reachedRate: number | null
  confirmedRate: number | null
  deliveredRate: number | null
}

function rateCell(value: number | null) {
  return value == null ? '—' : formatPct(value)
}

export function LeadsReportView({
  data,
  loading,
}: {
  data: Record<string, unknown> | null
  loading: boolean
}) {
  const { t } = useI18n()
  if (loading && !data) return <AnalyticsReportSkeleton kpiCount={4} chartCount={0} tableCols={8} />
  const campaigns = (Array.isArray(data?.campaigns) ? data!.campaigns : []) as Campaign[]
  const kpis = (data?.kpis ?? {}) as Record<string, number>
  const columns: DataTableColumn<Campaign>[] = [
    { id: 'label', header: t('leads.report.campaign'), cell: (r) => r.label },
    { id: 'imported', header: t('leads.report.imported'), cell: (r) => formatCount(r.imported) },
    { id: 'reached', header: t('leads.report.reached'), cell: (r) => formatCount(r.reached) },
    { id: 'confirmed', header: t('leads.report.confirmed'), cell: (r) => formatCount(r.confirmed) },
    { id: 'delivered', header: t('leads.report.delivered'), cell: (r) => formatCount(r.delivered) },
    { id: 'reachedRate', header: t('leads.report.reachedRate'), cell: (r) => rateCell(r.reachedRate) },
    { id: 'confirmedRate', header: t('leads.report.conversion'), cell: (r) => rateCell(r.confirmedRate) },
    { id: 'deliveredRate', header: t('leads.report.deliveredRate'), cell: (r) => rateCell(r.deliveredRate) },
  ]
  return (
    <div className="flex flex-col gap-4">
      <div className={KPI_GRID}>
        <AnalyticsKpi label={t('leads.report.imported')} value={kpis.imported ?? 0} />
        <AnalyticsKpi label={t('leads.report.reached')} value={kpis.reached ?? 0} />
        <AnalyticsKpi label={t('leads.report.confirmed')} value={kpis.confirmed ?? 0} />
        <AnalyticsKpi label={t('leads.report.delivered')} value={kpis.delivered ?? 0} />
      </div>
      <AnalyticsSection title={t('leads.report.title')}>
        {campaigns.length === 0 ? (
          <EmptyState size="compact" icon={Phone} title={t('leads.report.empty')} />
        ) : (
          <DataTable columns={columns} rows={campaigns} rowKey={(r) => r.id} />
        )}
      </AnalyticsSection>
    </div>
  )
}
