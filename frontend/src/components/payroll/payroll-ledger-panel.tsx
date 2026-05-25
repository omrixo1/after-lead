import { useQuery } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { useMemo, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { AfterLeadLoadingMark } from '@/components/shared/after-lead-loading'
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
import { academyCard } from '@/lib/academy-ui'
import type { HrTaskEarningStatus } from '@/lib/hr-earnings-api'
import { listHrTaskEarnings } from '@/lib/hr-earnings-api'
import { formatSalaryTnd, hrTaskEventLabel } from '@/lib/hr-earnings-display'
import { cn } from '@/lib/utils'

type StatusFilter = 'all' | HrTaskEarningStatus

function formatWhen(iso: string) {
  try {
    return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(
      new Date(iso),
    )
  } catch {
    return iso
  }
}

function statusLabel(status: HrTaskEarningStatus): string {
  if (status === 'PENDING') return 'En attente'
  if (status === 'PAID') return 'Payé'
  return 'Annulé'
}

function statusPillClass(status: HrTaskEarningStatus): string {
  if (status === 'PENDING') {
    return 'bg-amber-50 text-amber-800 ring-amber-200/80 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-800/50'
  }
  if (status === 'PAID') {
    return 'bg-emerald-50 text-emerald-800 ring-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-800/50'
  }
  return 'bg-muted text-muted-foreground ring-border'
}

type PayrollLedgerPanelProps = {
  tenantId?: string
  period: { from: string; to: string }
}

export function PayrollLedgerPanel({ tenantId, period }: PayrollLedgerPanelProps) {
  const { token } = useAuth()
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')

  const ledgerQ = useQuery({
    queryKey: ['payroll', 'ledger', tenantId ?? '', period.from, period.to, statusFilter],
    queryFn: () =>
      listHrTaskEarnings(token!, {
        tenantId,
        from: period.from,
        to: period.to,
        status: statusFilter === 'all' ? undefined : statusFilter,
      }),
    enabled: Boolean(token && tenantId),
  })

  const items = ledgerQ.data?.items ?? []
  const pendingTotal = useMemo(
    () => items.filter((r) => r.status === 'PENDING').reduce((s, r) => s + r.amountTnd, 0),
    [items],
  )

  if (!tenantId) return null

  const err = ledgerQ.error
    ? ledgerQ.error instanceof ApiError
      ? ledgerQ.error.message
      : 'Impossible de charger le journal.'
    : null

  return (
    <article className={cn(academyCard, 'overflow-hidden')}>
      <header className="flex flex-col gap-3 border-b border-[#E5E7EB] px-5 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-border">
        <div>
          <h2 className="text-base font-semibold text-[#1F2937] dark:text-foreground">Journal des gains</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Lignes à la tâche sur la période — max. 500 entrées.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="h-9 rounded-lg border border-input bg-background px-2 text-sm"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            aria-label="Filtrer par statut"
          >
            <option value="all">Tous les statuts</option>
            <option value="PENDING">En attente</option>
            <option value="PAID">Payé</option>
            <option value="VOID">Annulé</option>
          </select>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-lg"
            disabled={ledgerQ.isFetching}
            onClick={() => void ledgerQ.refetch()}
          >
            {ledgerQ.isFetching ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            Actualiser
          </Button>
        </div>
      </header>
      <div className="px-5 py-4">
        {err ? (
          <p className="text-sm text-destructive" role="alert">
            {err}
          </p>
        ) : ledgerQ.isPending ? (
          <div className="flex justify-center py-10">
            <AfterLeadLoadingMark />
          </div>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap gap-3 text-sm">
              <span className="rounded-lg bg-muted/50 px-3 py-1.5 tabular-nums">
                Total affiché : <strong>{formatSalaryTnd(ledgerQ.data?.totalTnd ?? 0)}</strong>
              </span>
              <span className="rounded-lg bg-amber-50 px-3 py-1.5 tabular-nums text-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
                En attente (page) : <strong>{formatSalaryTnd(pendingTotal)}</strong>
              </span>
            </div>
            <div className="overflow-x-auto rounded-lg ring-1 ring-[#E5E7EB]/80 dark:ring-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Employé</TableHead>
                    <TableHead>Événement</TableHead>
                    <TableHead>Commande</TableHead>
                    <TableHead className="text-right">Montant</TableHead>
                    <TableHead>Statut</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                        Aucune ligne pour cette période.
                      </TableCell>
                    </TableRow>
                  ) : (
                    items.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                          {formatWhen(row.earnedAt)}
                        </TableCell>
                        <TableCell className="font-medium">
                          {row.user.fullName?.trim() || row.user.email}
                        </TableCell>
                        <TableCell className="text-sm">{hrTaskEventLabel(row.eventType)}</TableCell>
                        <TableCell className="font-mono text-xs">
                          {row.order.sourceOrderNumber ?? row.order.sourceOrderId}
                        </TableCell>
                        <TableCell className="text-right tabular-nums font-medium">
                          {formatSalaryTnd(row.amountTnd)}
                        </TableCell>
                        <TableCell>
                          <span
                            className={cn(
                              'inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
                              statusPillClass(row.status),
                            )}
                          >
                            {statusLabel(row.status)}
                          </span>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </div>
    </article>
  )
}
