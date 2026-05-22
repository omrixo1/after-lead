import { useQuery } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { HrPerformancePanel } from '@/components/hr/HrPerformancePanel'
import { PayrollLedgerPanel } from '@/components/payroll/payroll-ledger-panel'
import { academyCard } from '@/lib/academy-ui'
import { formatSalaryTnd } from '@/lib/hr-earnings-display'
import { getHrTeamPerformance, listHrTenants } from '@/lib/hr-portal-api'
import { cn } from '@/lib/utils'

type FinancePayrollSectionProps = {
  periodFrom: string
  periodTo: string
}

function PayrollKpiTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-sm dark:border-border dark:bg-card">
      <p className="text-xs font-semibold uppercase tracking-wide text-[#868C98]">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums text-[#121212] dark:text-foreground">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

export function FinancePayrollSection({ periodFrom, periodTo }: FinancePayrollSectionProps) {
  const { user, token } = useAuth()

  const period = useMemo(() => {
    const from = new Date(periodFrom + 'T00:00:00')
    const to = new Date(periodTo + 'T23:59:59.999')
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      const now = new Date()
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0)
      const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999)
      return { from: monthStart.toISOString(), to: monthEnd.toISOString() }
    }
    return { from: from.toISOString(), to: to.toISOString() }
  }, [periodFrom, periodTo])

  const periodLabel = useMemo(() => {
    try {
      const from = new Date(period.from)
      const to = new Date(period.to)
      const sameMonth = from.getMonth() === to.getMonth() && from.getFullYear() === to.getFullYear()
      if (sameMonth) {
        return new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(from)
      }
      return `${new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' }).format(from)} – ${new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' }).format(to)}`
    } catch {
      return 'Période sélectionnée'
    }
  }, [period.from, period.to])

  const tenantsBootstrapQ = useQuery({
    queryKey: ['hr', 'tenants'],
    queryFn: () => listHrTenants(token!),
    enabled: Boolean(token && user?.isSuperAdmin && !user?.tenantId),
  })
  const [tenantOverride, setTenantOverride] = useState<string | undefined>(undefined)

  useEffect(() => {
    if (user?.tenantId) {
      setTenantOverride(undefined)
      return
    }
    const rows = tenantsBootstrapQ.data
    if (rows?.length && !tenantOverride) {
      setTenantOverride(rows[0].id)
    }
  }, [user?.tenantId, tenantsBootstrapQ.data, tenantOverride])

  const tenantId = user?.tenantId ?? tenantOverride

  const teamQ = useQuery({
    queryKey: ['payroll', 'team', tenantId ?? '', period.from, period.to],
    queryFn: () => getHrTeamPerformance(token!, { tenantId, from: period.from, to: period.to }),
    enabled: Boolean(token && tenantId && user?.isSuperAdmin),
  })

  const members = teamQ.data?.members ?? []
  const pendingMembers = members.filter((m) => m.earningsTnd > 0).length

  return (
    <section className="space-y-6">
      <p className="text-sm text-muted-foreground">Rémunérations à la tâche — {periodLabel}</p>

      {!user?.tenantId && user?.isSuperAdmin ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E8EAED] bg-white px-4 py-3 text-sm shadow-sm dark:border-border dark:bg-card">
          <span className="font-medium text-[#121212] dark:text-foreground">Organisation ERP</span>
          {tenantsBootstrapQ.isPending ? (
            <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />
          ) : (
            <select
              className="h-9 max-w-xs rounded-lg border border-input bg-background px-2 text-sm"
              value={tenantOverride ?? ''}
              onChange={(e) => setTenantOverride(e.target.value || undefined)}
            >
              {(tenantsBootstrapQ.data ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
        </div>
      ) : null}

      {tenantId ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <PayrollKpiTile
              label="Gains équipe"
              value={formatSalaryTnd(teamQ.data?.totalEarningsTnd ?? 0)}
              hint="Sur la période"
            />
            <PayrollKpiTile
              label="Collaborateurs"
              value={String(members.length)}
              hint="Avec activité suivie"
            />
            <PayrollKpiTile
              label="Actifs sur la période"
              value={String(pendingMembers)}
              hint="Avec gains"
            />
            <PayrollKpiTile label="Période" value={periodLabel} hint="Alignée sur Finance" />
          </div>

          <HrPerformancePanel tenantId={tenantId} />
          <PayrollLedgerPanel tenantId={tenantId} period={period} />
        </>
      ) : (
        <article className={cn(academyCard, 'p-6')}>
          <p className="text-sm text-muted-foreground">
            Sélectionnez une organisation ERP pour afficher la paie.
          </p>
        </article>
      )}
    </section>
  )
}
