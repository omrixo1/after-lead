import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'

import { TweenNumber } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { apiFetch } from '@/lib/api'

type DashboardSummary = {
  tenantsCount: number
  connectionsByStatus: Record<string, number>
  ordersToday: number
  deadWebhooks: number
  recentErrors: Array<{
    id: string
    name: string
    provider: string
    status: string
    lastError: string | null
    externalAccountId: string
    tenant?: { name: string } | null
  }>
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-2xl border border-neutral-200 bg-white p-4 transition-shadow duration-[120ms] hover:shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
      <p className="text-[12px] font-medium text-neutral-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-teal-800 dark:text-teal-200">
        {typeof value === 'number' ? <TweenNumber value={value} /> : value}
      </p>
    </div>
  )
}

export function DashboardPage() {
  const { token } = useAuth()
  const [data, setData] = useState<DashboardSummary | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return
    apiFetch<DashboardSummary>('/platform/dashboard', { token })
      .then(setData)
      .catch((err: Error) => setError(err.message))
  }, [token])

  if (error) return <p className="text-sm text-red-600">{error}</p>
  if (!data) {
    return (
      <div className="flex items-center gap-2 text-sm text-neutral-500">
        <Loader2 className="size-4 animate-spin" /> Chargement…
      </div>
    )
  }

  const byStatus = data.connectionsByStatus
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold">Tableau de bord</h1>
        <p className="text-[13px] text-neutral-500">Vue d’ensemble plateforme</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Marchands (tenants)" value={data.tenantsCount} />
        <Stat label="Commandes aujourd’hui" value={data.ordersToday} />
        <Stat label="Webhooks DEAD" value={data.deadWebhooks} />
        <Stat
          label="Connexions"
          value={`${byStatus.CONNECTED ?? 0} OK · ${byStatus.ERROR ?? 0} err · ${byStatus.PENDING ?? 0} att.`}
        />
      </div>
      <section className="rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
        <div className="border-b border-neutral-100 px-4 py-3 dark:border-neutral-800">
          <h2 className="text-[13px] font-semibold">Erreurs récentes</h2>
        </div>
        <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
          {data.recentErrors.length === 0 ? (
            <li className="px-4 py-8 text-center text-[13px] text-neutral-500">Aucune erreur récente.</li>
          ) : (
            data.recentErrors.map((row) => (
              <li key={row.id} className="px-4 py-3 text-[13px]">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-medium">
                    {row.tenant?.name ?? '—'} · {row.name}
                  </span>
                  <span className="text-neutral-500">{row.provider} · {row.status}</span>
                </div>
                <p className="mt-0.5 truncate text-[12px] text-red-600">{row.lastError}</p>
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  )
}
