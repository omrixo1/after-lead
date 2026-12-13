import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Banknote,
  Calculator,
  CheckCircle2,
  Lock,
  Wallet,
} from 'lucide-react'
import {
  AnimatedTabs,
  Button,
  EmptyState,
  IndexTable as DataTable,
  SkeletonTable,
  toast,
  type DataTableColumn,
} from '@afterlead/ui'

import { canViewHrPayroll } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { ModalBody, ModalFooter, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { MonthPeriodPicker, formatMonthPeriodLabel } from '@/components/ui/period-picker'
import { getHrAdapter } from '@/lib/hr-adapter'
import { formatHrDate, hrContractKey, millimesToLabel } from '@/lib/hr-format'
import type {
  HrAdvance,
  HrPaymentMode,
  HrPayrollRun,
  HrPayrollRunStatus,
  HrPayslipLine,
} from '@/lib/hr-types'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'

import { HrPayslipDrawer } from '@/pages/hr/HrPayslipDrawer'
import { HrField, HrPageChrome, HrSection, hrInputClass } from '@/pages/hr/hr-ui'

function money(
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
  millimes: number,
) {
  return t('hr.money', { amount: millimesToLabel(millimes) })
}

function runStatusKey(s: HrPayrollRunStatus): MessageKey {
  return `hr.payroll.status.${s}` as MessageKey
}

function runStatusTone(s: HrPayrollRunStatus) {
  switch (s) {
    case 'PAID':
      return 'bg-success-soft text-success-strong'
    case 'VALIDATED':
      return 'bg-primary/10 text-primary'
    case 'VERIFIED':
    case 'CALCULATED':
      return 'bg-caution-soft text-caution-strong'
    default:
      return 'bg-surface-secondary text-content-secondary'
  }
}

function RunStatusBadge({ status }: { status: HrPayrollRunStatus }) {
  const { t } = useI18n()
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center rounded-full px-2 text-label-sm font-medium',
        runStatusTone(status),
      )}
    >
      {t(runStatusKey(status))}
    </span>
  )
}

function periodLabel(periodMonth: string, locale: string) {
  const [y, m] = periodMonth.split('-').map(Number)
  if (!y || !m) return periodMonth
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en' : 'fr-TN', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(y, m - 1, 1))
}

function currentPeriodMonth() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-surface-border bg-surface-2 p-3 shadow-card">
      <p className="text-body-sm text-content-secondary">{label}</p>
      <p className="mt-1 text-heading-md tabular-nums text-content">{value}</p>
    </div>
  )
}

function Phase2Button({ label }: { label: string }) {
  const { t } = useI18n()
  return (
    <Button
      type="button"
      variant="outline"
      disabled
      title={t('hr.payroll.phase2Tooltip')}
      className="opacity-60"
    >
      {label}
    </Button>
  )
}

