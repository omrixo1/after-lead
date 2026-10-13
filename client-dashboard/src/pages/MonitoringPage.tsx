import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { fetchAppReceipts, retryAppReceipt, type WebhookReceiptRow } from '@/lib/apps-api'
import { fetchPlatformTenantConnections, fetchPlatformTenants } from '@/lib/platform-tenants-api'
import { apiFetch } from '@/lib/api'
import { Button } from '@/components/ui/button'

type AppsAlert = {
  severity: 'P0' | 'P1' | 'P2'
  code: string
  title: string
  detail: string
  href?: string
}

export function MonitoringPage() {
  const { token } = useAuth()
  const [receipts, setReceipts] = useState<Array<WebhookReceiptRow & { tenantName?: string; connectionName?: string; connectionId: string }>>([])
  const [alerts, setAlerts] = useState<AppsAlert[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [payload, setPayload] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return
    void (async () => {
      try {
        const alertRes = await apiFetch<{ alerts: AppsAlert[] }>('/platform/apps/alerts', { token }).catch(() => ({
          alerts: [] as AppsAlert[],
        }))
        setAlerts(alertRes.alerts ?? [])
        const tenants = await fetchPlatformTenants(token)
        const all: Array<WebhookReceiptRow & { tenantName?: string; connectionName?: string; connectionId: string }> = []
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
      <div>
        <h1 className="text-lg font-semibold">Monitoring webhooks</h1>
        <p className="text-[13px] text-neutral-500">FAILED / DEAD en premier — retry plateforme</p>
      </div>
      {alerts.length ? (
        <ul className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50/80 p-3 dark:border-amber-900 dark:bg-amber-950/30">
          {alerts.slice(0, 20).map((a, i) => (
            <li key={`${a.code}-${i}`} className="text-[13px]">
              <span className="font-semibold text-amber-900 dark:text-amber-100">
                [{a.severity}] {a.title}
              </span>
              <p className="text-[12px] text-amber-800/90 dark:text-amber-200/80">{a.detail}</p>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {!receipts.length && !error ? (
        <div className="flex items-center gap-2 text-sm text-neutral-500">
          <Loader2 className="size-4 animate-spin" /> Chargement…
        </div>
      ) : (
        <ul className="divide-y divide-neutral-100 rounded-2xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900">
          {receipts.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[13px]">
              <div className="min-w-0">
                <p className="font-medium">
                  {row.tenantName} · {row.connectionName} · {row.topic}
                </p>
                <p className="text-[12px] text-neutral-500">
                  <span className={row.status === 'DEAD' || row.status === 'FAILED' ? 'font-semibold text-red-600' : ''}>
                    {row.status}
                  </span>
                  {' · '}
                  {new Date(row.createdAt).toLocaleString()}
                  {row.lastError ? ` · ${row.lastError}` : ''}
                </p>
              </div>
              <div className="flex gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setPayload(JSON.stringify({ id: row.id, topic: row.topic, status: row.status, lastError: row.lastError }, null, 2))}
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
                        .then(() => setReceipts((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: 'PENDING' } : r))))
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
          <button type="button" className="mt-2 block text-teal-700" onClick={() => setPayload(null)}>
            Fermer
          </button>
        </pre>
      ) : null}
    </div>
  )
}
