import { useEffect, useState } from 'react'
import { formatMoney } from '@afterlead/shared'
import { Link } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { KpiBoardSkeleton } from '@/components/skeletons/page-skeletons'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { fetchMyUpsellHistory } from '@/lib/upsell-points-api'
import { PageHeader } from '@afterlead/ui'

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
            <p className="text-body-md text-neutral-600 dark:text-neutral-300">
              {t('upsell.points.rank', {
                rank: data.rank.rank,
                total: data.rank.totalAgents,
                points: Math.round(data.rank.monthValidated),
              })}
            </p>
          ) : null}
          <div className="overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800">
            <table className="w-full text-body-md">
              <thead>
                <tr className="border-b text-start text-body-xs uppercase text-neutral-500">
                  <th className="px-3 py-2">{t('upsell.points.col.order')}</th>
                  <th className="px-3 py-2">{t('upsell.points.col.type')}</th>
                  <th className="px-3 py-2 text-end">{t('upsell.points.col.value')}</th>
                  <th className="px-3 py-2 text-end">{t('upsell.points.col.points')}</th>
                  <th className="px-3 py-2">{t('upsell.points.col.status')}</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id} className="border-b last:border-0">
                    <td className="px-3 py-2">
                      <Link
                        to={`/app/orders?q=${encodeURIComponent(r.externalNumber || r.orderId)}`}
                        className="font-medium hover:underline"
                      >
                        {r.externalNumber || r.orderId.slice(0, 8)}
                      </Link>
                    </td>
                    <td className="px-3 py-2">{kindLabel(r.kind)}</td>
                    <td className="px-3 py-2 text-end tabular-nums">
                      {formatMoney(r.addedValueTnd)}
                    </td>
                    <td className="px-3 py-2 text-end tabular-nums">
                      {r.points.toFixed(1)}
                    </td>
                    <td className="px-3 py-2">{statusLabel(r.status)}</td>
                  </tr>
                ))}
                {!data.rows.length ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-neutral-500">
                      {t('upsell.points.empty')}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  )
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-neutral-200 px-3 py-2 dark:border-neutral-800">
      <p className="text-body-xs text-neutral-500">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
    </div>
  )
}