function PayrollRunView({ runId }: { runId: string }) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { t, locale } = useI18n()
  const adapter = useMemo(() => getHrAdapter(token), [token])
  const [payslip, setPayslip] = useState<HrPayslipLine | null>(null)
  const [payOpen, setPayOpen] = useState(false)
  const [paidAt, setPaidAt] = useState(() => new Date().toISOString().slice(0, 10))
  const [payMode, setPayMode] = useState<HrPaymentMode>('TRANSFER')

  const runKey = useMemo(
    () => (scope ? queryKeys.hr.payrollRun(scope, runId) : null),
    [scope, runId],
  )
  const runsKey = useMemo(
    () => (scope ? queryKeys.hr.payrollRuns(scope) : null),
    [scope],
  )

  const { data, isPending } = useQuery({
    queryKey: runKey ?? ['hr', 'payrollRun', 'idle'],
    queryFn: () => adapter.getPayrollRun(runId),
    enabled: Boolean(runKey && token),
  })

  function invalidate() {
    if (runKey) void qc.invalidateQueries({ queryKey: runKey })
    if (runsKey) void qc.invalidateQueries({ queryKey: runsKey })
  }

  const calcMutation = useMutation({
    mutationFn: () => adapter.calculatePayrollRun(runId),
    onSuccess: () => {
      invalidate()
      toast.success(t('hr.payroll.calculated'))
    },
    onError: () => toast.error(t('hr.payroll.error')),
  })
  const reviewMutation = useMutation({
    mutationFn: () => adapter.reviewPayrollRun(runId),
    onSuccess: () => {
      invalidate()
      toast.success(t('hr.payroll.reviewed'))
    },
    onError: () => toast.error(t('hr.payroll.error')),
  })
  const validateMutation = useMutation({
    mutationFn: () => adapter.validatePayrollRun(runId),
    onSuccess: () => {
      invalidate()
      toast.success(t('hr.payroll.validated'))
    },
    onError: () => toast.error(t('hr.payroll.error')),
  })
  const payMutation = useMutation({
    mutationFn: () =>
      adapter.markPayrollRunPaid(runId, {
        paidAt: new Date(paidAt).toISOString(),
        paymentMode: payMode,
      }),
    onSuccess: () => {
      setPayOpen(false)
      invalidate()
      toast.success(t('hr.payroll.markedPaid'))
    },
    onError: () => toast.error(t('hr.payroll.error')),
  })

  const locked = data?.status === 'VALIDATED' || data?.status === 'PAID'

  const columns = useMemo<DataTableColumn<HrPayslipLine>[]>(
    () => [
      {
        id: 'employee',
        header: t('hr.payroll.col.employee'),
        cell: (r) => r.employeeName,
      },
      {
        id: 'contract',
        header: t('hr.payroll.col.contract'),
        cell: (r) => t(hrContractKey(r.contractType)),
      },
      {
        id: 'days',
        header: t('hr.payroll.col.daysWorked'),
        align: 'end',
        cell: (r) => <span className="tabular-nums">{r.daysWorked}</span>,
      },
      {
        id: 'abs',
        header: t('hr.payroll.col.absences'),
        align: 'end',
        cell: (r) => <span className="tabular-nums">{r.absenceDays}</span>,
      },
      {
        id: 'gross',
        header: t('hr.payroll.col.gross'),
        align: 'end',
        cell: (r) => <span className="tabular-nums">{money(t, r.grossMillimes)}</span>,
      },
      {
        id: 'cnss',
        header: t('hr.payroll.col.cnss'),
        align: 'end',
        cell: (r) => (
          <span className="tabular-nums">{money(t, r.cnssEmployeeMillimes)}</span>
        ),
      },
      {
        id: 'irpp',
        header: t('hr.payroll.col.irpp'),
        align: 'end',
        cell: (r) => <span className="tabular-nums">{money(t, r.irppMillimes)}</span>,
      },
      {
        id: 'css',
        header: t('hr.payroll.col.css'),
        align: 'end',
        cell: (r) => <span className="tabular-nums">{money(t, r.cssMillimes)}</span>,
      },
      {
        id: 'adv',
        header: t('hr.payroll.col.advances'),
        align: 'end',
        cell: (r) => (
          <span className="tabular-nums">
            {money(t, r.advancesMillimes + r.loanRepayMillimes)}
          </span>
        ),
      },
      {
        id: 'net',
        header: t('hr.payroll.col.netPay'),
        align: 'end',
        cell: (r) => (
          <span className="tabular-nums font-medium">{money(t, r.netMillimes)}</span>
        ),
      },
      {
        id: 'status',
        header: t('hr.payroll.col.status'),
        cell: (r) => <RunStatusBadge status={r.status} />,
      },
    ],
    [t],
  )

  if (isPending && !data) {
    return (
      <HrPageChrome title={t('hr.payroll.title')}>
        <SkeletonTable rows={8} columns={8} />
      </HrPageChrome>
    )
  }
  if (!data) {
    return <Navigate to="/app/hr/payroll" replace />
  }

  const month = periodLabel(data.periodMonth, locale)

  return (
    <HrPageChrome
      title={t('hr.payroll.runTitle', { month })}
      subtitle={t('hr.payroll.runSubtitle')}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={() => navigate('/app/hr/payroll')}>
            <ArrowLeft className="size-3.5" aria-hidden />
            {t('hr.payroll.back')}
          </Button>
          <RunStatusBadge status={data.status} />
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <SummaryCard
          label={t('hr.payroll.kpi.gross')}
          value={money(t, data.summary.grossMillimes)}
        />
        <SummaryCard
          label={t('hr.payroll.kpi.cnssEmployee')}
          value={money(t, data.summary.cnssEmployeeMillimes)}
        />
        <SummaryCard
          label={t('hr.payroll.kpi.irppCss')}
          value={money(t, data.summary.irppCssMillimes)}
        />
        <SummaryCard
          label={t('hr.payroll.kpi.employer')}
          value={money(t, data.summary.employerChargesMillimes)}
        />
        <SummaryCard
          label={t('hr.payroll.kpi.net')}
          value={money(t, data.summary.netMillimes)}
        />
      </div>

      <HrSection
        title={t('hr.payroll.workflow')}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {data.status === 'DRAFT' || data.status === 'CALCULATED' ? (
              <Button
                type="button"
                disabled={calcMutation.isPending || locked}
                onClick={() => calcMutation.mutate()}
              >
                <Calculator className="size-3.5" aria-hidden />
                {t('hr.payroll.action.calculate')}
              </Button>
            ) : null}
            {data.status === 'CALCULATED' ? (
              <Button
                type="button"
                variant="secondary"
                disabled={reviewMutation.isPending}
                onClick={() => reviewMutation.mutate()}
              >
                {t('hr.payroll.action.review')}
              </Button>
            ) : null}
            {data.status === 'VERIFIED' || data.status === 'CALCULATED' ? (
              <Button
                type="button"
                disabled={validateMutation.isPending}
                onClick={() => validateMutation.mutate()}
              >
                <Lock className="size-3.5" aria-hidden />
                {t('hr.payroll.action.validate')}
              </Button>
            ) : null}
            {data.status === 'VALIDATED' ? (
              <Button type="button" onClick={() => setPayOpen(true)}>
                <Banknote className="size-3.5" aria-hidden />
                {t('hr.payroll.action.markPaid')}
              </Button>
            ) : null}
            {locked ? (
              <span className="inline-flex items-center gap-1 text-body-sm text-content-secondary">
                <Lock className="size-3.5" aria-hidden />
                {t('hr.payroll.lockedHint')}
              </span>
            ) : null}
            <Phase2Button label={t('hr.payroll.export.transfer')} />
            <Phase2Button label={t('hr.payroll.export.cnss')} />
            <Phase2Button label={t('hr.payroll.export.withholding')} />
          </div>
        }
      >
        <DataTable
          rows={data.lines}
          columns={columns}
          rowKey={(r) => r.id}
          pageSize={50}
          onRowClick={(r) => setPayslip(r)}
          aria-label={t('hr.payroll.runTitle', { month })}
        />
      </HrSection>

      <HrPayslipDrawer
        open={payslip != null}
        onOpenChange={(next) => {
          if (!next) setPayslip(null)
        }}
        line={payslip}
        companyName={t('hr.payslip.companyDemo')}
        periodLabel={month}
      />

      <Sheet open={payOpen} onOpenChange={setPayOpen}>
        <SheetContent showCloseButton={false} className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
          <ModalHeader
            title={t('hr.payroll.action.markPaid')}
            onClose={() => setPayOpen(false)}
          />
          <ModalBody className="space-y-3">
            <HrField label={t('hr.payroll.paidDate')}>
              <input
                type="date"
                className={hrInputClass()}
                value={paidAt}
                onChange={(e) => setPaidAt(e.target.value)}
              />
            </HrField>
            <HrField label={t('hr.payroll.paymentMode')}>
              <select
                className={hrInputClass()}
                value={payMode}
                onChange={(e) => setPayMode(e.target.value as HrPaymentMode)}
              >
                <option value="TRANSFER">{t('hr.payroll.mode.TRANSFER')}</option>
                <option value="CASH">{t('hr.payroll.mode.CASH')}</option>
                <option value="CHEQUE">{t('hr.payroll.mode.CHEQUE')}</option>
              </select>
            </HrField>
          </ModalBody>
          <ModalFooter
            cancelLabel={t('hr.payroll.cancel')}
            onCancel={() => setPayOpen(false)}
            confirmLabel={t('hr.payroll.action.markPaid')}
            confirmLoading={payMutation.isPending}
            onConfirm={() => payMutation.mutate()}
          />
        </SheetContent>
      </Sheet>
    </HrPageChrome>
  )
}

