import { useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { formatCallDuration, formatMoney } from '@afterlead/shared'
import { MoreHorizontal } from 'lucide-react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'

import { hasUiPermission } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { KpiStrip, useDateRangeUrl } from '@/components/charts'
import { dt, dtFont } from '@/components/data-table'
import { SupervisionPageSkeleton } from '@/components/skeletons/page-skeletons'
import { AppDateRangePicker } from '@/components/ui/app-date-range-picker'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import {
  fetchSupervisorAgent,
  fetchSupervisorBoard,
  openSupervisorStream,
  supervisorForcePresence,
  supervisorReleaseLock,
  type SupervisorAgentRow,
} from '@/lib/confirmation-api'
import { formatOrderRef } from '@/lib/format-order-ref'
import { apiMessageText } from '@/lib/api-text'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { fetchQcItems, type QcItemsResponse } from '@/lib/inventory-api'
import { queryKeys } from '@/lib/query-keys'
import { fetchUpsellLeaderboard } from '@/lib/upsell-points-api'
import { useQueryScope } from '@/lib/use-query-scope'
import { useStoreScope } from '@/lib/use-store-scope'
import { cn } from '@/lib/utils'
import { PriorityCriteriaDialog } from '@/pages/orders/confirmation-priority-criteria'
import { formatAppTime } from '@/lib/date-format'
import {
  Avatar,
  Button,
  Checkbox,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  IndexTable as DataTable,
  PageHeader,
  type DataTableColumn,
} from '@afterlead/ui'

type UpsellLeaderRow = Awaited<ReturnType<typeof fetchUpsellLeaderboard>>[number]
type T = (key: MessageKey, vars?: Record<string, string | number>) => string

const DATE_PRESETS = ['today', 'yesterday', '7d', '30d'] as const

function fmtDur(ms: number | null | undefined, locale: 'fr' | 'en' | 'ar') {
  return formatCallDuration(ms, locale)
}

function lockAgeMs(lockedAt: string, now: number) {
  return Math.max(0, now - new Date(lockedAt).getTime())
}

function outcomeLabel(t: T, outcome: string) {
  const key = `supervision.outcome.${outcome}` as MessageKey
  const label = t(key)
  return label === key ? t('supervision.outcome.other') : label
}

function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])
  return now
}

