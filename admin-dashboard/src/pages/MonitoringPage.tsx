import { useEffect, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { fetchAppReceipts, retryAppReceipt, type WebhookReceiptRow } from '@/lib/apps-api'
import { fetchPlatformTenantConnections, fetchPlatformTenants } from '@/lib/platform-tenants-api'
import { listAiErrors, type AiErrorEventRow } from '@/lib/admin-ai-api'
import { apiFetch } from '@/lib/api'
import { apiTextOr, type ApiTextRef } from '@/lib/api-text'
import { useI18n, getAppLocale } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { PrintHealthCard } from '@/components/platform/print-health-card'
import { StockConsistencyCard } from '@/components/platform/stock-consistency-card'
import { PageHeader, SkeletonTable } from '@afterlead/ui'
import { cn } from '@/lib/utils'
import { formatDateTime } from '@afterlead/shared'

type AppsAlert = {
  severity: 'P0' | 'P1' | 'P2'
  code: string
  title: string
  detail: string
  titleText?: ApiTextRef
  detailText?: ApiTextRef
  href?: string
}

type WebhookCallbackRow = {
  id: string
  tenantName: string
  externalAccountId: string
  status: string
  lastRegisteredCallbackUrl: string | null
  expectedCallbackUrl: string | null
  mismatch: boolean
  lastWebhookAt: string | null
  lastBootResyncError: string | null
}

type WebhookCallbacksResponse = {
  publicApiUrl: string | null
  expectedCallbackUrl: string | null
  blockedReason: string | null
  connections: WebhookCallbackRow[]
}

type CarrierRegionRow = {
  id: string
  level: string
  externalId: number
  name: string
  nameAr: string | null
  matchedGov: string | null
  matchedDelegation: string | null
  matchKind: string
}

const TN_GOVERNORATES = [
  'Ariana', 'Béja', 'Ben Arous', 'Bizerte', 'Gabès', 'Gafsa', 'Jendouba',
  'Kairouan', 'Kasserine', 'Kébili', 'Le Kef', 'Mahdia', 'Manouba',
  'Médenine', 'Monastir', 'Nabeul', 'Sfax', 'Sidi Bouzid', 'Siliana',
  'Sousse', 'Tataouine', 'Tozeur', 'Tunis', 'Zaghouan',
]

export function MonitoringPage() {
  const { token } = useAuth()
  const { locale } = useI18n()
  const [receipts, setReceipts] = useState<
    Array<WebhookReceiptRow & { tenantName?: string; connectionName?: string; connectionId: string }>
  >([])
  const [alerts, setAlerts] = useState<AppsAlert[]>([])
  const [callbacks, setCallbacks] = useState<WebhookCallbacksResponse | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [payload, setPayload] = useState<string | null>(null)
  const [intigoRegions, setIntigoRegions] = useState<CarrierRegionRow[]>([])
  const [regionDraft, setRegionDraft] = useState<Record<string, { gov: string; delegation: string }>>({})
  const [aiErrors, setAiErrors] = useState<AiErrorEventRow[]>([])

  useEffect(() => {
    if (!token) return
    void (async () => {
      try {
        const [alertRes, cbRes, aiErrRes] = await Promise.all([
          apiFetch<{ alerts: AppsAlert[] }>('/platform/apps/alerts', { token }).catch(() => ({
            alerts: [] as AppsAlert[],
          })),
          apiFetch<WebhookCallbacksResponse>('/platform/apps/webhook-callbacks', { token }).catch(
            () => null,
          ),
          listAiErrors(token, { limit: 50, sinceHours: 168 }).catch(() => [] as AiErrorEventRow[]),
        ])
        setAlerts(alertRes.alerts ?? [])
        setCallbacks(cbRes)
        setAiErrors(aiErrRes ?? [])

        const regionsRes = await apiFetch<{ items: CarrierRegionRow[] }>(
          '/platform/apps/intigo/regions/unmatched',
          { token },
        ).catch(() => ({ items: [] as CarrierRegionRow[] }))
        setIntigoRegions(regionsRes.items ?? [])

        const tenants = await fetchPlatformTenants(token)
        const all: Array<
          WebhookReceiptRow & { tenantName?: string; connectionName?: string; connectionId: string }
        > = []
        for (const tenant of tenants.slice(0, 30)) {
          const connections = await fetchPlatformTenantConnections(token, tenant.id).catch(() => [])
          for (const conn of connections) {
            const rows = await fetchAppReceipts(token, conn.id, tenant.id).catch(() => [])
            for (const r of rows) {
              all.push({
                ...r,
                connectionId: conn.id,
                tenantName: tenant.name,
                connectionName: conn.name,
              })
            }
          }
        }
        all.sort((a, b) => {
          const rank = (s: string) => (s === 'DEAD' ? 0 : s === 'FAILED' ? 1 : 2)
          const d = rank(a.status) - rank(b.status)
          if (d !== 0) return d
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        })
        setReceipts(all.slice(0, 100))
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erreur')
      }
    })()
  }, [token])

  return (
    <div className="space-y-4">
      <PageHeader
        title="Monitoring"
        subtitle="Webhooks · callbacks · erreurs IA"
        className="mb-0"
      />

      <PrintHealthCard />

      <StockConsistencyCard />

      <section className="space-y-2 rounded-2xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="text-sm font-semibold">Erreurs IA</h2>
        <p className="text-[12px] text-neutral-500">
          Journal des échecs assistant (7 derniers jours) — code, réf. requête, détails serveur.
        </p>
        <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
          {aiErrors.map((e) => (
            <li key={e.id} className="px-1 py-2 text-[13px]">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-medium">
                  <span className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[11px] dark:bg-neutral-800">
                    {e.code}
                  </span>{' '}
                  {e.message}
                </p>
                <span className="text-[11px] text-neutral-500">
                  {new Date(e.createdAt).toLocaleString('fr-TN-u-hc-h23')}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-neutral-500">
                réf. <span className="font-mono">{e.requestId}</span>
                {e.tenantId ? ` · tenant ${e.tenantId.slice(0, 8)}…` : ''}
                {e.userId ? ` · user ${e.userId.slice(0, 8)}…` : ''}
                {` · ${e.feature}`}
              </p>
              {e.details ? (
                <pre className="mt-1 max-h-24 overflow-auto rounded-md bg-neutral-50 p-2 text-[10px] text-neutral-600 dark:bg-neutral-950 dark:text-neutral-400">
                  {e.details}
                </pre>
              ) : null}
            </li>
          ))}
          {!aiErrors.length ? (
            <li className="py-3 text-[12px] text-neutral-500">Aucune erreur IA récente</li>
          ) : null}
        </ul>
      </section>

      {callbacks ? (
        <section className="space-y-2 rounded-2xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="text-[12px] text-neutral-500">
            <span className="font-medium text-neutral-700 dark:text-neutral-200">PUBLIC_API_URL</span>{' '}
            {callbacks.publicApiUrl ?? '—'}
            <br />
            <span className="font-medium text-neutral-700 dark:text-neutral-200">
              Expected callback
            </span>{' '}
            {callbacks.expectedCallbackUrl ?? '—'}
          </div>
          {callbacks.blockedReason ? (
            <p className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-[12px] text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              {callbacks.blockedReason}
            </p>
          ) : null}
          <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {callbacks.connections.map((c) => (
              <li
                key={c.id}
                className={cn(
                  'px-1 py-2 text-[13px]',
                  c.mismatch && 'rounded-lg bg-red-50 dark:bg-red-950/30',
                )}
              >
                <p className={cn('font-medium', c.mismatch && 'text-red-700 dark:text-red-300')}>
                  {c.tenantName} · {c.externalAccountId}{' '}
                  <span className="text-[11px] font-normal text-neutral-500">{c.status}</span>
                  {c.mismatch ? (
                    <span className="ms-2 text-[11px] font-semibold uppercase text-red-600">
                      mismatch
                    </span>
                  ) : null}
                </p>
                <p
                  className={cn(
                    'break-all text-[12px]',
                    c.mismatch ? 'text-red-700 dark:text-red-300' : 'text-neutral-500',
                  )}
                >
                  registered: {c.lastRegisteredCallbackUrl ?? '(never)'}
                  <br />
                  expected: {c.expectedCallbackUrl ?? '—'}
                </p>
              </li>
            ))}
            {!callbacks.connections.length ? (
              <li className="py-2 text-[12px] text-neutral-500">Aucune connexion Shopify</li>
            ) : null}
          </ul>
        </section>
      ) : null}

      {alerts.length ? (
        <ul className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50/80 p-3 dark:border-amber-900 dark:bg-amber-950/30">
          {alerts.slice(0, 20).map((a, i) => (
            <li key={`${a.code}-${i}`} className="text-[13px]">
              <span
                className={cn(
                  'font-semibold',
                  a.severity === 'P0'
                    ? 'text-red-700 dark:text-red-300'
                    : 'text-amber-900 dark:text-amber-100',
                )}
              >
                [{a.severity}] {apiTextOr(a.titleText, a.title, locale)}
              </span>
              <p className="text-[12px] text-amber-800/90 dark:text-amber-200/80">
                {apiTextOr(a.detailText, a.detail, locale)}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
      {intigoRegions.length ? (
        <section className="space-y-2 rounded-2xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
          <p className="text-[13px] font-medium text-neutral-800 dark:text-neutral-100">
            Régions Intigo non appariées ({intigoRegions.length})
          </p>
          <p className="text-[12px] text-neutral-500">
            Noms de villes / délégations Intigo sans correspondance gouvernorat fiable — corrigez
            l’appariement (il ne sera plus écrasé par les synchronisations).
          </p>
          <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {intigoRegions.slice(0, 100).map((row) => {
              const draft = regionDraft[row.id] ?? {
                gov: row.matchedGov ?? '',
                delegation: row.matchedDelegation ?? '',
              }
              return (
                <li key={row.id} className="flex flex-wrap items-center gap-2 py-2 text-[13px]">
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{row.name}</span>
                    {row.nameAr ? <span className="text-neutral-500"> · {row.nameAr}</span> : null}
                    <span className="block text-[11px] text-neutral-400">
                      {row.level} #{row.externalId} · {row.matchKind}
                    </span>
                  </span>
                  <select
                    className="h-8 rounded-md border border-neutral-200 bg-white px-1.5 text-[12px] dark:border-neutral-700 dark:bg-neutral-900"
                    value={draft.gov}
                    aria-label="Gouvernorat"
                    onChange={(e) =>
                      setRegionDraft((prev) => ({
                        ...prev,
                        [row.id]: { ...draft, gov: e.target.value },
                      }))
                    }
                  >
                    <option value="">Gouvernorat…</option>
                    {TN_GOVERNORATES.map((gov) => (
                      <option key={gov} value={gov}>
                        {gov}
                      </option>
                    ))}
                  </select>
                  <input
                    className="h-8 w-[160px] rounded-md border border-neutral-200 bg-white px-2 text-[12px] dark:border-neutral-700 dark:bg-neutral-900"
                    value={draft.delegation}
                    placeholder="Délégation"
                    aria-label="Délégation"
                    onChange={(e) =>
                      setRegionDraft((prev) => ({
                        ...prev,
                        [row.id]: { ...draft, delegation: e.target.value },
                      }))
                    }
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy || !token}
                    onClick={() => {
                      if (!token) return
                      setBusy(true)
                      apiFetch(`/platform/apps/intigo/regions/${row.id}`, {
                        token,
                        method: 'PATCH',
                        body: JSON.stringify({
                          matchedGov: draft.gov || null,
                          matchedDelegation: draft.delegation || null,
                        }),
                      })
                        .then(() => setIntigoRegions((prev) => prev.filter((r) => r.id !== row.id)))
                        .catch((err: Error) => setError(err.message))
                        .finally(() => setBusy(false))
                    }}
                  >
                    Apparier
                  </Button>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}

      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {!receipts.length && !error ? (
        <SkeletonTable rows={6} columns={3} />
      ) : (
        <ul className="divide-y divide-neutral-100 rounded-2xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900">
          {receipts.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[13px]"
            >
              <div className="min-w-0">
                <p className="font-medium">
                  {row.tenantName} · {row.connectionName} · {row.topic}
                </p>
                <p className="text-[12px] text-neutral-500">
                  <span
                    className={
                      row.status === 'DEAD' || row.status === 'FAILED'
                        ? 'font-semibold text-red-600'
                        : ''
                    }
                  >
                    {row.status}
                  </span>
                  {' · '}
                  {formatDateTime(row.createdAt, getAppLocale())}
                  {row.lastError ? ` · ${row.lastError}` : ''}
                </p>
              </div>
              <div className="flex gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setPayload(
                      JSON.stringify(
                        {
                          id: row.id,
                          topic: row.topic,
                          status: row.status,
                          lastError: row.lastError,
                        },
                        null,
                        2,
                      ),
                    )
                  }
                >
                  Payload
                </Button>
                {(row.status === 'DEAD' || row.status === 'FAILED') && token ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      setBusy(true)
                      retryAppReceipt(token, row.connectionId, row.id)
                        .then(() =>
                          setReceipts((prev) =>
                            prev.map((r) => (r.id === row.id ? { ...r, status: 'PENDING' } : r)),
                          ),
                        )
                        .catch((err: Error) => setError(err.message))
                        .finally(() => setBusy(false))
                    }}
                  >
                    Retry
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      {payload ? (
        <pre className="overflow-auto rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-[11px] dark:border-neutral-700 dark:bg-neutral-950">
          {payload}
          <Button variant="link" size="sm" className="mt-2" onClick={() => setPayload(null)}>
            Fermer
          </Button>
        </pre>
      ) : null}
    </div>
  )
}