function AdvancesTab() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t } = useI18n()
  const adapter = useMemo(() => getHrAdapter(token), [token])
  const key = useMemo(() => (scope ? queryKeys.hr.advances(scope) : null), [scope])

  const { data, isPending } = useQuery({
    queryKey: key ?? ['hr', 'advances', 'idle'],
    queryFn: () => adapter.listAdvances(),
    enabled: Boolean(key && token),
  })

  const decide = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'APPROVED' | 'REJECTED' }) =>
      adapter.decideAdvance(id, status),
    onSuccess: () => {
      if (key) void qc.invalidateQueries({ queryKey: key })
      toast.success(t('hr.advances.decided'))
    },
    onError: () => toast.error(t('hr.payroll.error')),
  })

  const columns = useMemo<DataTableColumn<HrAdvance>[]>(
    () => [
      {
        id: 'employee',
        header: t('hr.payroll.col.employee'),
        cell: (r) => r.employeeName,
      },
      {
        id: 'kind',
        header: t('hr.advances.kind'),
        cell: (r) => t(`hr.advances.kind.${r.kind}` as MessageKey),
      },
      {
        id: 'principal',
        header: t('hr.advances.principal'),
        align: 'end',
        cell: (r) => (
          <span className="tabular-nums">{money(t, r.principalMillimes)}</span>
        ),
      },
      {
        id: 'remaining',
        header: t('hr.advances.remaining'),
        align: 'end',
        cell: (r) => (
          <span className="tabular-nums">{money(t, r.remainingMillimes)}</span>
        ),
      },
      {
        id: 'monthly',
        header: t('hr.advances.monthly'),
        align: 'end',
        cell: (r) => (
          <span className="tabular-nums">{money(t, r.monthlyRepayMillimes)}</span>
        ),
      },
      {
        id: 'status',
        header: t('hr.payroll.col.status'),
        cell: (r) => (
          <span className="inline-flex h-5 items-center rounded-full bg-surface-secondary px-2 text-label-sm font-medium text-content-secondary">
            {t(`hr.advances.status.${r.status}` as MessageKey)}
          </span>
        ),
      },
      {
        id: 'actions',
        header: '',
        cell: (r) =>
          r.status === 'PENDING' ? (
            <div className="flex gap-1">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={decide.isPending}
                onClick={(e) => {
                  e.stopPropagation()
                  decide.mutate({ id: r.id, status: 'APPROVED' })
                }}
              >
                <CheckCircle2 className="size-3.5" aria-hidden />
                {t('hr.advances.approve')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={decide.isPending}
                onClick={(e) => {
                  e.stopPropagation()
                  decide.mutate({ id: r.id, status: 'REJECTED' })
                }}
              >
                {t('hr.advances.reject')}
              </Button>
            </div>
          ) : (
            <span className="text-body-sm text-content-secondary">
              {r.schedule.filter((s) => !s.paid).length
                ? t('hr.advances.scheduleLeft', {
                    count: r.schedule.filter((s) => !s.paid).length,
                  })
                : '—'}
            </span>
          ),
      },
    ],
    [t, decide],
  )

  return (
    <HrSection title={t('hr.advances.title')} description={t('hr.advances.subtitle')}>
      {isPending && !data ? (
        <SkeletonTable rows={4} columns={6} />
      ) : !data?.length ? (
        <EmptyState icon={Banknote} title={t('hr.advances.empty')} />
      ) : (
        <DataTable
          rows={data}
          columns={columns}
          rowKey={(r) => r.id}
          pageSize={24}
          aria-label={t('hr.advances.title')}
        />
      )}
    </HrSection>
  )
}

