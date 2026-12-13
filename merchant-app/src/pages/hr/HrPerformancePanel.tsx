import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, ChevronLeft, XCircle } from 'lucide-react'
import { IndexTable as DataTable, toast, type DataTableColumn } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { getHrAdapter } from '@/lib/hr-adapter'
import { formatHrMoney, hrEventKey } from '@/lib/hr-format'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import type { TeamPerformanceMember } from '@/lib/hr-types'
import { HrSection } from '@/pages/hr/hr-ui'

function monthIsoRange() {
  const now = new Date()
  const from = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0)
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999)
  return { from: from.toISOString(), to: to.toISOString() }
}

function currentMonthYyyyMm() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function formatWhen(iso: string) {
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso))
  } catch {
    return iso
  }
}

export function HrPerformancePanel() {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const adapter = useMemo(() => getHrAdapter(token), [token])
  const period = useMemo(() => monthIsoRange(), [])
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null)

  const teamQ = useQuery({
    queryKey: scope ? queryKeys.hr.teamPerformance(scope, period) : ['hr', 'team', 'off'],
    queryFn: () => adapter.getTeamPerformance(period),
    enabled: Boolean(token && scope),
  })

  const userQ = useQuery({
    queryKey:
      scope && selectedUserId
        ? queryKeys.hr.userPerformance(scope, selectedUserId, period)
        : ['hr', 'user', 'off'],
    queryFn: () => adapter.getUserPerformance(selectedUserId!, period),
    enabled: Boolean(token && scope && selectedUserId),
  })

  const markM = useMutation({
    mutationFn: (userIds: string[]) => adapter.markEarningsPaid(userIds, currentMonthYyyyMm()),
    onSuccess: async (res) => {
      toast.success(t('hr.perf.marked', { count: res.updated }))
      if (!scope) return
      await qc.invalidateQueries({ queryKey: queryKeys.hr.all(scope) })
    },
    onError: () => toast.error(t('hr.tasks.error')),
  })

  const members = teamQ.data?.members ?? []
  const columns: DataTableColumn<TeamPerformanceMember>[] = [
    {
      id: 'member',
      header: t('hr.perf.member'),
      cell: (row) => (
        <button
          type="button"
          className="min-w-0 text-start"
          onClick={() => setSelectedUserId(row.userId)}
        >
          <p className="truncate font-medium text-content underline-offset-2 hover:underline">{row.fullName}</p>
          <p className="truncate text-body-xs text-content-secondary">{row.roleLabel}</p>
        </button>
      ),
    },
    {
      id: 'tasks',
      header: t('hr.perf.tasks'),
      cell: (row) => <span className="tabular-nums">{row.tasksCount}</span>,
    },
    {
      id: 'success',
      header: t('hr.perf.success'),
      cell: (row) => <span className="tabular-nums">{row.successRatePercent} %</span>,
    },
    {
      id: 'earnings',
      header: t('hr.perf.earnings'),
      cell: (row) => (
        <div className="text-end">
          <p className="tabular-nums font-medium">{formatHrMoney(row.earningsTnd)}</p>
          {row.pendingTnd > 0 ? (
            <p className="text-body-xs text-caution-strong tabular-nums">
              {t('hr.perf.pending')}: {formatHrMoney(row.pendingTnd)}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      id: 'actions',
      header: '',
      cell: (row) => (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={row.pendingTnd <= 0 || markM.isPending}
          onClick={() => markM.mutate([row.userId])}
        >
          {t('hr.perf.markPaid')}
        </Button>
      ),
    },
  ]

  if (selectedUserId) {
    const member = members.find((m) => m.userId === selectedUserId)
    const detail = userQ.data
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => setSelectedUserId(null)}>
            <ChevronLeft className="size-4" aria-hidden />
            {t('hr.perf.back')}
          </Button>
          <h2 className="text-heading-md text-content">{member?.fullName ?? '—'}</h2>
          {member && member.pendingTnd > 0 ? (
            <Button
              type="button"
              size="sm"
              className="ms-auto"
              disabled={markM.isPending}
              onClick={() => markM.mutate([selectedUserId])}
            >
              {t('hr.perf.markPaid')}
            </Button>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <HrSection title={t('hr.perf.pending')}>
            <p className="text-heading-lg tabular-nums text-content">
              {t('hr.money', { amount: formatHrMoney(detail?.pendingTnd ?? 0) })}
            </p>
          </HrSection>
          <HrSection title={t('hr.perf.paid')}>
            <p className="text-heading-lg tabular-nums text-content">
              {t('hr.money', { amount: formatHrMoney(detail?.paidTnd ?? 0) })}
            </p>
          </HrSection>
        </div>

        <HrSection title={t('hr.perf.byEvent')}>
          {userQ.isPending && !detail ? (
            <p className="text-body-sm text-content-secondary">…</p>
          ) : (detail?.byEvent.length ?? 0) === 0 ? (
            <p className="text-body-sm text-content-secondary">{t('hr.perf.empty')}</p>
          ) : (
            <ul className="divide-y divide-surface-border-subtle">
              {detail!.byEvent.map((row) => (
                <li key={row.eventType} className="flex items-center justify-between gap-3 py-2">
                  <span className="text-body-sm text-content">{t(hrEventKey(row.eventType))}</span>
                  <span className="tabular-nums text-body-sm text-content-secondary">
                    {row.count} · {formatHrMoney(row.totalTnd)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </HrSection>

        <HrSection title={t('hr.perf.timeline')}>
          {userQ.isPending && !detail ? (
            <p className="text-body-sm text-content-secondary">…</p>
          ) : (
            <ul className="space-y-2">
              {(detail?.timeline ?? []).map((ev) => (
                <li key={ev.id} className="flex items-start gap-2 text-body-sm">
                  {ev.status === 'VOID' || ev.eventType === 'ORDER_CANCELLED' ? (
                    <XCircle className="mt-0.5 size-4 shrink-0 text-content-secondary" aria-hidden />
                  ) : (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success-strong" aria-hidden />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-content">
                      {t(hrEventKey(ev.eventType))} · {ev.orderLabel}
                    </p>
                    <p className="text-body-xs text-content-secondary">{formatWhen(ev.earnedAt)}</p>
                  </div>
                  <span className="shrink-0 tabular-nums font-medium">{formatHrMoney(ev.amountTnd)}</span>
                </li>
              ))}
            </ul>
          )}
        </HrSection>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <HrSection title={t('hr.perf.period')}>
          <p className="text-body-sm text-content-secondary">
            {new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(new Date())}
          </p>
        </HrSection>
        <HrSection title={t('hr.perf.total')}>
          <p className="text-heading-lg tabular-nums">
            {t('hr.money', { amount: formatHrMoney(teamQ.data?.totalEarningsTnd ?? 0) })}
          </p>
        </HrSection>
        <HrSection title={t('hr.perf.pending')}>
          <p className="text-heading-lg tabular-nums text-caution-strong">
            {t('hr.money', { amount: formatHrMoney(teamQ.data?.pendingTnd ?? 0) })}
          </p>
        </HrSection>
      </div>

      <HrSection
        title={t('hr.tab.performance')}
        action={
          <Button
            type="button"
            size="sm"
            disabled={members.every((m) => m.pendingTnd <= 0) || markM.isPending}
            onClick={() => markM.mutate(members.filter((m) => m.pendingTnd > 0).map((m) => m.userId))}
          >
            {t('hr.perf.markAllPaid')}
          </Button>
        }
      >
        {teamQ.isPending && !teamQ.data ? (
          <p className="text-body-sm text-content-secondary">…</p>
        ) : members.length === 0 ? (
          <p className="text-body-sm text-content-secondary">{t('hr.perf.empty')}</p>
        ) : (
          <DataTable columns={columns} rows={members} rowKey={(r) => r.userId} />
        )}
      </HrSection>
    </div>
  )
}
