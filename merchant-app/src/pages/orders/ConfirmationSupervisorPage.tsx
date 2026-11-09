import { useEffect, useState } from 'react'
import { TrendingDown, TrendingUp } from 'lucide-react'
import { KpiBoardSkeleton } from '@/components/skeletons/page-skeletons'
import { Link, Navigate } from 'react-router-dom'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { dt, dtFont } from '@/components/data-table'
import { AgentTierBadge } from '@/components/shared/AgentTierBadge'
import {
  fetchSupervisorBoard,
  supervisorForcePresence,
  supervisorReleaseLock,
  type SupervisorBoard,
} from '@/lib/confirmation-api'
import { formatOrderRef } from '@/lib/format-order-ref'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { fetchQcItems, type QcItemsResponse } from '@/lib/inventory-api'
import { fetchUpsellLeaderboard } from '@/lib/upsell-points-api'
import { cn } from '@/lib/utils'
import { PriorityCriteriaDialog } from '@/pages/orders/confirmation-priority-criteria'
import { currentAppDateLocale } from '@/lib/date-format'
import { Avatar, Button, KpiCard, PageHeader, StatusBadge } from '@afterlead/ui'

function fmtMs(ms: number | null | undefined) {
  if (ms == null || !Number.isFinite(ms)) return '—'
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${String(r).padStart(2, '0')}`
}

type T = (key: MessageKey, vars?: Record<string, string | number>) => string

function fmtAge(t: T, ms: number | null | undefined) {
  if (ms == null) return '—'
  const h = Math.floor(ms / 3_600_000)
  const m = Math.floor((ms % 3_600_000) / 60_000)
  if (h > 0) return t('supervision.age.hm', { h, m })
  return t('supervision.age.m', { m })
}

function statusLabel(t: T, s: string) {
  if (s === 'ONLINE') return t('supervision.presence.ONLINE')
  if (s === 'PAUSE') return t('supervision.presence.PAUSE')
  return t('supervision.presence.OFFLINE')
}

export function ConfirmationSupervisorPage() {
  const { token, user } = useAuth()
  const { t } = useI18n()
  const [board, setBoard] = useState<SupervisorBoard | null>(null)
  const [qc, setQc] = useState<QcItemsResponse | null>(null)
  const [leaderboard, setLeaderboard] = useState<
    Awaited<ReturnType<typeof fetchUpsellLeaderboard>>
  >([])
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
    void fetchUpsellLeaderboard(token)
      .then(setLeaderboard)
      .catch(() => setLeaderboard([]))
  }

  useEffect(() => {
    if (!token || !canSupervise) return
    let cancelled = false
    void reload().catch((err: Error) => {
      if (!cancelled) setError(err.message)
    })
    const id = window.setInterval(() => {
      void reload().catch(() => undefined)
    }, 30_000)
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
    return <p className="p-4 text-[13px] text-destructive">{error}</p>
  }
  if (!board) {
    return (
      <div className="p-4">
        <KpiBoardSkeleton
          kpis={8}
          columns={4}
          columnWidths={['1.2fr', '1fr', '100px', '100px']}
          cellKinds={['long', 'medium', 'badge', 'money']}
        />
      </div>
    )
  }

  const q = board.queue

  return (
    <section className="flex min-h-0 flex-col gap-3 overflow-auto bg-neutral-100 p-4 dark:bg-neutral-950" style={dtFont}>
      <PageHeader
        title={t('supervision.title')}
        className="mb-0"
        actions={
          <Button variant="secondary" onClick={() => setOrderDialogOpen(true)}>
            {t('supervision.callOrder')}
          </Button>
        }
      />

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {(
          [
            { label: t('supervision.kpi.pending'), value: q.pending },
            { label: t('supervision.kpi.awaitingStock'), value: q.awaitingStock ?? 0 },
            { label: t('supervision.kpi.callbacksOverdue'), value: q.callbacksDueNow },
            { label: t('supervision.kpi.callbacksNextHour'), value: q.callbacksNextHour },
            { label: t('supervision.kpi.needsReview'), value: q.needsReview ?? 0 },
            { label: t('supervision.kpi.slaBreaches'), value: q.slaBreaches },
            { label: t('supervision.kpi.oldest'), value: fmtAge(t, q.oldestPendingAgeMs) },
            {
              label: t('supervision.kpi.eta'),
              value: q.etaMinutes != null ? t('supervision.minutesApprox', { n: q.etaMinutes }) : '—',
            },
          ] as const
        ).map((k) => (
          <KpiCard key={k.label} label={k.label} value={k.value} />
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
              age: fmtAge(t, (qc.items.find((i) => i.overdue)?.ageHours ?? 0) * 3_600_000),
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

      {leaderboard.length > 0 ? (
        <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:border-white/[0.08] dark:bg-neutral-900 dark:shadow-none">
          <div className="border-b border-neutral-100 px-3 py-2 text-[13px] font-semibold dark:border-white/[0.06]">
            {t('supervision.leaderboard.title')}
          </div>
          <table className="w-full text-start text-[13px]">
            <thead className="border-b border-neutral-200 bg-white/85 text-[11px] font-medium uppercase tracking-[0.04em] text-neutral-500 backdrop-blur-md dark:border-white/[0.08] dark:bg-neutral-900/85">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">{t('supervision.col.agent')}</th>
                <th className="px-3 py-2 text-end">{t('supervision.col.points')}</th>
                <th className="px-3 py-2 text-end">{t('supervision.col.addedValue')}</th>
                <th className="px-3 py-2 text-end">{t('supervision.col.offerAccept')}</th>
                <th className="px-3 py-2 text-end">{t('supervision.col.upsellReturn')}</th>
              </tr>
            </thead>
            <tbody>
              {leaderboard.map((row) => (
                <tr key={row.agentUserId} className="border-t border-neutral-100 dark:border-white/[0.06]">
                  <td className="px-3 py-2 tabular-nums">{row.rank}</td>
                  <td className="px-3 py-2 font-medium">{row.name}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{Math.round(row.points)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">
                    {row.addedValueTnd.toFixed(3)} TND
                  </td>
                  <td className="px-3 py-2 text-end tabular-nums">
                    {row.offerAcceptRate != null ? `${row.offerAcceptRate}%` : '—'}
                  </td>
                  <td className="px-3 py-2 text-end tabular-nums">
                    {row.upsoldReturnRate != null ? `${row.upsoldReturnRate}%` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:border-white/[0.08] dark:bg-neutral-900 dark:shadow-none">
        <table className="w-full text-start text-[13px]">
          <thead className="sticky top-0 border-b border-neutral-200 bg-white/85 text-[11px] font-medium uppercase tracking-[0.04em] text-neutral-500 backdrop-blur-md dark:border-white/[0.08] dark:bg-neutral-900/85">
            <tr>
              <th className="px-3 py-2">{t('supervision.col.agent')}</th>
              <th className="px-3 py-2">{t('supervision.col.level')}</th>
              <th className="px-3 py-2">{t('supervision.col.status')}</th>
              <th className="px-3 py-2">{t('supervision.col.order')}</th>
              <th className="px-3 py-2 text-end">{t('supervision.col.processed')}</th>
              <th className="px-3 py-2 text-end">{t('supervision.col.confirmed')}</th>
              <th className="px-3 py-2 text-end">{t('supervision.col.rate')}</th>
              <th className="px-3 py-2 text-end">{t('supervision.col.delivery')}</th>
              <th className="px-3 py-2 text-end">{t('supervision.col.score')}</th>
              <th className="px-3 py-2 text-end">{t('supervision.col.handle')}</th>
              <th className="px-3 py-2 text-end">{t('supervision.col.perHour')}</th>
              <th className="px-3 py-2 text-end">{t('supervision.col.timeToday')}</th>
              <th className="px-3 py-2">{t('supervision.col.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {board.agents.length === 0 ? (
              <tr>
                <td colSpan={13} className={cn('px-3 py-8 text-center text-[13px]', dt.secondary)}>
                  {t('supervision.noAgents')}
                </td>
              </tr>
            ) : (
              board.agents.map((a) => (
                <tr key={a.userId} className="border-t border-neutral-100 dark:border-white/[0.06]">
                  <td className="px-3 py-2">
                    <span className="flex items-center gap-2 font-medium">
                      <Avatar
                        name={a.name}
                        size="sm"
                        presence={
                          a.status === 'ONLINE'
                            ? 'online'
                            : a.status === 'PAUSE'
                              ? 'pause'
                              : 'offline'
                        }
                      />
                      {a.name}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <AgentTierBadge
                      tier={a.agentTier ?? 'N'}
                      score={a.agentScore}
                      deliveryRate={a.deliveryRate}
                      pinned={a.tierPinned}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <StatusBadge
                      tone={
                        a.status === 'ONLINE'
                          ? 'green'
                          : a.status === 'PAUSE'
                            ? 'amber'
                            : 'neutral'
                      }
                    >
                      {statusLabel(t, a.status)}
                    </StatusBadge>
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
                    {a.deliveryRate != null ? `${Math.round(a.deliveryRate * 100)}%` : '—'}
                  </td>
                  <td className={cn('px-3 py-2 text-end tabular-nums', dt.nums)}>
                    {a.agentScore != null ? (
                      <span
                        className="inline-flex items-center justify-end gap-1"
                        title={
                          a.scoreTrend != null
                            ? t('supervision.scoreTrend', {
                                delta: `${a.scoreTrend >= 0 ? '+' : ''}${Math.round(a.scoreTrend)}`,
                              })
                            : undefined
                        }
                      >
                        {Math.round(a.agentScore)}
                        {a.scoreTrend != null && a.scoreTrend >= 2 ? (
                          <TrendingUp className="size-3.5 text-emerald-500" aria-label={t('supervision.trendUp')} />
                        ) : a.scoreTrend != null && a.scoreTrend <= -2 ? (
                          <TrendingDown className="size-3.5 text-red-500" aria-label={t('supervision.trendDown')} />
                        ) : null}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className={cn('px-3 py-2 text-end tabular-nums', dt.nums)}>
                    {fmtMs(a.avgHandleTimeMs)}
                  </td>
                  <td className={cn('px-3 py-2 text-end tabular-nums', dt.nums)}>{a.callsPerHour}</td>
                  <td
                    className={cn('px-3 py-2 text-end text-[11px] tabular-nums', dt.nums, dt.secondary)}
                  >
                    <span title={t('supervision.timeSplit')}>
                      {fmtMs((a as { onlineMsToday?: number }).onlineMsToday)} /{' '}
                      {fmtMs(a.pauseMsToday)} /{' '}
                      {fmtMs((a as { offlineMsToday?: number }).offlineMsToday)}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {a.currentOrder ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          onClick={() => {
                            if (!token || !a.currentOrder) return
                            setBusy(true)
                            void supervisorReleaseLock(token, a.currentOrder.id)
                              .then(() => reload())
                              .finally(() => setBusy(false))
                          }}
                        >
                          {t('supervision.release')}
                        </Button>
                      ) : null}
                      {a.status === 'ONLINE' ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          onClick={() => {
                            if (!token) return
                            setBusy(true)
                            void supervisorForcePresence(token, a.userId, 'PAUSE', 'other')
                              .then(() => reload())
                              .finally(() => setBusy(false))
                          }}
                        >
                          {t('supervision.forcePause')}
                        </Button>
                      ) : null}
                      {a.status !== 'OFFLINE' ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          onClick={() => {
                            if (!token) return
                            setBusy(true)
                            void supervisorForcePresence(token, a.userId, 'OFFLINE')
                              .then(() => reload())
                              .finally(() => setBusy(false))
                          }}
                        >
                          {t('supervision.forceOffline')}
                        </Button>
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
        {t('supervision.footer', {
          time: new Date(board.at).toLocaleTimeString(currentAppDateLocale()),
          n: q.onlineAgents,
        })}
      </p>
    </section>
  )
}