export function ConfirmationSupervisorPage() {
  const { token } = useAuth()
  const { t, locale } = useI18n()
  const scope = useQueryScope()
  const queryClient = useQueryClient()
  const { boutiques, boutiqueId: storeId } = useStoreScope()
  const [params, setParams] = useSearchParams()
  const [range, setRange] = useDateRangeUrl('today')
  const [orderDialogOpen, setOrderDialogOpen] = useState(false)
  const [agentQuery, setAgentQuery] = useState('')
  const [drawerUserId, setDrawerUserId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const now = useNow()
  const canSupervise = hasUiPermission('confirmation.supervise')

  const agentIds = useMemo(
    () => (params.get('agents') ?? '').split(',').map((id) => id.trim()).filter(Boolean),
    [params],
  )
  const teamId = params.get('team') ?? ''
  const status = params.get('presence') ?? ''
  const boutiqueParam = params.get('boutique') ?? ''
  const boutiqueId = boutiqueParam || storeId || undefined

  const boardParams = useMemo(
    () => ({
      from: range.from,
      to: range.to,
      boutiqueId: boutiqueId ?? '',
      agentIds: agentIds.join(','),
      teamId,
      status,
    }),
    [range.from, range.to, boutiqueId, agentIds, teamId, status],
  )

  const boardQ = useQuery({
    queryKey: scope ? queryKeys.confirmation.supervisorBoard(scope, boardParams) : ['confirmation', 'supervisorBoard'],
    queryFn: () =>
      fetchSupervisorBoard(token!, {
        from: range.from,
        to: range.to,
        boutiqueId,
        agentIds,
        teamId: teamId || undefined,
        status: status || undefined,
      }),
    enabled: Boolean(token && canSupervise && scope),
    placeholderData: keepPreviousData,
  })

  const qcQ = useQuery({
    queryKey: scope ? [...queryKeys.confirmation.all(scope), 'qc'] : ['confirmation', 'qc'],
    queryFn: () => fetchQcItems(token!),
    enabled: Boolean(token && canSupervise),
  })

  const leaderQ = useQuery({
    queryKey: scope ? [...queryKeys.confirmation.all(scope), 'upsellLeader'] : ['confirmation', 'upsellLeader'],
    queryFn: () => fetchUpsellLeaderboard(token!),
    enabled: Boolean(token && canSupervise),
  })

  const drawerQ = useQuery({
    queryKey:
      scope && drawerUserId
        ? queryKeys.confirmation.supervisorAgent(scope, drawerUserId, boardParams)
        : ['confirmation', 'supervisorAgent'],
    queryFn: () =>
      fetchSupervisorAgent(token!, drawerUserId!, {
        from: range.from,
        to: range.to,
        boutiqueId,
      }),
    enabled: Boolean(token && drawerUserId && scope),
  })

  useEffect(() => {
    if (!token || !canSupervise || !scope) return
    const ac = new AbortController()
    let timer: number | null = null
    const bump = () => {
      if (timer != null) return
      timer = window.setTimeout(() => {
        timer = null
        void queryClient.invalidateQueries({ queryKey: queryKeys.confirmation.all(scope) })
      }, 400)
    }
    void openSupervisorStream(token, { onEvent: bump }, ac.signal).catch(() => undefined)
    return () => {
      ac.abort()
      if (timer != null) window.clearTimeout(timer)
    }
  }, [token, canSupervise, scope, queryClient])

  function patchParams(patch: Record<string, string | null>) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        for (const [key, value] of Object.entries(patch)) {
          if (!value) next.delete(key)
          else next.set(key, value)
        }
        return next
      },
      { replace: true },
    )
  }

  async function reload() {
    if (!scope) return
    await queryClient.invalidateQueries({ queryKey: queryKeys.confirmation.all(scope) })
  }

  const board = boardQ.data ?? null
  const qc: QcItemsResponse | null = qcQ.data ?? null
  const leaderboard = leaderQ.data ?? []

  const leaderboardColumns = useMemo((): Array<DataTableColumn<UpsellLeaderRow>> => {
    return [
      { id: 'rank', header: '#', align: 'end', cell: (row) => row.rank, sortValue: (row) => row.rank },
      { id: 'agent', header: t('supervision.col.agent'), primary: true, cell: (row) => row.name, sortValue: (row) => row.name },
      {
        id: 'points',
        header: t('supervision.col.points'),
        align: 'end',
        cell: (row) => Math.round(row.points),
        sortValue: (row) => row.points,
      },
      {
        id: 'addedValue',
        header: t('supervision.col.addedValue'),
        align: 'end',
        cell: (row) => formatMoney(row.addedValueTnd),
        sortValue: (row) => row.addedValueTnd,
      },
    ]
  }, [t])

  const agentColumns = useMemo((): Array<DataTableColumn<SupervisorAgentRow>> => {
    return [
      {
        id: 'agent',
        header: t('supervision.col.agent'),
        sortValue: (a) => a.name,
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
        id: 'order',
        header: t('supervision.col.current'),
        sortValue: (a) => (a.currentOrder ? lockAgeMs(a.currentOrder.lockedAt, now) : -1),
        cell: (a) =>
          a.currentOrder ? (
            <span className="tabular-nums">
              {formatOrderRef(a.currentOrder.externalNumber, a.currentOrder.id)} ·{' '}
              {fmtDur(lockAgeMs(a.currentOrder.lockedAt, now), locale)}
            </span>
          ) : (
            <span className={dt.tertiary}>—</span>
          ),
      },
      {
        id: 'processed',
        header: t('supervision.col.processed'),
        align: 'end',
        sortValue: (a) => a.processedToday,
        cell: (a) => <span className={dt.nums}>{a.processedToday}</span>,
      },
      {
        id: 'confirmed',
        header: t('supervision.col.confirmed'),
        align: 'end',
        sortValue: (a) => a.confirmedToday,
        cell: (a) => <span className={dt.nums}>{a.confirmedToday}</span>,
      },
      {
        id: 'rate',
        header: t('supervision.col.rate'),
        align: 'end',
        sortValue: (a) => a.confirmationRate,
        cell: (a) => (a.confirmationRate != null ? `${a.confirmationRate}%` : '—'),
      },
      {
        id: 'aht',
        header: t('supervision.col.aht'),
        align: 'end',
        sortValue: (a) => a.ahtMs ?? a.avgHandleTimeMs,
        cell: (a) => (
          <span className="tabular-nums" title={t('supervision.kpi.ahtHint')}>
            {fmtDur(a.ahtMs ?? a.avgHandleTimeMs, locale)}
          </span>
        ),
      },
      {
        id: 'perHour',
        header: t('supervision.col.perHour'),
        align: 'end',
        sortValue: (a) => a.ordersPerHour ?? a.callsPerHour,
        cell: (a) => <span className={dt.nums}>{a.ordersPerHour ?? a.callsPerHour}</span>,
      },
      {
        id: 'online',
        header: t('supervision.col.online'),
        align: 'end',
        sortValue: (a) => a.onlineMsToday ?? 0,
        cell: (a) => <span className="tabular-nums">{fmtDur(a.onlineMsToday ?? 0, locale)}</span>,
      },
      {
        id: 'pause',
        header: t('supervision.col.pause'),
        align: 'end',
        sortValue: (a) => a.pauseMsToday,
        cell: (a) => <span className="tabular-nums">{fmtDur(a.pauseMsToday, locale)}</span>,
      },
      {
        id: 'idle',
        header: t('supervision.col.idle'),
        align: 'end',
        secondary: true,
        sortValue: (a) => a.idleMsToday ?? 0,
        cell: (a) => <span className="tabular-nums">{fmtDur(a.idleMsToday ?? 0, locale)}</span>,
      },
      {
        id: 'delivery',
        header: t('supervision.col.delivery'),
        align: 'end',
        sortValue: (a) => a.deliveryRate,
        cell: (a) => (a.deliveryRate != null ? `${a.deliveryRate}%` : '—'),
      },
      {
        id: 'waived',
        header: t('supervision.col.waived'),
        align: 'end',
        sortValue: (a) => a.waivedAmount ?? 0,
        cell: (a) =>
          (a.waivedOrderCount ?? 0) > 0 ? (
            <span className="tabular-nums">
              {t('supervision.waivedStat', {
                count: a.waivedOrderCount ?? 0,
                amount: formatMoney(a.waivedAmount ?? 0),
              })}
            </span>
          ) : (
            <span className={dt.tertiary}>—</span>
          ),
      },
      {
        id: 'actions',
        header: t('supervision.col.actions'),
        cell: (a) => (
          <div onClick={(e) => e.stopPropagation()}>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" aria-label={t('supervision.actions')} disabled={busy}>
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {a.currentOrder ? (
                  <DropdownMenuItem
                    onSelect={() => {
                      if (!token || !a.currentOrder) return
                      setBusy(true)
                      void supervisorReleaseLock(token, a.currentOrder.id)
                        .then(() => reload())
                        .finally(() => setBusy(false))
                    }}
                  >
                    {t('supervision.release')}
                  </DropdownMenuItem>
                ) : null}
                {a.status === 'ONLINE' ? (
                  <DropdownMenuItem
                    onSelect={() => {
                      if (!token) return
                      setBusy(true)
                      void supervisorForcePresence(token, a.userId, 'PAUSE', 'other')
                        .then(() => reload())
                        .finally(() => setBusy(false))
                    }}
                  >
                    {t('supervision.forcePause')}
                  </DropdownMenuItem>
                ) : null}
                {a.status !== 'OFFLINE' ? (
                  <DropdownMenuItem
                    onSelect={() => {
                      if (!token) return
                      setBusy(true)
                      void supervisorForcePresence(token, a.userId, 'OFFLINE')
                        .then(() => reload())
                        .finally(() => setBusy(false))
                    }}
                  >
                    {t('supervision.forceOffline')}
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ),
      },
    ]
  }, [busy, locale, now, t, token])

  if (!canSupervise) {
    return <Navigate to="/app/orders/confirmation" replace />
  }

  if (boardQ.error) {
    return <p className="p-4 text-body-md text-destructive">{(boardQ.error as Error).message}</p>
  }
  if (!board) {
    return <SupervisionPageSkeleton />
  }

  const q = board.queue
  const kpis = board.kpis
  const filterAgents = board.filters?.agents ?? board.agents.map((a) => ({ userId: a.userId, name: a.name }))
  const visibleAgents = filterAgents.filter((a) =>
    a.name.toLowerCase().includes(agentQuery.trim().toLowerCase()),
  )
  const etaMs = q.etaMinutes != null ? q.etaMinutes * 60_000 : null

  return (
    <section className="flex min-h-0 flex-col gap-3 overflow-visible bg-surface-1" style={dtFont}>
      <PageHeader
        title={t('supervision.title')}
        className="mb-0"
        actions={
          <Button variant="secondary" onClick={() => setOrderDialogOpen(true)}>
            {t('supervision.callOrder')}
          </Button>
        }
      />

      <div className="sticky top-12 z-20 -mx-1 flex flex-wrap items-center gap-2 bg-surface-1/95 px-1 py-2">
        <AppDateRangePicker
          value={range}
          onChange={setRange}
          presets={[...DATE_PRESETS, 'custom']}
          align="start"
        />
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="secondary" size="sm">
              {t('supervision.filter.agents')}
              {agentIds.length ? ` · ${agentIds.length}` : ''}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-64 gap-2 p-3">
            <input
              className="h-8 w-full rounded-lg border border-input bg-surface-1 px-2 text-body-sm"
              placeholder={t('supervision.filter.agentsSearch')}
              value={agentQuery}
              onChange={(e) => setAgentQuery(e.target.value)}
            />
            <div className="max-h-56 space-y-1 overflow-auto">
              {visibleAgents.map((agent) => {
                const on = agentIds.includes(agent.userId)
                return (
                  <label key={agent.userId} className="flex items-center gap-2 text-body-sm">
                    <Checkbox
                      checked={on}
                      onCheckedChange={() => {
                        const next = on
                          ? agentIds.filter((id) => id !== agent.userId)
                          : [...agentIds, agent.userId]
                        patchParams({ agents: next.length ? next.join(',') : null })
                      }}
                    />
                    {agent.name}
                  </label>
                )
              })}
            </div>
          </PopoverContent>
        </Popover>
        <Select
          value={teamId || 'all'}
          onValueChange={(value) => patchParams({ team: value === 'all' ? null : value })}
        >
          <SelectTrigger className="h-8 w-40" aria-label={t('supervision.filter.team')}>
            <SelectValue placeholder={t('supervision.filter.teamAll')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('supervision.filter.teamAll')}</SelectItem>
            {(board.filters?.teams ?? []).map((team) => (
              <SelectItem key={team.id} value={team.id}>
                {team.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={boutiqueParam || 'all'}
          onValueChange={(value) => patchParams({ boutique: value === 'all' ? null : value })}
        >
          <SelectTrigger className="h-8 w-44" aria-label={t('supervision.filter.store')}>
            <SelectValue placeholder={t('supervision.filter.storeAll')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('supervision.filter.storeAll')}</SelectItem>
            {boutiques.map((store) => (
              <SelectItem key={store.id} value={store.id}>
                {store.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={status || 'all'}
          onValueChange={(value) => patchParams({ presence: value === 'all' ? null : value })}
        >
          <SelectTrigger className="h-8 w-36" aria-label={t('supervision.filter.status')}>
            <SelectValue placeholder={t('supervision.filter.statusAll')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('supervision.filter.statusAll')}</SelectItem>
            <SelectItem value="ONLINE">{t('supervision.presence.ONLINE')}</SelectItem>
            <SelectItem value="PAUSE">{t('supervision.presence.PAUSE')}</SelectItem>
            <SelectItem value="OFFLINE">{t('supervision.presence.OFFLINE')}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {kpis ? (
        <KpiStrip
          items={[
            {
              key: 'treated',
              label: t('supervision.kpi.treated'),
              value: kpis.treated,
              delta: kpis.deltas.treated,
            },
            {
              key: 'rate',
              label: t('supervision.kpi.confirmRate'),
              value: kpis.confirmationRate != null ? `${kpis.confirmationRate}%` : '—',
              delta: kpis.deltas.confirmationRate,
              deltaUnit: 'pts',
            },
            {
              key: 'aht',
              label: t('supervision.kpi.aht'),
              value: fmtDur(kpis.ahtMs, locale),
              definition: t('supervision.kpi.ahtHint'),
              delta: kpis.deltas.ahtMs,
              deltaInvert: true,
            },
            {
              key: 'perHour',
              label: t('supervision.kpi.perHour'),
              value: kpis.ordersPerHour,
              delta: kpis.deltas.ordersPerHour,
            },
            {
              key: 'pending',
              label: t('supervision.kpi.pending'),
              value: kpis.pending,
            },
            {
              key: 'sla',
              label: t('supervision.kpi.slaBreaches'),
              value: kpis.slaBreaches,
            },
          ]}
          loading={boardQ.isFetching && !boardQ.data}
          aria-label={t('supervision.title')}
        />
      ) : null}

      <p className={cn('text-body-sm', dt.secondary)}>
        {q.oldestPendingAgeMs != null
          ? t('supervision.queueLine', {
              pending: q.pending,
              overdue: q.callbacksDueNow,
              oldest: fmtDur(q.oldestPendingAgeMs, locale),
              eta: etaMs != null ? fmtDur(etaMs, locale) : '—',
            })
          : t('supervision.queueLineNoOldest', {
              pending: q.pending,
              overdue: q.callbacksDueNow,
              eta: etaMs != null ? fmtDur(etaMs, locale) : '—',
            })}
      </p>

      {board.alerts.length ? (
        <ul className="space-y-1">
          {board.alerts.map((alert, i) => {
            const age =
              alert.lockedAt != null ? fmtDur(lockAgeMs(alert.lockedAt, now), locale) : null
            const text =
              alert.type === 'lock_stale' && alert.lockedAt
                ? t('supervision.lockAlert', {
                    name: String(alert.messageParams?.name ?? ''),
                    orderRef: String(alert.messageParams?.orderRef ?? ''),
                    age: age ?? '—',
                  })
                : apiMessageText(alert, locale, t) || alert.message
            return (
              <li
                key={`${alert.type}-${i}`}
                className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-2 px-3 py-1.5 text-body-sm"
              >
                <span>{text}</span>
                {alert.type === 'lock_stale' && alert.orderId ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      if (!token || !alert.orderId) return
                      setBusy(true)
                      void supervisorReleaseLock(token, alert.orderId)
                        .then(() => reload())
                        .finally(() => setBusy(false))
                    }}
                  >
                    {t('supervision.release')}
                  </Button>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}

      {qc && qc.overdueCount > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-2 px-3 py-1.5 text-body-sm">
          <span>
            {t('supervision.qcAlert', {
              count: qc.items.filter((i) => i.overdue).reduce((sum, i) => sum + i.qty, 0),
              hours: qc.thresholdHours,
              age: fmtDur((qc.items.find((i) => i.overdue)?.ageHours ?? 0) * 3_600_000, locale),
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

      <DataTable
        rows={board.agents}
        columns={agentColumns}
        rowKey={(a) => a.userId}
        pageSize={Math.max(board.agents.length, 1)}
        emptyTitle={t('supervision.noAgents')}
        aria-label={t('supervision.title')}
        onRowClick={(a) => setDrawerUserId(a.userId)}
        collapseBelow={1440}
      />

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

      <p className={cn('text-body-xs', dt.tertiary)}>
        {t('supervision.footer', {
          time: formatAppTime(board.at),
          n: q.onlineAgents,
        })}
      </p>

      {token ? (
        <PriorityCriteriaDialog
          open={orderDialogOpen}
          onOpenChange={setOrderDialogOpen}
          token={token}
          readOnly={false}
          onSaved={() => void reload()}
        />
      ) : null}

      <Sheet open={Boolean(drawerUserId)} onOpenChange={(open) => !open && setDrawerUserId(null)}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
          <AgentDrawerBody
            t={t}
            locale={locale}
            loading={drawerQ.isPending && !drawerQ.data}
            detail={drawerQ.data ?? null}
            fallback={board.agents.find((a) => a.userId === drawerUserId) ?? null}
          />
        </SheetContent>
      </Sheet>
    </section>
  )
}

function AgentDrawerBody({
  t,
  locale,
  loading,
  detail,
  fallback,
}: {
  t: T
  locale: 'fr' | 'en' | 'ar'
  loading: boolean
  detail: Awaited<ReturnType<typeof fetchSupervisorAgent>> | null
  fallback: SupervisorAgentRow | null
}) {
  const agent = detail?.agent ?? fallback
  if (!agent) {
    return <div className="p-4 text-body-sm text-content-secondary">{t('supervision.drawer.empty')}</div>
  }
  const outcomes = detail?.outcomes ?? {}
  const outcomeTotal = Object.values(outcomes).reduce((s, n) => s + n, 0)
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto p-4">
      <div className="mb-3 flex items-center gap-2">
        <Avatar
          name={agent.name}
          size="sm"
          presence={agent.status === 'ONLINE' ? 'online' : agent.status === 'PAUSE' ? 'pause' : 'offline'}
        />
        <div>
          <p className="font-medium">{agent.name}</p>
          <p className={cn('text-body-xs', dt.secondary)}>
            {agent.status === 'ONLINE'
              ? t('supervision.presence.ONLINE')
              : agent.status === 'PAUSE'
                ? t('supervision.presence.PAUSE')
                : t('supervision.presence.OFFLINE')}
          </p>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-body-sm">
        <KpiMini label={t('supervision.kpi.treated')} value={String(agent.processedToday)} />
        <KpiMini label={t('supervision.kpi.confirmed')} value={String(agent.confirmedToday)} />
        <KpiMini
          label={t('supervision.kpi.confirmRate')}
          value={agent.confirmationRate != null ? `${agent.confirmationRate}%` : '—'}
        />
        <KpiMini label={t('supervision.kpi.aht')} value={fmtDur(agent.ahtMs ?? agent.avgHandleTimeMs, locale)} />
        <KpiMini label={t('supervision.kpi.perHour')} value={String(agent.ordersPerHour ?? agent.callsPerHour)} />
        <KpiMini label={t('supervision.kpi.online')} value={fmtDur(agent.onlineMsToday ?? 0, locale)} />
        <KpiMini label={t('supervision.kpi.pause')} value={fmtDur(agent.pauseMsToday, locale)} />
        <KpiMini label={t('supervision.kpi.idle')} value={fmtDur(agent.idleMsToday ?? 0, locale)} />
        <KpiMini
          label={t('supervision.col.delivery')}
          value={agent.deliveryRate != null ? `${agent.deliveryRate}%` : '—'}
        />
        <KpiMini label={t('supervision.kpi.upsell')} value={`${Math.round(agent.upsellPoints ?? 0)}`} />
        <KpiMini
          label={t('supervision.col.waived')}
          value={t('supervision.waivedStat', {
            count: agent.waivedOrderCount ?? 0,
            amount: formatMoney(agent.waivedAmount ?? 0),
          })}
        />
        {(agent.handled ?? 0) >= 10 && agent.agentScore != null ? (
          <KpiMini label={t('supervision.col.score')} value={String(Math.round(agent.agentScore))} />
        ) : null}
      </dl>

      <h3 className="mt-4 text-body-sm font-medium">{t('supervision.drawer.outcomes')}</h3>
      {outcomeTotal ? (
        <div className="mt-2 space-y-1.5">
          {Object.entries(outcomes).map(([outcome, count]) => (
            <div key={outcome} className="space-y-0.5">
              <div className="flex justify-between text-body-xs">
                <span>{outcomeLabel(t, outcome)}</span>
                <span className="tabular-nums">{count}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                <div
                  className="h-full rounded-full bg-foreground/70"
                  style={{ width: `${Math.round((count / outcomeTotal) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className={cn('mt-1 text-body-xs', dt.tertiary)}>{loading ? '…' : t('supervision.drawer.empty')}</p>
      )}

      <h3 className="mt-4 text-body-sm font-medium">{t('supervision.drawer.timeline')}</h3>
      <ol className="mt-2 space-y-1">
        {(detail?.timeline ?? []).map((row, i) =>
          row.kind === 'event' ? (
            <li key={`e-${i}`} className="text-body-sm">
              <Link to={`/app/orders?order=${row.orderId}`} className="font-medium underline-offset-2 hover:underline">
                {row.orderRef}
              </Link>{' '}
              · {outcomeLabel(t, row.outcome ?? 'other')} · {formatAppTime(row.at)}
            </li>
          ) : (
            <li
              key={`g-${i}`}
              className={cn('text-body-xs', row.idle ? 'text-content-tertiary' : dt.secondary)}
            >
              {row.idle ? t('supervision.drawer.gapIdle') : t('supervision.drawer.gapWork')} ·{' '}
              {fmtDur(row.durationMs ?? 0, locale)}
            </li>
          ),
        )}
      </ol>

      <h3 className="mt-4 text-body-sm font-medium">{t('supervision.drawer.orders')}</h3>
      <ul className="mt-2 space-y-1">
        {(detail?.orders ?? []).map((order) => (
          <li key={`${order.id}-${order.at}`} className="text-body-sm">
            <Link to={`/app/orders?order=${order.id}`} className="font-medium underline-offset-2 hover:underline">
              {formatOrderRef(order.externalNumber, order.id)}
            </Link>{' '}
            · {order.customerName} · {outcomeLabel(t, order.outcome)}
          </li>
        ))}
      </ul>
    </div>
  )
}

function KpiMini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-surface-2 px-2.5 py-2">
      <dt className="text-body-xs text-content-secondary">{label}</dt>
      <dd className="tabular-nums font-medium">{value}</dd>
    </div>
  )
}
