import { useEffect, useMemo, useState } from 'react'
import { formatMoney } from '@afterlead/shared'
import { Link } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { KpiBoardSkeleton } from '@/components/skeletons/page-skeletons'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { fetchMyUpsellHistory } from '@/lib/upsell-points-api'
import { IndexTable as DataTable, type DataTableColumn } from '@afterlead/ui'
import { Card, PageHeader } from '@afterlead/ui'

const KINDS = new Set([
  'QUANTITY_UPSELL',
  'CROSS_SELL',
  'UPGRADE',
  'DOWN_SELL',
  'PRODUCT_BONUS',
  'MANUAL_ADJUST',
])
const STATUSES = new Set(['PENDING', 'VALIDATED', 'CANCELLED', 'PAID'])

export function MyUpsellPointsPage() {
  const { token } = useAuth()
  const { t } = useI18n()
  const kindLabel = (kind: string) =>
    KINDS.has(kind) ? t(`upsell.points.kind.${kind}` as MessageKey) : kind
  const statusLabel = (status: string) =>
    STATUSES.has(status) ? t(`upsell.points.status.${status}` as MessageKey) : status
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchMyUpsellHistory>> | null>(
    null,
  )
  const [error, setError] = useState<string | null>(null)

  const historyColumns = useMemo((): Array<DataTableColumn<NonNullable<typeof data>['rows'][number]>> => {
    if (!data) return []
    return [
      {
        id: 'order',
        header: t('upsell.points.col.order'),
        cell: (r) => (
          <Link
            to={`/app/orders?q=${encodeURIComponent(r.externalNumber || r.orderId)}`}
            className="font-medium hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            {r.externalNumber || r.orderId.slice(0, 8)}
          </Link>
        ),
      },
      { id: 'type', header: t('upsell.points.col.type'), cell: (r) => kindLabel(r.kind) },
      {
        id: 'value',
        header: t('upsell.points.col.value'),
        align: 'end',
        cell: (r) => formatMoney(r.addedValueTnd),
      },
      {
        id: 'points',
        header: t('upsell.points.col.points'),
        align: 'end',
        cell: (r) => r.points.toFixed(1),
      },
      { id: 'status', header: t('upsell.points.col.status'), cell: (r) => statusLabel(r.status) },
    ]
  }, [data, kindLabel, statusLabel, t])

  useEffect(() => {
    if (!token) return
    fetchMyUpsellHistory(token)
      .then(setData)
      .catch((e: Error) => setError(e.message))
  }, [token])

  if (!data && !error) {
    return (
      <div className="mx-auto max-w-3xl p-4 pb-10">
        <KpiBoardSkeleton
          kpis={3}
          columns={5}
          columnWidths={['1fr', '1fr', '80px', '100px', '120px']}
          cellKinds={['medium', 'medium', 'badge', 'money', 'medium']}
        />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 pb-10">
      <PageHeader
        title={t('upsell.points.myPoints')}
        subtitle={t('upsell.points.subtitle')}
      />
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Kpi label={t('upsell.points.status.VALIDATED')} value={String(Math.round(data.usage.validatedPoints))} />
            <Kpi label={t('upsell.points.status.PENDING')} value={String(Math.round(data.usage.pendingPoints))} />
            <Kpi
              label={t('upsell.points.kpi.tndEquivalent')}
              value={formatMoney(data.convertedValidatedTnd)}
            />
          </div>
          {data.rank.rank ? (
            <p className="text-body-md text-content-secondary">
              {t('upsell.points.rank', {
                rank: data.rank.rank,
                total: data.rank.totalAgents,
                points: Math.round(data.rank.monthValidated),
              })}
            </p>
          ) : null}
          <DataTable
            rows={data.rows}
            columns={historyColumns}
            rowKey={(r) => r.id}
            pageSize={Math.max(data.rows.length, 1)}
            emptyTitle={t('upsell.points.empty')}
            aria-label={t('upsell.points.myPoints')}
          />
        </>
      ) : null}
    </div>
  )
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <Card variant="subtle">
      <p className="text-body-xs text-content-secondary">{label}</p>
      <p className="text-lg font-semibold tabular-nums text-content">{value}</p>
    </Card>
  )
}
