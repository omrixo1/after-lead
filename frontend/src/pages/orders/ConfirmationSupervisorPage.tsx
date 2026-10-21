import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Link, Navigate } from 'react-router-dom'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { dt, dtFont } from '@/components/data-table'
import {
  fetchSupervisorBoard,
  supervisorForcePresence,
  supervisorReleaseLock,
  type SupervisorBoard,
} from '@/lib/confirmation-api'
import { formatOrderRef } from '@/lib/format-order-ref'
import { useI18n } from '@/lib/i18n'
import { fetchQcItems, type QcItemsResponse } from '@/lib/inventory-api'
import { cn } from '@/lib/utils'
import { PriorityCriteriaDialog } from '@/pages/orders/confirmation-priority-criteria'
import { btnSecondary } from '@/pages/products/products-ui'
import { currentAppDateLocale } from '@/lib/date-format'

function fmtMs(ms: number | null | undefined) {
  if (ms == null || !Number.isFinite(ms)) return '—'
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${String(r).padStart(2, '0')}`
}

function fmtAge(ms: number | null | undefined) {
  if (ms == null) return '—'
  const h = Math.floor(ms / 3_600_000)
  const m = Math.floor((ms % 3_600_000) / 60_000)
  if (h > 0) return `${h}h ${m}m`
  return `${m} min`
}

function statusLabel(s: string) {
  if (s === 'ONLINE') return 'En ligne'
  if (s === 'PAUSE') return 'En pause'
  return 'Hors ligne'
}

export function ConfirmationSupervisorPage() {
  const { token, user } = useAuth()
  const { t } = useI18n()
  const [board, setBoard] = useState<SupervisorBoard | null>(null)
  const [qc, setQc] = useState<QcItemsResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [orderDialogOpen, setOrderDialogOpen] = useState(false)
  const canSupervise = canManageApps(user)

  async function reload() {
    if (!token) return
    const b = await fetchSupervisorBoard(token)
    setBoard(b)
    void fetchQcItems(token)
      .then(setQc)
      .catch(() => undefined)
  }

  useEffect(() => {
    if (!token || !canSupervise) return
    let cancelled = false
    void reload().catch((err: Error) => {
      if (!cancelled) setError(err.message)
    })
    const id = window.setInterval(() => {
      void reload().catch(() => undefined)
    }, 8_000)
    return () => {
      cancelled = true
      clearInterval(id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, canSupervise])

  if (!canSupervise) {
    return <Navigate to="/app/orders/confirmation" replace />
  }

  if (error) {
    return <p className="p-4 text-[13px] text-red-600">{error}</p>
  }
  if (!board) {
    return (
      <div className={cn('flex h-40 items-center justify-center gap-2 text-[13px]', dt.secondary)}>
        <Loader2 className="size-4 animate-spin" /> Chargement supervision…
      </div>
    )
  }

  const q = board.queue

  return (
    <section className="flex min-h-0 flex-col gap-3 overflow-auto p-4" style={dtFont}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={cn('text-[13px] font-medium', dt.primary)}>File d’appels</p>
        <button
          type="button"
          onClick={() => setOrderDialogOpen(true)}
          className="h-9 rounded-lg border border-neutral-200 bg-white px-3 text-[13px] font-medium dark:border-white/10 dark:bg-[#242424]"
        >
          Ordre des appels
        </button>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
        {(
          [
            { label: 'En attente', value: q.pending },
            { label: 'En attente de stock', value: q.awaitingStock ?? 0 },
            { label: 'Rappels en retard', value: q.callbacksDueNow },
            { label: 'Rappels dus dans l’heure', value: q.callbacksNextHour },
            { label: 'À revoir', value: q.needsReview ?? 0 },
            { label: 'Hors SLA', value: q.slaBreaches },
            { label: 'Plus ancienne', value: fmtAge(q.oldestPendingAgeMs) },
            {
              label: 'ETA file',
              value: q.etaMinutes != null ? `~${q.etaMinutes} min` : '—',
            },
          ] as const
        ).map((k) => (
          <div
            key={k.label}
            className="rounded-xl border border-neutral-200 bg-white px-3 py-2.5 dark:border-white/10 dark:bg-[#242424]"
          >
            <div className={cn('text-[11px] font-medium', dt.secondary)}>{k.label}</div>
            <div className={cn('mt-0.5 text-[16px] font-semibold tabular-nums', dt.primary, dt.nums)}>
              {k.value}
            </div>
          </div>
        ))}
      </div>

      {token ? (
        <PriorityCriteriaDialog
          open={orderDialogOpen}
          onOpenChange={setOrderDialogOpen}
          token={token}
          readOnly={false}
          onSaved={() => void reload()}
        />
      ) : null}

      {board.alerts.length ? (
        <ul className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-200">
          {board.alerts.map((a, i) => (
            <li key={`${a.type}-${i}`}>{a.message}</li>
          ))}
        </ul>
      ) : null}

      {qc && qc.overdueCount > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-900 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-200">
          <span>
            {t('supervision.qcAlert', {
              count: qc.items.filter((i) => i.overdue).reduce((sum, i) => sum + i.qty, 0),
              hours: qc.thresholdHours,
              age: fmtAge((qc.items.find((i) => i.overdue)?.ageHours ?? 0) * 3_600_000),
            })}
          </span>
          <Link
            to="/app/products/inventory?vue=qc"
            className="font-medium underline underline-offset-2 hover:no-underline"
          >
            {t('supervision.qcView')}
          </Link>
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-white/10">
        <table className="w-full text-left text-[13px]">
          <thead className="sticky top-0 border-b border-neutral-200 bg-[#fafafa] text-[11px] font-medium uppercase tracking-wide text-neutral-500 dark:border-white/[0.08] dark:bg-white/[0.03]">
            <tr>
              <th className="px-3 py-2">Agent</th>
              <th className="px-3 py-2">Statut</th>
              <th className="px-3 py-2">Commande</th>
              <th className="px-3 py-2 text-end">Traitées</th>
              <th className="px-3 py-2 text-end">Confirmées</th>
              <th className="px-3 py-2 text-end">Taux</th>
              <th className="px-3 py-2 text-end">Handle</th>
              <th className="px-3 py-2 text-end">/h</th>
              <th className="px-3 py-2 text-end">Temps jour</th>
              <th className="px-3 py-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {board.agents.length === 0 ? (
              <tr>
                <td colSpan={10} className={cn('px-3 py-8 text-center text-[13px]', dt.secondary)}>
                  Aucun agent pour l’instant
                </td>
              </tr>
            ) : (
              board.agents.map((a) => (
                <tr key={a.userId} className="border-t border-neutral-100 dark:border-white/[0.06]">
                  <td className="px-3 py-2 font-medium">{a.name}</td>
                  <td className="px-3 py-2">
                    <span
                      className={cn(
                        'rounded-md px-1.5 py-0.5 text-[11px] font-medium',
                        a.status === 'ONLINE' && 'bg-emerald-100 text-emerald-800',
                        a.status === 'PAUSE' && 'bg-amber-100 text-amber-900',
                        a.status === 'OFFLINE' && 'bg-neutral-100 text-neutral-600',
                      )}
                    >
                      {statusLabel(a.status)}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    {a.currentOrder ? (
                      <span className="tabular-nums">
                        {formatOrderRef(a.currentOrder.externalNumber, a.currentOrder.id)} ·{' '}
                        {fmtMs(a.currentOrder.sinceMs)}
                      </span>
                    ) : (
                      <span className={dt.tertiary}>—</span>
                    )}
                  </td>
                  <td className={cn('px-3 py-2 text-end tabular-nums', dt.nums)}>{a.processedToday}</td>
                  <td className={cn('px-3 py-2 text-end tabular-nums', dt.nums)}>{a.confirmedToday}</td>
                  <td className={cn('px-3 py-2 text-end tabular-nums', dt.nums)}>
                    {a.confirmationRate != null ? `${a.confirmationRate}%` : '—'}
                  </td>
                  <td className={cn('px-3 py-2 text-end tabular-nums', dt.nums)}>
                    {fmtMs(a.avgHandleTimeMs)}
                  </td>
                  <td className={cn('px-3 py-2 text-end tabular-nums', dt.nums)}>{a.callsPerHour}</td>
                  <td
                    className={cn('px-3 py-2 text-end text-[11px] tabular-nums', dt.nums, dt.secondary)}
                  >
                    <span title="En ligne / Pause / Hors ligne">
                      {fmtMs((a as { onlineMsToday?: number }).onlineMsToday)} /{' '}
                      {fmtMs(a.pauseMsToday)} /{' '}
                      {fmtMs((a as { offlineMsToday?: number }).offlineMsToday)}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {a.currentOrder ? (
                        <button
                          type="button"
                          className={btnSecondary}
                          disabled={busy}
                          onClick={() => {
                            if (!token || !a.currentOrder) return
                            setBusy(true)
                            void supervisorReleaseLock(token, a.currentOrder.id)
                              .then(() => reload())
                              .finally(() => setBusy(false))
                          }}
                        >
                          Libérer
                        </button>
                      ) : null}
                      {a.status === 'ONLINE' ? (
                        <button
                          type="button"
                          className={btnSecondary}
                          disabled={busy}
                          onClick={() => {
                            if (!token) return
                            setBusy(true)
                            void supervisorForcePresence(token, a.userId, 'PAUSE', 'other')
                              .then(() => reload())
                              .finally(() => setBusy(false))
                          }}
                        >
                          Pause
                        </button>
                      ) : null}
                      {a.status !== 'OFFLINE' ? (
                        <button
                          type="button"
                          className={btnSecondary}
                          disabled={busy}
                          onClick={() => {
                            if (!token) return
                            setBusy(true)
                            void supervisorForcePresence(token, a.userId, 'OFFLINE')
                              .then(() => reload())
                              .finally(() => setBusy(false))
                          }}
                        >
                          Offline
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <p className={cn('text-[11px]', dt.tertiary)}>
        MAJ {new Date(board.at).toLocaleTimeString(currentAppDateLocale())} · {q.onlineAgents} en ligne
      </p>
    </section>
  )
}
