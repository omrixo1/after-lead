import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Loader2, XCircle } from 'lucide-react'
import { useMemo, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ApiError } from '@/lib/api'
import { academyCard, academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { formatSalaryTnd, hrTaskEventLabel } from '@/lib/hr-earnings-display'
import { getHrTeamPerformance, getHrUserPerformance, markHrEarningsPaid } from '@/lib/hr-portal-api'
import { cn } from '@/lib/utils'

function monthIsoRange(): { from: string; to: string } {
  const now = new Date()
  const from = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0)
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999)
  return { from: from.toISOString(), to: to.toISOString() }
}

function currentMonthYyyyMm(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function formatWhen(iso: string) {
  try {
    return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso))
  } catch {
    return iso
  }
}

function timelineIcon(eventType: string, status: string) {
  if (status === 'VOID') return <XCircle className="size-4 text-muted-foreground" aria-hidden />
  if (eventType === 'ORDER_CANCELLED') return <XCircle className="size-4 text-amber-600" aria-hidden />
  return <CheckCircle2 className="size-4 text-emerald-600" aria-hidden />
}

type Props = {
  /** Tenant ERP (obligatoire pour les super-admins sans `tenantId` dans le JWT). */
  tenantId?: string
}

export function HrPerformancePanel({ tenantId }: Props) {
  const { token } = useAuth()
  const qc = useQueryClient()
  const period = useMemo(() => monthIsoRange(), [])
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null)
  const [markErr, setMarkErr] = useState<string | null>(null)

  const teamQ = useQuery({
    queryKey: ['hr', 'team-performance', tenantId ?? '', period.from, period.to],
    queryFn: () =>
      getHrTeamPerformance(token!, { tenantId, from: period.from, to: period.to }),
    enabled: Boolean(token && tenantId),
  })

  const userQ = useQuery({
    queryKey: ['hr', 'user-performance', tenantId ?? '', selectedUserId, period.from, period.to],
    queryFn: () =>
      getHrUserPerformance(token!, selectedUserId!, { tenantId, from: period.from, to: period.to }),
    enabled: Boolean(token && tenantId && selectedUserId),
  })

  const markPaid = useMutation({
    mutationFn: (userIds: string[]) =>
      markHrEarningsPaid(token!, { userIds, month: currentMonthYyyyMm() }, { tenantId }),
    onSuccess: async () => {
      setMarkErr(null)
      await qc.invalidateQueries({ queryKey: ['hr', 'team-performance'] })
      await qc.invalidateQueries({ queryKey: ['hr', 'user-performance'] })
    },
    onError: (e) =>
      setMarkErr(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Action impossible.'),
  })

  const members = teamQ.data?.members ?? []
  const err = teamQ.error
    ? teamQ.error instanceof ApiError
      ? teamQ.error.message
      : 'Chargement impossible.'
    : null

  const allIds = members.map((m) => m.userId)

  if (!tenantId) {
    return (
      <article className={cn(academyCard, 'p-6')}>
        <p className="text-sm text-muted-foreground">
          Sélectionnez une organisation ERP (menu ci-dessus) pour charger la performance équipe. Les super-administrateurs
          sans société rattachée au compte doivent choisir un tenant.
        </p>
      </article>
    )
  }

  return (
    <div className="space-y-6">
      {markErr ? (
        <p className="text-sm text-destructive" role="alert">
          {markErr}
        </p>
      ) : null}
      <article className={cn(academyCard)}>
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] px-6 py-5 dark:border-border">
          <div>
            <h2 className="text-base font-semibold text-[#1F2937] dark:text-foreground">Performance équipe — ce mois</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Gains basés sur les règles « paiement à la tâche » et les événements enregistrés.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-lg"
              disabled={teamQ.isPending || markPaid.isPending || allIds.length === 0}
              onClick={() => void markPaid.mutateAsync(allIds)}
            >
              {markPaid.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              Marquer tout payé
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-lg"
              disabled={teamQ.isPending}
              onClick={() => void teamQ.refetch()}
            >
              {teamQ.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              Actualiser
            </Button>
          </div>
        </header>
        <div className="px-6 py-4">
          {err ? (
            <p className="text-sm text-destructive">{err}</p>
          ) : teamQ.isPending ? (
            <p className="text-sm text-muted-foreground">Chargement…</p>
          ) : (
            <div className="overflow-x-auto rounded-lg ring-1 ring-[#E5E7EB]/80 dark:ring-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nom</TableHead>
                    <TableHead>Rôle</TableHead>
                    <TableHead className="text-right">Traité</TableHead>
                    <TableHead className="text-right">Taux</TableHead>
                    <TableHead className="text-right">Gains</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {members.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                        Aucune donnée pour cette période.
                      </TableCell>
                    </TableRow>
                  ) : (
                    members.map((m) => (
                      <TableRow
                        key={m.userId}
                        className={cn(
                          'cursor-pointer',
                          selectedUserId === m.userId ? 'bg-muted/50' : undefined,
                        )}
                        onClick={() => setSelectedUserId(m.userId)}
                      >
                        <TableCell className="font-medium">{m.fullName?.trim() || m.email}</TableCell>
                        <TableCell>{m.roleLabel}</TableCell>
                        <TableCell className="text-right tabular-nums">{m.tasksCount}</TableCell>
                        <TableCell className="text-right tabular-nums">{m.successRatePercent}%</TableCell>
                        <TableCell className="text-right tabular-nums">{formatSalaryTnd(m.earningsTnd)}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-sm">
            <span className="font-medium">Total gains équipe</span>
            <span className="tabular-nums text-base font-semibold">{formatSalaryTnd(teamQ.data?.totalEarningsTnd ?? 0)}</span>
          </div>
        </div>
      </article>

      {selectedUserId ? (
        <article className={cn(academyCard)}>
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] px-6 py-5 dark:border-border">
            <h2 className="text-base font-semibold">Détail employé</h2>
            <Button type="button" variant="ghost" size="sm" onClick={() => setSelectedUserId(null)}>
              Fermer
            </Button>
          </header>
          <div className="space-y-4 px-6 py-5">
            {userQ.isPending ? (
              <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden />
            ) : userQ.error ? (
              <p className="text-sm text-destructive">
                {userQ.error instanceof ApiError ? userQ.error.message : 'Chargement impossible.'}
              </p>
            ) : userQ.data ? (
              <>
                <div className="grid gap-2 sm:grid-cols-2">
                  {userQ.data.byEvent.map((row) => (
                    <div key={row.eventType} className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-sm">
                      <div className="font-medium">{hrTaskEventLabel(row.eventType)}</div>
                      <div className="text-xs text-muted-foreground">
                        {row.count} × → {formatSalaryTnd(row.totalTnd)}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-sm font-medium">En attente de paiement : </span>
                    <span className="tabular-nums font-semibold">{formatSalaryTnd(userQ.data.pendingTnd)}</span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className={cn(academyPrimarySolidButtonClass)}
                    disabled={markPaid.isPending}
                    onClick={() => void markPaid.mutateAsync([selectedUserId])}
                  >
                    Marquer payé
                  </Button>
                </div>
                <div>
                  <h3 className="text-sm font-semibold">Timeline</h3>
                  <ul className="mt-2 max-h-72 space-y-2 overflow-y-auto text-sm">
                    {userQ.data.timeline.map((t) => (
                      <li key={t.id} className="flex items-start gap-2 rounded-md border border-border/60 px-2 py-1.5">
                        <span className="mt-0.5 shrink-0">{timelineIcon(t.eventType, t.status)}</span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0">
                            <span className="text-xs text-muted-foreground">{formatWhen(t.earnedAt)}</span>
                            <span className="font-mono text-xs">{t.orderLabel}</span>
                          </div>
                          <div className="text-xs">
                            {hrTaskEventLabel(t.eventType)} — {formatSalaryTnd(t.amountTnd)}{' '}
                            <span className="text-muted-foreground">({t.status})</span>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            ) : null}
          </div>
        </article>
      ) : null}
    </div>
  )
}
