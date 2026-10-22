import { useCallback, useEffect, useState } from 'react'

import {
  AsyncBoundary,
  KpiCard,
  ORDER_STATUS_TONE,
  PageHeader,
  Skeleton,
  SkeletonKpi,
  StatusBadge,
} from '@afterlead/ui'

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

export function DashboardPage() {
  const { token } = useAuth()
  const [data, setData] = useState<DashboardSummary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(() => {
    if (!token) return
    setLoading(true)
    setError(null)
    apiFetch<DashboardSummary>('/platform/dashboard', { token })
      .then(setData)
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false))
  }, [token])

  useEffect(() => {
    load()
  }, [load])

  if (!data) {
    return (
      <AsyncBoundary
        loading={loading}
        error={error}
        onRetry={load}
        errorTitle="Impossible de charger le tableau de bord."
        errorMessage={error ?? undefined}
        skeleton={
          <div aria-busy="true" className="space-y-6">
            <div className="space-y-2">
              <Skeleton className="h-6 w-44 rounded-md" />
              <Skeleton variant="line" className="w-64 max-w-full" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <SkeletonKpi key={i} />
              ))}
            </div>
            <Skeleton className="h-56 rounded-xl" />
          </div>
        }
      >
        <div />
      </AsyncBoundary>
    )
  }

  const byStatus = data.connectionsByStatus
  return (
    <div className="space-y-6">
      <PageHeader title="Tableau de bord" subtitle="Vue d’ensemble plateforme" className="mb-0" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Marchands (tenants)" value={data.tenantsCount} />
        <KpiCard label="Commandes aujourd’hui" value={data.ordersToday} />
        <KpiCard label="Webhooks DEAD" value={data.deadWebhooks} />
        <KpiCard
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
                  <span className="flex items-center gap-1.5 text-neutral-500">
                    {row.provider} ·{' '}
                    <StatusBadge tone={ORDER_STATUS_TONE[row.status] ?? 'neutral'}>
                      {row.status}
                    </StatusBadge>
                  </span>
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
