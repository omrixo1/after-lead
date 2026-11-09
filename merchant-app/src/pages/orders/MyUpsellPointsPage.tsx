import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { KpiBoardSkeleton } from '@/components/skeletons/page-skeletons'
import { fetchMyUpsellHistory } from '@/lib/upsell-points-api'
import { PageHeader } from '@afterlead/ui'

const KIND_FR: Record<string, string> = {
  QUANTITY_UPSELL: 'Upsell quantité',
  CROSS_SELL: 'Cross-sell',
  UPGRADE: 'Montée en gamme',
  DOWN_SELL: 'Down-sell',
  PRODUCT_BONUS: 'Bonus produit',
  MANUAL_ADJUST: 'Ajustement',
}

const STATUS_FR: Record<string, string> = {
  PENDING: 'En attente',
  VALIDATED: 'Validés',
  CANCELLED: 'Annulés',
  PAID: 'Payés',
}

export function MyUpsellPointsPage() {
  const { token } = useAuth()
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
        title="Mes points"
        subtitle="Historique upsell / cross-sell — conversion en prime à la paie"
      />
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Kpi label="Validés" value={String(Math.round(data.usage.validatedPoints))} />
            <Kpi label="En attente" value={String(Math.round(data.usage.pendingPoints))} />
            <Kpi
              label="Équiv. TND (validés)"
              value={`${data.convertedValidatedTnd.toFixed(3)} TND`}
            />
          </div>
          {data.rank.rank ? (
            <p className="text-[13px] text-neutral-600 dark:text-neutral-300">
              Rang du mois : #{data.rank.rank} / {data.rank.totalAgents} ·{' '}
              {Math.round(data.rank.monthValidated)} pts
            </p>
          ) : null}
          <div className="overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b text-left text-[11px] uppercase text-neutral-500">
                  <th className="px-3 py-2">Commande</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2 text-end">Valeur</th>
                  <th className="px-3 py-2 text-end">Points</th>
                  <th className="px-3 py-2">Statut</th>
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
                    <td className="px-3 py-2">{KIND_FR[r.kind] ?? r.kind}</td>
                    <td className="px-3 py-2 text-end tabular-nums">
                      {r.addedValueTnd.toFixed(3)}
                    </td>
                    <td className="px-3 py-2 text-end tabular-nums">
                      {r.points.toFixed(1)}
                    </td>
                    <td className="px-3 py-2">{STATUS_FR[r.status] ?? r.status}</td>
                  </tr>
                ))}
                {!data.rows.length ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-neutral-500">
                      Aucun point pour l’instant — proposez des ajouts à la confirmation.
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
      <p className="text-[11px] text-neutral-500">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
    </div>
  )
}
