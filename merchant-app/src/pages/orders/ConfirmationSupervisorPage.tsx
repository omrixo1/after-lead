import { useEffect, useMemo, useState } from 'react'
import { formatMoney } from '@afterlead/shared'
import { TrendingDown, TrendingUp } from 'lucide-react'
import { KpiBoardSkeleton } from '@/components/skeletons/page-skeletons'
import { Link, Navigate } from 'react-router-dom'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { useDateRangeUrl } from '@/components/charts'
import { dt, dtFont } from '@/components/data-table'
import { AgentTierBadge } from '@/components/shared/AgentTierBadge'
import { AppDateRangePicker } from '@/components/ui/app-date-range-picker'
import {
  fetchSupervisorBoard,
  supervisorForcePresence,
  supervisorReleaseLock,
  type SupervisorBoard,
} from '@/lib/confirmation-api'

type UpsellLeaderRow = Awaited<ReturnType<typeof fetchUpsellLeaderboard>>[number]
type SupervisorAgentRow = SupervisorBoard['agents'][number]
import { formatOrderRef } from '@/lib/format-order-ref'
import { apiMessageText } from '@/lib/api-text'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { fetchQcItems, type QcItemsResponse } from '@/lib/inventory-api'
import { fetchUpsellLeaderboard } from '@/lib/upsell-points-api'
import { cn } from '@/lib/utils'
import { PriorityCriteriaDialog } from '@/pages/orders/confirmation-priority-criteria'
import { formatAppTime } from '@/lib/date-format'
import { IndexTable as DataTable, type DataTableColumn } from '@afterlead/ui'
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
  const { t, locale } = useI18n()
  const [board, setBoard] = useState<SupervisorBoard | null>(null)
  const [qc, setQc] = useState<QcItemsResponse | null>(null)
  const [leaderboard, setLeaderboard] = useState<
    Awaited<ReturnType<typeof fetchUpsellLeaderboard>>
  >([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [orderDialogOpen, setOrderDialogOpen] = useState(false)
  const canSupervise = canManageApps(user)
  const [range, setRange] = useDateRangeUrl('today')

  async function reload() {
    if (!token) return
    const b = await fetchSupervisorBoard(token, { from: range.from, to: range.to })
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
  }, [token, canSupervise, range.from, range.to])

  const leaderboardColumns = useMemo((): Array<DataTableColumn<UpsellLeaderRow>> => {
    return [
      {
        id: 'rank',
        header: '#',
        align: 'end',
        cell: (row) => row.rank,
      },
      { id: 'agent', header: t('supervision.col.agent'), primary: true, cell: (row) => row.name },
      {
        id: 'points',
        header: t('supervision.col.points'),
        align: 'end',
        cell: (row) => Math.round(row.points),
      },
      {
        id: 'addedValue',
        header: t('supervision.col.addedValue'),
        align: 'end',
        cell: (row) => formatMoney(row.addedValueTnd),
      },
      {
        id: 'offerAccept',
        header: t('supervision.col.offerAccept'),
        align: 'end',
        cell: (row) => (row.offerAcceptRate != null ? `${row.offerAcceptRate}%` : '—'),
      },
      {
        id: 'upsellReturn',
        header: t('supervision.col.upsellReturn'),
        align: 'end',
        cell: (row) => (row.upsoldReturnRate != null ? `${row.upsoldReturnRate}%` : '—'),
      },
    ]
  }, [t])

  const agentColumns = useMemo((): Array<DataTableColumn<SupervisorAgentRow>> => {
    return [
      {
        id: 'agent',
        header: t('supervision.col.agent'),
        cell: (a) => (
          <span className="flex items-center gap-2 font-medium">
            <Avatar
              name={a.name}
              size="sm"
              presence={a.status === 'ONLINE' ? 'online' : a.status === 'PAUSE' ? 'pause' : 'offline'}
            />
            {a.name}
          </span>
        ),
      },
      {
        id: 'level',
        header: t('supervision.col.level'),
        secondary: true,
        cell: (a) => (
          <AgentTierBadge
            tier={a.agentTier ?? 'N'}
            score={a.agentScore}
            deliveryRate={a.deliveryRate}
            pinned={a.tierPinned}
          />
        ),
      },
      {
        id: 'status',
        header: t('supervision.col.status'),
        cell: (a) => (
          <StatusBadge tone={a.status === 'ONLINE' ? 'green' : a.status === 'PAUSE' ? 'amber' : 'neutral'}>
            {statusLabel(t, a.status)}
          </StatusBadge>
        ),
      },
      {
        id: 'order',
        header: t('supervision.col.order'),
        secondary: true,
        cell: (a) =>
          a.currentOrder ? (
            <span className="tabular-nums">
              {formatOrderRef(a.currentOrder.externalNumber, a.currentOrder.id)} · {fmtMs(a.currentOrder.sinceMs)}
            </span>
          ) : (
            <span className={dt.tertiary}>—</span>
          ),
      },
      {
        id: 'processed',
        header: t('supervision.col.processed'),
        align: 'end',
        cell: (a) => <span className={dt.nums}>{a.processedToday}</span>,
      },
      {
        id: 'confirmed',
        header: t('supervision.col.confirmed'),
        align: 'end',
        cell: (a) => <span className={dt.nums}>{a.confirmedToday}</span>,
      },
      {
        id: 'rate',
        header: t('supervision.col.rate'),
        align: 'end',
        cell: (a) => (a.confirmationRate != null ? `${a.confirmationRate}%` : '—'),
      },
      {
        id: 'delivery',
        header: t('supervision.col.delivery'),
        align: 'end',
        cell: (a) => (a.deliveryRate != null ? `${Math.round(a.deliveryRate * 100)}%` : '—'),
      },
      {
        id: 'score',
        header: t('supervision.col.score'),
        align: 'end',
        cell: (a) =>
          a.agentScore != null ? (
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
                <TrendingUp className="size-3.5 text-success-strong" aria-label={t('supervision.trendUp')} />
              ) : a.scoreTrend != null && a.scoreTrend <= -2 ? (
                <TrendingDown className="size-3.5 text-critical-strong" aria-label={t('supervision.trendDown')} />
              ) : null}
            </span>
          ) : (
            '—'
          ),
      },
      {
        id: 'handle',
        header: t('supervision.col.handle'),
        align: 'end',
        secondary: true,
        cell: (a) => fmtMs(a.avgHandleTimeMs),
      },
      {
        id: 'perHour',
        header: t('supervision.col.perHour'),
        align: 'end',
        secondary: true,
        cell: (a) => a.callsPerHour,
      },
      {
        id: 'timeToday',
        header: t('supervision.col.timeToday'),
        align: 'end',
        secondary: true,
        cell: (a) => (
          <span className={cn('text-body-xs', dt.secondary)} title={t('supervision.timeSplit')}>
            {fmtMs((a as { onlineMsToday?: number }).onlineMsToday)} / {fmtMs(a.pauseMsToday)} /{' '}
            {fmtMs((a as { offlineMsToday?: number }).offlineMsToday)}
          </span>
        ),
      },
      {
        id: 'actions',
        header: t('supervision.col.actions'),
        cell: (a) => (
          <div className="flex flex-wrap gap-1" onClick={(e) => e.stopPropagation()}>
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
        ),
      },
    ]
  }, [busy, reload, t, token])

  if (!canSupervise) {
    return <Navigate to="/app/orders/confirmation" replace />
  }

  if (error) {
    return <p className="p-4 text-body-md text-destructive">{error}</p>
  }
  if (!board) {
    return (
      <div className="p-4">
        <div className="mb-3 flex justify-end">
          <div className="h-[34px] w-36 rounded-[9px] border border-input" />
        </div>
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
    <section className="flex min-h-0 flex-col gap-3 overflow-auto bg-surface-1 p-4" style={dtFont}>
      <PageHeader
        title={t('supervision.title')}
        className="mb-0"
        actions={
          <div className="flex items-center gap-2">
            <AppDateRangePicker value={range} onChange={setRange} align="end" />
            <Button variant="secondary" onClick={() => setOrderDialogOpen(true)}>
              {t('supervision.callOrder')}
            </Button>
          </div>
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
        <ul className="space-y-1 rounded-xl border-0 bg-warning-soft px-3 py-2 text-body-sm text-warning-strong">
          {board.alerts.map((a, i) => (
            <li key={`${a.type}-${i}`}>{apiMessageText(a, locale, t) || a.message}</li>
          ))}
        </ul>
      ) : null}

      {qc && qc.overdueCount > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border-0 bg-critical-soft px-3 py-2 text-body-sm text-critical-strong">
          <span>
            {t('supervision.qcAlert', {
              count: qc.items.filter((i) => i.overdue).reduce((sum, i) => sum + i.qty, 0),
              hours: qc.thresholdHours,
              age: fmtAge(t, (qc.items.find((i) => i.overdue)?.ageHours ?? 0) * 3_600_000),
            })}
          </span>
          <Link
            to="/app/products/inventory?tab=endommage"
            className="font-medium underline underline-offset-2 hover:no-underline"
          >
            {t('supervision.qcView')}
          </Link>
        </div>
      ) : null}

      {leaderboard.length > 0 ? (
        <DataTable
          title={t('supervision.leaderboard.title')}
          rows={leaderboard}
          columns={leaderboardColumns}
          rowKey={(row) => row.agentUserId}
          rankOf={(row) => row.rank}
          pageSize={Math.max(leaderboard.length, 1)}
          aria-label={t('supervision.leaderboard.title')}
        />
      ) : null}

      <DataTable
        rows={board.agents}
        columns={agentColumns}
        rowKey={(a) => a.userId}
        pageSize={Math.max(board.agents.length, 1)}
        emptyTitle={t('supervision.noAgents')}
        aria-label={t('supervision.title')}
      />
      <p className={cn('text-body-xs', dt.tertiary)}>
        {t('supervision.footer', {
          time: formatAppTime(board.at),
          n: q.onlineAgents,
        })}
      </p>
    </section>
  )
}