export function HrPayrollPage() {
  const { user } = useAuth()
  const { runId } = useParams()
  const { t } = useI18n()
  const [tab, setTab] = useState<'runs' | 'advances'>('runs')

  if (!canViewHrPayroll(user)) {
    return <Navigate to="/app/hr/employees" replace />
  }

  if (runId) {
    return <PayrollRunView runId={runId} />
  }

  return (
    <HrPageChrome title={t('hr.payroll.title')} subtitle={t('hr.payroll.subtitle')}>
      <AnimatedTabs
        variant="underline"
        ariaLabel={t('hr.payroll.title')}
        value={tab}
        onChange={(id) => setTab(id as 'runs' | 'advances')}
        items={[
          { id: 'runs', label: t('hr.payroll.tab.runs') },
          { id: 'advances', label: t('hr.payroll.tab.advances') },
        ]}
      />
      {tab === 'runs' ? <PayrollListEmbedded /> : <AdvancesTab />}
    </HrPageChrome>
  )
}

/** List body without a second chrome (parent already painted the header). */
function PayrollListEmbedded() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { t, locale } = useI18n()
  const adapter = useMemo(() => getHrAdapter(token), [token])
  const [period, setPeriod] = useState(currentPeriodMonth())

  const runsKey = useMemo(
    () => (scope ? queryKeys.hr.payrollRuns(scope) : null),
    [scope],
  )

  const { data: runs, isPending } = useQuery({
    queryKey: runsKey ?? ['hr', 'payrollRuns', 'idle'],
    queryFn: () => adapter.listPayrollRuns(),
    enabled: Boolean(runsKey && token),
  })

  const prepareMutation = useMutation({
    mutationFn: () => adapter.preparePayrollRun(period),
    onSuccess: (detail) => {
      if (runsKey) void qc.invalidateQueries({ queryKey: runsKey })
      toast.success(t('hr.payroll.prepared'))
      navigate(`/app/hr/payroll/${detail.id}`)
    },
    onError: () => toast.error(t('hr.payroll.error')),
  })

  const columns = useMemo<DataTableColumn<HrPayrollRun>[]>(
    () => [
      {
        id: 'month',
        header: t('hr.payroll.col.month'),
        cell: (r) => periodLabel(r.periodMonth, locale),
      },
      {
        id: 'employees',
        header: t('hr.payroll.col.employees'),
        align: 'end',
        cell: (r) => <span className="tabular-nums">{r.employeeCount}</span>,
      },
      {
        id: 'gross',
        header: t('hr.payroll.col.gross'),
        align: 'end',
        cell: (r) => (
          <span className="tabular-nums">{money(t, r.grossTotalMillimes)}</span>
        ),
      },
      {
        id: 'employer',
        header: t('hr.payroll.col.employerCharges'),
        align: 'end',
        cell: (r) => (
          <span className="tabular-nums">{money(t, r.employerChargesMillimes)}</span>
        ),
      },
      {
        id: 'net',
        header: t('hr.payroll.col.net'),
        align: 'end',
        cell: (r) => (
          <span className="tabular-nums font-medium">{money(t, r.netTotalMillimes)}</span>
        ),
      },
      {
        id: 'status',
        header: t('hr.payroll.col.status'),
        cell: (r) => <RunStatusBadge status={r.status} />,
      },
      {
        id: 'paidAt',
        header: t('hr.payroll.col.paidAt'),
        cell: (r) =>
          r.paidAt ? formatHrDate(r.paidAt) : <span className="text-content-secondary">—</span>,
      },
    ],
    [t, locale],
  )

  return (
    <>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <MonthPeriodPicker
          value={period}
          onChange={setPeriod}
          ariaLabel={t('hr.payroll.period')}
        />
        {runs?.some((r) => r.periodMonth === period) ? (
          <Button
            type="button"
            onClick={() => {
              const run = runs.find((r) => r.periodMonth === period)
              if (run) navigate(`/app/hr/payroll/${run.id}`)
            }}
          >
            <Calculator className="size-3.5" aria-hidden />
            {t('hr.payroll.open', { month: formatMonthPeriodLabel(period) })}
          </Button>
        ) : (
          <Button
            type="button"
            disabled={prepareMutation.isPending || !period}
            onClick={() => prepareMutation.mutate()}
          >
            <Calculator className="size-3.5" aria-hidden />
            {t('hr.payroll.prepare', { month: formatMonthPeriodLabel(period) })}
          </Button>
        )}
      </div>
      <HrSection>
        {isPending && !runs ? (
          <SkeletonTable rows={5} columns={7} />
        ) : !runs?.length ? (
          <EmptyState icon={Wallet} title={t('hr.payroll.emptyRuns')} />
        ) : (
          <DataTable
            rows={runs}
            columns={columns}
            rowKey={(r) => r.id}
            pageSize={24}
            onRowClick={(r) => navigate(`/app/hr/payroll/${r.id}`)}
            aria-label={t('hr.payroll.title')}
          />
        )}
      </HrSection>
    </>
  )
}
