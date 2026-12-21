import { useEffect, useMemo, useState, type ComponentType } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CalendarDays,
  Coins,
  Landmark,
  Percent,
  Shield,
  Trash2,
} from 'lucide-react'
import {
  Badge,
  Button,
  EmptyState,
  IndexTable as DataTable,
  SkeletonBar,
  StatusBadge,
  toast,
  type DataTableColumn,
} from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { DatePicker } from '@/components/ui/date-picker'
import { Switch } from '@/components/ui/switch'
import { getHrAdapter } from '@/lib/hr-adapter'
import { computePayslip } from '@/lib/hr-payroll-calc'
import { HR_PAYROLL_PARAMS_2026, type HrWorkingDay } from '@/lib/hr-payroll-params'
import {
  formatHrDate,
  millimesToLabel,
  parseMillimesInput,
} from '@/lib/hr-format'
import type {
  HrAppAccessRole,
  HrLeaveType,
  HrPayrollParameterSet,
  HrPublicHoliday,
  HrPublicHolidayKind,
  UpsertHrLeaveTypeInput,
} from '@/lib/hr-types'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { PAGE_SCROLL_PAD } from '@/lib/page-layout'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import {
  bpsToPercentInput,
  HrMoneyField,
  HrNumberField,
  HrPercentField,
  HrSettingsCard,
  percentInputToBps,
} from '@/pages/hr/hr-settings-fields'
import { HrMockBanner, hrInputClass } from '@/pages/hr/hr-ui'
import { HrVariablePrimesSection } from '@/pages/hr/HrVariablePrimesSection'
import { SettingsDirtyBar, SettingsPageHeader, sx } from '@/pages/settings/settings-ui'

type SettingsSectionId = 'payroll' | 'leaves' | 'holidays' | 'primes' | 'access'

const SECTIONS: Array<{
  id: SettingsSectionId
  labelKey: MessageKey
  icon: ComponentType<{ className?: string; strokeWidth?: number }>
}> = [
  { id: 'payroll', labelKey: 'hr.settings.nav.payroll', icon: Landmark },
  { id: 'leaves', labelKey: 'hr.settings.nav.leaves', icon: CalendarDays },
  { id: 'holidays', labelKey: 'hr.settings.nav.holidays', icon: Percent },
  { id: 'primes', labelKey: 'hr.settings.nav.primes', icon: Coins },
  { id: 'access', labelKey: 'hr.settings.nav.access', icon: Shield },
]

const WEEK_DAYS: HrWorkingDay[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const ACCESS_ROLES: HrAppAccessRole[] = ['OWNER', 'TENANT_ADMIN', 'AGENT', 'PREPARATEUR', 'COURIER']

function cloneSet(s: HrPayrollParameterSet): HrPayrollParameterSet {
  return {
    ...s,
    irppBrackets: s.irppBrackets.map((b) => ({ ...b })),
    overtimeRules: s.overtimeRules.map((r) => ({ ...r })),
    leaveAccrual: {
      ...s.leaveAccrual,
      ageBands: s.leaveAccrual.ageBands.map((b) => ({ ...b })),
    },
    workingDays: [...s.workingDays],
    civpRules: { ...s.civpRules },
    stageRules: { ...s.stageRules },
  }
}

export function HrSettingsPage() {
  const { t } = useI18n()
  const [section, setSection] = useState<SettingsSectionId>('payroll')

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-surface-1">
      <HrMockBanner />
      <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        <aside
          className={cn(
            'w-full shrink-0 border-b border-surface-border bg-surface-2 p-3',
            'md:sticky md:top-0 md:h-full md:w-[220px] md:overflow-y-auto md:border-b-0 md:border-r md:p-4 md:py-5 md:ps-4 md:pe-2',
          )}
        >
          <p className="mb-2 hidden px-2.5 text-body-xs uppercase tracking-wide text-neutral-500 md:block">
            {t('hr.settings.title')}
          </p>
          <nav className="flex gap-1 overflow-x-auto pb-1 md:flex-col md:gap-0.5 md:overflow-x-visible md:pb-0">
            {SECTIONS.map((s) => {
              const Icon = s.icon
              const active = section === s.id
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSection(s.id)}
                  className={cn(
                    'relative flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-md px-2.5 py-2 text-body-md transition-colors md:shrink md:whitespace-normal',
                    'text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800',
                    active && 'bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-neutral-50',
                  )}
                >
                  {active ? (
                    <span
                      aria-hidden
                      className="absolute inset-y-1 start-0 w-0.5 rounded-full bg-primary"
                    />
                  ) : null}
                  <Icon className="size-4 shrink-0 opacity-90" strokeWidth={1.75} />
                  <span className="min-w-0 flex-1 truncate">{t(s.labelKey)}</span>
                </button>
              )
            })}
          </nav>
        </aside>
        <div className={cn('min-h-0 flex-1 overflow-y-auto', PAGE_SCROLL_PAD)}>
          <div className={sx.page}>
            <SettingsPageHeader title={t(SECTIONS.find((s) => s.id === section)!.labelKey)} />
            {section === 'payroll' ? <PayrollParamsPanel /> : null}
            {section === 'leaves' ? <LeaveRulesPanel /> : null}
            {section === 'holidays' ? <HolidaysPanel /> : null}
            {section === 'primes' ? <PrimesPanel /> : null}
            {section === 'access' ? <AccessPanel /> : null}
          </div>
        </div>
      </div>
    </div>
  )
}

function useHrSettingsQueries() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const adapter = useMemo(() => getHrAdapter(token), [token])
  const settingsKey = useMemo(
    () => (scope ? ([...queryKeys.hr.all(scope), 'settings'] as const) : null),
    [scope],
  )
  const paramsKey = useMemo(
    () => (scope ? ([...queryKeys.hr.all(scope), 'payroll-params'] as const) : null),
    [scope],
  )
  const leaveTypesKey = useMemo(
    () => (scope ? ([...queryKeys.hr.all(scope), 'leave-types'] as const) : null),
    [scope],
  )
  return { token, adapter, settingsKey, paramsKey, leaveTypesKey, scope }
}

function PayrollParamsPanel() {
  const { t, locale } = useI18n()
  const qc = useQueryClient()
  const { token, adapter, paramsKey } = useHrSettingsQueries()
  const { data: sets, isPending } = useQuery({
    queryKey: paramsKey ?? ['hr', 'payroll-params', 'idle'],
    queryFn: () => adapter.listPayrollParameterSets(),
    enabled: Boolean(paramsKey && token),
  })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [draft, setDraft] = useState<HrPayrollParameterSet | null>(null)
  const [previewGross, setPreviewGross] = useState('1200')

  useEffect(() => {
    if (!sets?.length) return
    const id = selectedId && sets.some((s) => s.id === selectedId) ? selectedId : sets[0]!.id
    if (id !== selectedId) setSelectedId(id)
    const row = sets.find((s) => s.id === id)
    if (row) {
      setDraft(
        cloneSet({
          ...row,
          smig40HourlyMillimes:
            row.smig40HourlyMillimes ?? HR_PAYROLL_PARAMS_2026.smig40HourlyMillimes,
          smig48HourlyMillimes:
            row.smig48HourlyMillimes ?? HR_PAYROLL_PARAMS_2026.smig48HourlyMillimes,
        }),
      )
    }
  }, [sets, selectedId])

  const readonly = draft?.status === 'VALIDATED'
  const selected = sets?.find((s) => s.id === (selectedId ?? sets[0]?.id))
  const payrollDirty = Boolean(
    draft &&
      selected &&
      JSON.stringify(cloneSet(draft)) !==
        JSON.stringify(
          cloneSet({
            ...selected,
            smig40HourlyMillimes:
              selected.smig40HourlyMillimes ?? HR_PAYROLL_PARAMS_2026.smig40HourlyMillimes,
            smig48HourlyMillimes:
              selected.smig48HourlyMillimes ?? HR_PAYROLL_PARAMS_2026.smig48HourlyMillimes,
          }),
        ),
  )

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!draft) throw new Error('No draft')
      return adapter.updatePayrollParameterSet(draft.id, {
        smig40Millimes: draft.smig40Millimes,
        smig48Millimes: draft.smig48Millimes,
        smig40HourlyMillimes: draft.smig40HourlyMillimes,
        smig48HourlyMillimes: draft.smig48HourlyMillimes,
        cnssEmployeeBps: draft.cnssEmployeeBps,
        cnssEmployerBps: draft.cnssEmployerBps,
        accidentBps: draft.accidentBps,
        tfpBps: draft.tfpBps,
        foprolosBps: draft.foprolosBps,
        cssBps: draft.cssBps,
        cssExemptAnnualNetMillimes: draft.cssExemptAnnualNetMillimes,
        professionalExpensesBps: draft.professionalExpensesBps,
        professionalExpensesAnnualCapMillimes: draft.professionalExpensesAnnualCapMillimes,
        headOfFamilyDeductionAnnualMillimes: draft.headOfFamilyDeductionAnnualMillimes,
        perChildDeductionAnnualMillimes: draft.perChildDeductionAnnualMillimes,
        maxChildrenDeduction: draft.maxChildrenDeduction,
        irppBrackets: draft.irppBrackets,
        leaveAccrual: draft.leaveAccrual,
        workingDays: draft.workingDays,
      })
    },
    onSuccess: (next) => {
      if (paramsKey) void qc.invalidateQueries({ queryKey: paramsKey })
      setDraft(cloneSet(next))
      toast.success(t('hr.settings.saved'))
    },
    onError: () => toast.error(t('hr.settings.error')),
  })

  const validateMutation = useMutation({
    mutationFn: () => adapter.validatePayrollParameterSet(draft!.id),
    onSuccess: (next) => {
      if (paramsKey) void qc.invalidateQueries({ queryKey: paramsKey })
      setDraft(cloneSet(next))
      toast.success(t('hr.settings.saved'))
    },
    onError: () => toast.error(t('hr.settings.error')),
  })

  const newPeriodMutation = useMutation({
    mutationFn: () => {
      const base = draft?.effectiveFrom ?? '2026-01-01'
      const d = new Date(Number(base.slice(0, 4)), Number(base.slice(5, 7)) - 1, 1)
      d.setMonth(d.getMonth() + 12)
      const next = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
      return adapter.createPayrollParameterSet({ effectiveFrom: next })
    },
    onSuccess: (next) => {
      if (paramsKey) void qc.invalidateQueries({ queryKey: paramsKey })
      setSelectedId(next.id)
      setDraft(cloneSet(next))
      toast.success(t('hr.settings.saved'))
    },
    onError: () => toast.error(t('hr.settings.error')),
  })

  const previewNet = useMemo(() => {
    if (!draft) return null
    const millimes = parseMillimesInput(previewGross)
    if (millimes == null) return null
    const slip = computePayslip(
      {
        items: [{ amountMillimes: millimes, cnssSubject: true, taxable: true }],
        unpaidAbsenceMillimes: 0,
        isHeadOfHousehold: true,
        childrenCount: 1,
        advancesMillimes: 0,
        loanRepayMillimes: 0,
      },
      draft,
    )
    return millimesToLabel(slip.netToPay)
  }, [draft, previewGross])

  if (isPending || !draft) {
    return (
      <div aria-busy="true" className="space-y-4">
        <SkeletonBar width="100%" className="!h-12" />
        <SkeletonBar width="100%" className="!h-40" />
      </div>
    )
  }

  const statusLabel =
    draft.status === 'VALIDATED'
      ? t('hr.settings.params.validated', {
          name: draft.validatedBy ?? '—',
          date: formatHrDate(draft.validatedAt),
        })
      : t('hr.settings.params.pending')

  return (
    <div className="space-y-6">
      {!readonly ? (
        <SettingsDirtyBar
          dirty={payrollDirty}
          saving={saveMutation.isPending}
          onCancel={() => {
            if (!selected) return
            setDraft(
              cloneSet({
                ...selected,
                smig40HourlyMillimes:
                  selected.smig40HourlyMillimes ?? HR_PAYROLL_PARAMS_2026.smig40HourlyMillimes,
                smig48HourlyMillimes:
                  selected.smig48HourlyMillimes ?? HR_PAYROLL_PARAMS_2026.smig48HourlyMillimes,
              }),
            )
          }}
          onSave={() => saveMutation.mutate()}
        />
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-surface-border bg-surface-2 px-4 py-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={draft.status === 'VALIDATED' ? 'success' : 'warning'}>
              {statusLabel}
            </StatusBadge>
            <span className="text-body-sm text-content-secondary">
              {t('hr.settings.params.effectiveFrom')} {formatHrDate(draft.effectiveFrom)}
            </span>
          </div>
          {readonly ? <p className={sx.help}>{t('hr.settings.params.readonly')}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={newPeriodMutation.isPending}
            onClick={() => newPeriodMutation.mutate()}
          >
            {t('hr.settings.params.newPeriod')}
          </Button>
          {draft.status === 'PENDING_ACCOUNTANT' ? (
            <Button
              type="button"
              size="sm"
              disabled={validateMutation.isPending}
              onClick={() => validateMutation.mutate()}
            >
              {t('hr.settings.params.validate')}
            </Button>
          ) : null}
        </div>
      </div>

      {(sets?.length ?? 0) > 1 ? (
        <div className="flex flex-wrap gap-2">
          <span className="text-body-sm text-content-secondary">{t('hr.settings.params.history')}</span>
          {sets!.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSelectedId(s.id)}
              className={cn(
                'rounded-full border px-2.5 py-1 text-body-xs',
                s.id === draft.id
                  ? 'border-primary bg-primary/10 text-content'
                  : 'border-surface-border text-content-secondary hover:bg-surface-secondary',
              )}
            >
              {formatHrDate(s.effectiveFrom)}
            </button>
          ))}
        </div>
      ) : null}

      <HrSettingsCard title={t('hr.settings.params.smig')}>
        <div className="grid gap-2 sm:grid-cols-2">
          <HrMoneyField
            label={t('hr.settings.params.smig40')}
            help={t('hr.settings.params.help.smig')}
            disabled={readonly}
            value={millimesToLabel(draft.smig40Millimes)}
            onChange={(v) => {
              const m = parseMillimesInput(v)
              if (m != null) setDraft((d) => (d ? { ...d, smig40Millimes: m } : d))
            }}
          />
          <HrMoneyField
            label={t('hr.settings.params.smig48')}
            help={t('hr.settings.params.help.smig')}
            disabled={readonly}
            value={millimesToLabel(draft.smig48Millimes)}
            onChange={(v) => {
              const m = parseMillimesInput(v)
              if (m != null) setDraft((d) => (d ? { ...d, smig48Millimes: m } : d))
            }}
          />
          <HrMoneyField
            label={t('hr.settings.params.smig40Hourly')}
            help={t('hr.settings.params.help.smigHourly')}
            disabled={readonly}
            value={millimesToLabel(draft.smig40HourlyMillimes)}
            onChange={(v) => {
              const m = parseMillimesInput(v)
              if (m != null) setDraft((d) => (d ? { ...d, smig40HourlyMillimes: m } : d))
            }}
          />
          <HrMoneyField
            label={t('hr.settings.params.smig48Hourly')}
            help={t('hr.settings.params.help.smigHourly')}
            disabled={readonly}
            value={millimesToLabel(draft.smig48HourlyMillimes)}
            onChange={(v) => {
              const m = parseMillimesInput(v)
              if (m != null) setDraft((d) => (d ? { ...d, smig48HourlyMillimes: m } : d))
            }}
          />
        </div>
      </HrSettingsCard>

      <HrSettingsCard title={t('hr.settings.params.cnss')}>
        <div className="grid gap-2 sm:grid-cols-2">
          <HrPercentField
            label={t('hr.settings.params.cnssEmployee')}
            help={t('hr.settings.params.help.rate')}
            disabled={readonly}
            value={bpsToPercentInput(draft.cnssEmployeeBps)}
            onChange={(v) => {
              const b = percentInputToBps(v)
              if (b != null) setDraft((d) => (d ? { ...d, cnssEmployeeBps: b } : d))
            }}
          />
          <HrPercentField
            label={t('hr.settings.params.cnssEmployer')}
            help={t('hr.settings.params.help.rate')}
            disabled={readonly}
            value={bpsToPercentInput(draft.cnssEmployerBps)}
            onChange={(v) => {
              const b = percentInputToBps(v)
              if (b != null) setDraft((d) => (d ? { ...d, cnssEmployerBps: b } : d))
            }}
          />
        </div>
      </HrSettingsCard>

      <div className="grid gap-5 sm:grid-cols-2">
        <HrSettingsCard title={t('hr.settings.params.accident')}>
          <HrPercentField
            label=""
            help={t('hr.settings.params.help.rate')}
            disabled={readonly}
            value={bpsToPercentInput(draft.accidentBps)}
            onChange={(v) => {
              const b = percentInputToBps(v)
              if (b != null) setDraft((d) => (d ? { ...d, accidentBps: b } : d))
            }}
          />
        </HrSettingsCard>
        <HrSettingsCard title={t('hr.settings.params.tfp')}>
          <HrPercentField
            label=""
            help={t('hr.settings.params.help.rate')}
            disabled={readonly}
            value={bpsToPercentInput(draft.tfpBps)}
            onChange={(v) => {
              const b = percentInputToBps(v)
              if (b != null) setDraft((d) => (d ? { ...d, tfpBps: b } : d))
            }}
          />
        </HrSettingsCard>
        <HrSettingsCard title={t('hr.settings.params.foprolos')}>
          <HrPercentField
            label=""
            help={t('hr.settings.params.help.rate')}
            disabled={readonly}
            value={bpsToPercentInput(draft.foprolosBps)}
            onChange={(v) => {
              const b = percentInputToBps(v)
              if (b != null) setDraft((d) => (d ? { ...d, foprolosBps: b } : d))
            }}
          />
        </HrSettingsCard>
        <HrSettingsCard title={t('hr.settings.params.css')}>
          <HrPercentField
            label={t('hr.settings.params.cssRate')}
            help={t('hr.settings.params.help.rate')}
            disabled={readonly}
            value={bpsToPercentInput(draft.cssBps)}
            onChange={(v) => {
              const b = percentInputToBps(v)
              if (b != null) setDraft((d) => (d ? { ...d, cssBps: b } : d))
            }}
          />
          <HrMoneyField
            label={t('hr.settings.params.cssExempt')}
            help={t('hr.settings.params.help.money')}
            disabled={readonly}
            value={millimesToLabel(draft.cssExemptAnnualNetMillimes)}
            onChange={(v) => {
              const m = parseMillimesInput(v)
              if (m != null) setDraft((d) => (d ? { ...d, cssExemptAnnualNetMillimes: m } : d))
            }}
          />
        </HrSettingsCard>
      </div>

      <HrSettingsCard title={t('hr.settings.params.frais')}>
        <div className="grid gap-2 sm:grid-cols-2">
          <HrPercentField
            label={t('hr.settings.params.fraisRate')}
            help={t('hr.settings.params.help.rate')}
            disabled={readonly}
            value={bpsToPercentInput(draft.professionalExpensesBps)}
            onChange={(v) => {
              const b = percentInputToBps(v)
              if (b != null) setDraft((d) => (d ? { ...d, professionalExpensesBps: b } : d))
            }}
          />
          <HrMoneyField
            label={t('hr.settings.params.fraisCap')}
            help={t('hr.settings.params.help.money')}
            disabled={readonly}
            value={millimesToLabel(draft.professionalExpensesAnnualCapMillimes)}
            onChange={(v) => {
              const m = parseMillimesInput(v)
              if (m != null) {
                setDraft((d) => (d ? { ...d, professionalExpensesAnnualCapMillimes: m } : d))
              }
            }}
          />
        </div>
      </HrSettingsCard>

      <HrSettingsCard title={t('hr.settings.params.family')}>
        <div className="grid gap-2 sm:grid-cols-3">
          <HrMoneyField
            label={t('hr.settings.params.headOfFamily')}
            help={t('hr.settings.params.help.money')}
            disabled={readonly}
            value={millimesToLabel(draft.headOfFamilyDeductionAnnualMillimes)}
            onChange={(v) => {
              const m = parseMillimesInput(v)
              if (m != null) {
                setDraft((d) => (d ? { ...d, headOfFamilyDeductionAnnualMillimes: m } : d))
              }
            }}
          />
          <HrMoneyField
            label={t('hr.settings.params.perChild')}
            help={t('hr.settings.params.help.money')}
            disabled={readonly}
            value={millimesToLabel(draft.perChildDeductionAnnualMillimes)}
            onChange={(v) => {
              const m = parseMillimesInput(v)
              if (m != null) {
                setDraft((d) => (d ? { ...d, perChildDeductionAnnualMillimes: m } : d))
              }
            }}
          />
          <HrNumberField
            label={t('hr.settings.params.maxChildren')}
            disabled={readonly}
            min={0}
            value={draft.maxChildrenDeduction}
            onChange={(v) =>
              setDraft((d) => (d ? { ...d, maxChildrenDeduction: Number(v) || 0 } : d))
            }
          />
        </div>
      </HrSettingsCard>

      <HrSettingsCard title={t('hr.settings.params.irpp')}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-body-sm">
            <thead>
              <tr className="border-b border-surface-border text-start text-content-secondary">
                <th className="py-2 pe-2 font-medium">{t('hr.settings.params.irppFrom')}</th>
                <th className="py-2 pe-2 font-medium">{t('hr.settings.params.irppTo')}</th>
                <th className="py-2 font-medium">{t('hr.settings.params.irppRate')}</th>
              </tr>
            </thead>
            <tbody>
              {draft.irppBrackets.map((b, i) => {
                const prevUp =
                  i === 0 ? 0 : (draft.irppBrackets[i - 1]!.upToAnnualMillimes ?? 0)
                return (
                  <tr key={i} className="border-b border-surface-border-subtle">
                    <td className="py-2 pe-2 tabular-nums">{millimesToLabel(prevUp)}</td>
                    <td className="py-2 pe-2">
                      {b.upToAnnualMillimes == null ? (
                        <span>{t('hr.settings.params.irppOpen')}</span>
                      ) : (
                        <input
                          className={cn(hrInputClass(), '!h-8')}
                          disabled={readonly}
                          value={millimesToLabel(b.upToAnnualMillimes)}
                          onChange={(e) => {
                            const m = parseMillimesInput(e.target.value)
                            if (m == null) return
                            setDraft((d) => {
                              if (!d) return d
                              const next = cloneSet(d)
                              next.irppBrackets[i] = {
                                ...next.irppBrackets[i]!,
                                upToAnnualMillimes: m,
                              }
                              return next
                            })
                          }}
                        />
                      )}
                    </td>
                    <td className="py-2">
                      <div className="relative max-w-[7rem]">
                        <input
                          className={cn(hrInputClass(), '!h-8 pe-8')}
                          disabled={readonly}
                          value={bpsToPercentInput(b.rateBps)}
                          onChange={(e) => {
                            const rate = percentInputToBps(e.target.value)
                            if (rate == null) return
                            setDraft((d) => {
                              if (!d) return d
                              const next = cloneSet(d)
                              next.irppBrackets[i] = { ...next.irppBrackets[i]!, rateBps: rate }
                              return next
                            })
                          }}
                        />
                        <span className="pointer-events-none absolute inset-y-0 end-2 flex items-center text-content-secondary">
                          %
                        </span>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-4 rounded-lg bg-surface-secondary/60 px-3 py-2.5">
          <HrMoneyField
            label={t('hr.settings.params.previewGross')}
            value={previewGross}
            onChange={setPreviewGross}
          />
          <p className="text-body-sm text-content">
            {t('hr.settings.params.preview', {
              gross: previewGross || '—',
              net: previewNet ?? '—',
            })}
          </p>
        </div>
        {/* locale used for date formatting via formatHrDate */}
        <span className="sr-only">{locale}</span>
      </HrSettingsCard>
    </div>
  )
}

function LeaveRulesPanel() {
  const { t, locale } = useI18n()
  const qc = useQueryClient()
  const { token, adapter, paramsKey, leaveTypesKey, settingsKey } = useHrSettingsQueries()

  const { data: sets } = useQuery({
    queryKey: paramsKey ?? ['hr', 'payroll-params', 'idle'],
    queryFn: () => adapter.listPayrollParameterSets(),
    enabled: Boolean(paramsKey && token),
  })
  const { data: leaveTypes, isPending: typesPending } = useQuery({
    queryKey: leaveTypesKey ?? ['hr', 'leave-types', 'idle'],
    queryFn: () => adapter.listLeaveTypes(),
    enabled: Boolean(leaveTypesKey && token),
  })
  const { data: settings } = useQuery({
    queryKey: settingsKey ?? ['hr', 'settings', 'idle'],
    queryFn: () => adapter.getSettings(),
    enabled: Boolean(settingsKey && token),
  })

  const active = sets?.[0]
  const [draft, setDraft] = useState<HrPayrollParameterSet | null>(null)
  const [leaveYear, setLeaveYear] = useState(1)
  const [annualDays, setAnnualDays] = useState(18)

  useEffect(() => {
    if (active) setDraft(cloneSet(active))
  }, [active])
  useEffect(() => {
    if (settings) {
      setLeaveYear(settings.leaveYearStartMonth)
      setAnnualDays(settings.defaultAnnualLeaveDays)
    }
  }, [settings])

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!draft) throw new Error('No draft')
      if (draft.status === 'VALIDATED') {
        throw new Error('Validated')
      }
      await adapter.updatePayrollParameterSet(draft.id, {
        leaveAccrual: draft.leaveAccrual,
        workingDays: draft.workingDays,
      })
      await adapter.patchSettings({
        leaveYearStartMonth: leaveYear,
        defaultAnnualLeaveDays: annualDays,
      })
    },
    onSuccess: () => {
      if (paramsKey) void qc.invalidateQueries({ queryKey: paramsKey })
      if (settingsKey) void qc.invalidateQueries({ queryKey: settingsKey })
      toast.success(t('hr.settings.saved'))
    },
    onError: () => toast.error(t('hr.settings.error')),
  })

  const upsertTypeMutation = useMutation({
    mutationFn: (input: { id: string | null; body: UpsertHrLeaveTypeInput }) =>
      adapter.upsertLeaveType(input.id, input.body),
    onSuccess: () => {
      if (leaveTypesKey) void qc.invalidateQueries({ queryKey: leaveTypesKey })
      toast.success(t('hr.settings.saved'))
    },
    onError: () => toast.error(t('hr.settings.error')),
  })

  const monthOptions = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en' : 'fr-TN', {
      month: 'long',
    })
    return Array.from({ length: 12 }, (_, i) => ({
      value: i + 1,
      label: fmt.format(new Date(2024, i, 1)),
    }))
  }, [locale])

  const typeColumns = useMemo((): Array<DataTableColumn<HrLeaveType>> => {
    return [
      {
        id: 'name',
        header: t('hr.leaves.type'),
        primary: true,
        cell: (row) => (
          <div className="flex items-center gap-2">
            <span
              className="size-3 shrink-0 rounded-full"
              style={{ backgroundColor: row.color }}
              aria-hidden
            />
            <span>{row.nameFr}</span>
          </div>
        ),
      },
      {
        id: 'paid',
        header: t('hr.settings.leaves.typePaid'),
        cell: (row) => (row.paid ? t('hr.common.yes') : t('hr.common.no')),
      },
      {
        id: 'deducts',
        header: t('hr.settings.leaves.typeDeducts'),
        cell: (row) => (row.deductsBalance ? t('hr.common.yes') : t('hr.common.no')),
      },
      {
        id: 'doc',
        header: t('hr.settings.leaves.typeDocument'),
        cell: (row) => (row.requiresDocument ? t('hr.common.yes') : t('hr.common.no')),
      },
      {
        id: 'actions',
        header: '',
        align: 'end',
        cell: (row) => (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() =>
              upsertTypeMutation.mutate({
                id: row.id,
                body: {
                  key: row.key,
                  nameFr: row.nameFr,
                  nameEn: row.nameEn,
                  nameAr: row.nameAr,
                  color: row.color,
                  paid: row.paid,
                  deductsBalance: row.deductsBalance,
                  requiresApproval: row.requiresApproval,
                  requiresDocument: !row.requiresDocument,
                },
              })
            }
          >
            {t('hr.employees.edit')}
          </Button>
        ),
      },
    ]
  }, [t, upsertTypeMutation])

  if (!draft) {
    return (
      <div aria-busy="true" className="space-y-3">
        <SkeletonBar width="100%" className="!h-24" />
      </div>
    )
  }

  const readonly = draft.status === 'VALIDATED'
  const leavesDirty = Boolean(
    active &&
      settings &&
      (leaveYear !== settings.leaveYearStartMonth ||
        annualDays !== settings.defaultAnnualLeaveDays ||
        JSON.stringify(draft.leaveAccrual) !== JSON.stringify(active.leaveAccrual) ||
        JSON.stringify(draft.workingDays) !== JSON.stringify(active.workingDays)),
  )

  return (
    <div className="space-y-6">
      {!readonly ? (
        <SettingsDirtyBar
          dirty={leavesDirty}
          saving={saveMutation.isPending}
          onCancel={() => {
            if (active) setDraft(cloneSet(active))
            if (settings) {
              setLeaveYear(settings.leaveYearStartMonth)
              setAnnualDays(settings.defaultAnnualLeaveDays)
            }
          }}
          onSave={() => saveMutation.mutate()}
        />
      ) : null}
      <HrSettingsCard title={t('hr.settings.leaves.accrual')}>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block py-3">
            <span className={sx.label}>{t('hr.settings.leaveYear')}</span>
            <select
              className={cn(hrInputClass(), 'mt-1.5')}
              value={leaveYear}
              onChange={(e) => setLeaveYear(Number(e.target.value))}
            >
              {monthOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <HrNumberField
            label={t('hr.settings.annualDays')}
            min={0}
            step="0.5"
            value={annualDays}
            onChange={(v) => setAnnualDays(Number(v) || 0)}
          />
          <HrNumberField
            label={t('hr.settings.leaves.maxYear')}
            disabled={readonly}
            value={draft.leaveAccrual.maxDaysPerYear}
            onChange={(v) =>
              setDraft((d) =>
                d
                  ? {
                      ...d,
                      leaveAccrual: { ...d.leaveAccrual, maxDaysPerYear: Number(v) || 0 },
                    }
                  : d,
              )
            }
          />
          <HrNumberField
            label={t('hr.settings.leaves.carryOver')}
            disabled={readonly}
            value={draft.leaveAccrual.carryOverCapDays}
            onChange={(v) =>
              setDraft((d) =>
                d
                  ? {
                      ...d,
                      leaveAccrual: { ...d.leaveAccrual, carryOverCapDays: Number(v) || 0 },
                    }
                  : d,
              )
            }
          />
          <label className="block py-3">
            <span className={sx.label}>{t('hr.settings.leaves.expiryMonth')}</span>
            <select
              className={cn(hrInputClass(), 'mt-1.5')}
              disabled={readonly}
              value={draft.leaveAccrual.expiryMonth}
              onChange={(e) =>
                setDraft((d) =>
                  d
                    ? {
                        ...d,
                        leaveAccrual: {
                          ...d.leaveAccrual,
                          expiryMonth: Number(e.target.value),
                        },
                      }
                    : d,
                )
              }
            >
              {monthOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-2 space-y-2">
          <p className={sx.label}>{t('hr.settings.leaves.ageBand')}</p>
          {draft.leaveAccrual.ageBands.map((band, i) => (
            <div key={i} className="grid grid-cols-3 gap-2">
              <HrNumberField
                label={`${t('hr.settings.params.irppFrom')} (ans)`}
                disabled={readonly}
                value={band.fromAgeYears}
                onChange={(v) =>
                  setDraft((d) => {
                    if (!d) return d
                    const next = cloneSet(d)
                    next.leaveAccrual.ageBands[i] = {
                      ...next.leaveAccrual.ageBands[i]!,
                      fromAgeYears: Number(v) || 0,
                    }
                    return next
                  })
                }
              />
              <HrNumberField
                label={t('hr.settings.params.irppTo')}
                disabled={readonly}
                value={band.toAgeYears ?? ''}
                onChange={(v) =>
                  setDraft((d) => {
                    if (!d) return d
                    const next = cloneSet(d)
                    next.leaveAccrual.ageBands[i] = {
                      ...next.leaveAccrual.ageBands[i]!,
                      toAgeYears: v === '' ? null : Number(v),
                    }
                    return next
                  })
                }
              />
              <HrNumberField
                label={t('hr.settings.leaves.daysPerMonth')}
                disabled={readonly}
                step="0.5"
                value={band.daysPerMonth}
                onChange={(v) =>
                  setDraft((d) => {
                    if (!d) return d
                    const next = cloneSet(d)
                    next.leaveAccrual.ageBands[i] = {
                      ...next.leaveAccrual.ageBands[i]!,
                      daysPerMonth: Number(v) || 0,
                    }
                    return next
                  })
                }
              />
            </div>
          ))}
        </div>
      </HrSettingsCard>

      <HrSettingsCard title={t('hr.settings.leaves.workingDays')}>
        <div className="flex flex-wrap gap-2">
          {WEEK_DAYS.map((day) => {
            const on = draft.workingDays.includes(day)
            return (
              <button
                key={day}
                type="button"
                disabled={readonly}
                onClick={() =>
                  setDraft((d) => {
                    if (!d) return d
                    const set = new Set(d.workingDays)
                    if (set.has(day)) set.delete(day)
                    else set.add(day)
                    return { ...d, workingDays: WEEK_DAYS.filter((x) => set.has(x)) }
                  })
                }
                className={cn(
                  'rounded-lg border px-3 py-2 text-body-sm',
                  on
                    ? 'border-primary bg-primary/10 text-content'
                    : 'border-surface-border text-content-secondary',
                  readonly && 'opacity-60',
                )}
              >
                {t(`hr.settings.leaves.day.${day}` as MessageKey)}
              </button>
            )
          })}
        </div>
      </HrSettingsCard>

      <HrSettingsCard title={t('hr.settings.leaves.types')}>
        <div className="mb-3 flex justify-end">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() =>
              upsertTypeMutation.mutate({
                id: null,
                body: {
                  key: `custom_${Date.now()}`,
                  nameFr: t('hr.settings.leaves.typeAdd'),
                  color: '#8B5CF6',
                  paid: true,
                  deductsBalance: true,
                  requiresApproval: true,
                  requiresDocument: false,
                },
              })
            }
          >
            {t('hr.settings.leaves.typeAdd')}
          </Button>
        </div>
        {typesPending ? (
          <SkeletonBar width="100%" className="!h-24" />
        ) : (leaveTypes ?? []).length === 0 ? (
          <EmptyState icon={CalendarDays} title={t('hr.leaves.emptyBalances')} />
        ) : (
          <DataTable
            columns={typeColumns}
            rows={leaveTypes ?? []}
            rowKey={(r) => r.id}
          />
        )}
      </HrSettingsCard>

    </div>
  )
}

function HolidaysPanel() {
  const { t } = useI18n()
  const qc = useQueryClient()
  const { token, adapter, scope } = useHrSettingsQueries()
  const [year, setYear] = useState(2026)
  const holidaysKey = useMemo(
    () => (scope ? ([...queryKeys.hr.all(scope), 'holidays', year] as const) : null),
    [scope, year],
  )
  const { data, isPending } = useQuery({
    queryKey: holidaysKey ?? ['hr', 'holidays', 'idle'],
    queryFn: () => adapter.listPublicHolidays(year),
    enabled: Boolean(holidaysKey && token),
  })
  const [draftDate, setDraftDate] = useState(`${year}-01-01`)
  const [draftName, setDraftName] = useState('')
  const [draftKind, setDraftKind] = useState<HrPublicHolidayKind>('FIXED')

  const invalidate = () => {
    if (holidaysKey) void qc.invalidateQueries({ queryKey: holidaysKey })
  }

  const addMutation = useMutation({
    mutationFn: () =>
      adapter.upsertPublicHoliday(null, {
        date: draftDate,
        nameFr: draftName.trim(),
        kind: draftKind,
      }),
    onSuccess: () => {
      invalidate()
      setDraftName('')
      toast.success(t('hr.settings.saved'))
    },
    onError: () => toast.error(t('hr.settings.error')),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adapter.deletePublicHoliday(id),
    onSuccess: () => {
      invalidate()
      toast.success(t('hr.settings.holidays.deleted'))
    },
    onError: () => toast.error(t('hr.settings.error')),
  })

  const importMutation = useMutation({
    mutationFn: () => adapter.importPublicHolidaysNextYear(year),
    onSuccess: () => {
      setYear(year + 1)
      toast.success(t('hr.settings.holidays.imported'))
    },
    onError: () => toast.error(t('hr.settings.error')),
  })

  const columns = useMemo((): Array<DataTableColumn<HrPublicHoliday>> => {
    return [
      {
        id: 'date',
        header: t('hr.settings.holidays.date'),
        primary: true,
        cell: (row) => formatHrDate(row.date),
      },
      {
        id: 'name',
        header: t('hr.settings.holidays.name'),
        cell: (row) => row.nameFr,
      },
      {
        id: 'kind',
        header: t('hr.settings.holidays.kind'),
        cell: (row) => (
          <Badge variant="secondary">
            {t(`hr.settings.holidays.kind.${row.kind}` as MessageKey)}
          </Badge>
        ),
      },
      {
        id: 'actions',
        header: '',
        align: 'end',
        cell: (row) => (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-label={t('hr.settings.holidays.deleted')}
            onClick={() => deleteMutation.mutate(row.id)}
          >
            <Trash2 className="size-4" />
          </Button>
        ),
      },
    ]
  }, [t, deleteMutation])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="block">
          <span className={sx.label}>{t('hr.settings.holidays.year')}</span>
          <select
            className={cn(hrInputClass(), 'mt-1.5 w-32')}
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          >
            {[2025, 2026, 2027, 2028].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={importMutation.isPending}
          onClick={() => importMutation.mutate()}
        >
          {t('hr.settings.holidays.import')}
        </Button>
      </div>

      <HrSettingsCard title={t('hr.settings.holidays.add')}>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block">
            <span className={sx.label}>{t('hr.settings.holidays.date')}</span>
            <div className="mt-1.5">
              <DatePicker value={draftDate} onChange={(v) => setDraftDate(v || `${year}-01-01`)} />
            </div>
          </label>
          <label className="block sm:col-span-1">
            <span className={sx.label}>{t('hr.settings.holidays.name')}</span>
            <input
              className={cn(hrInputClass(), 'mt-1.5')}
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
            />
          </label>
          <label className="block">
            <span className={sx.label}>{t('hr.settings.holidays.kind')}</span>
            <select
              className={cn(hrInputClass(), 'mt-1.5')}
              value={draftKind}
              onChange={(e) => setDraftKind(e.target.value as HrPublicHolidayKind)}
            >
              <option value="FIXED">{t('hr.settings.holidays.kind.FIXED')}</option>
              <option value="RELIGIOUS">{t('hr.settings.holidays.kind.RELIGIOUS')}</option>
            </select>
          </label>
        </div>
        <div className="mt-3">
          <Button
            type="button"
            size="sm"
            disabled={!draftName.trim() || addMutation.isPending}
            onClick={() => addMutation.mutate()}
          >
            {t('hr.settings.holidays.add')}
          </Button>
        </div>
      </HrSettingsCard>

      {isPending ? (
        <SkeletonBar width="100%" className="!h-32" />
      ) : (data ?? []).length === 0 ? (
        <EmptyState icon={CalendarDays} title={t('hr.settings.holidays.empty')} />
      ) : (
        <DataTable columns={columns} rows={data ?? []} rowKey={(r) => r.id} />
      )}
    </div>
  )
}

function PrimesPanel() {
  const { t } = useI18n()
  const qc = useQueryClient()
  const { token, adapter, settingsKey } = useHrSettingsQueries()
  const { data: settings } = useQuery({
    queryKey: settingsKey ?? ['hr', 'settings', 'idle'],
    queryFn: () => adapter.getSettings(),
    enabled: Boolean(settingsKey && token),
  })
  const [enabled, setEnabled] = useState(false)
  useEffect(() => {
    if (settings) setEnabled(settings.taskPayEnabled)
  }, [settings])

  const saveMutation = useMutation({
    mutationFn: (v: boolean) => adapter.patchSettings({ taskPayEnabled: v }),
    onSuccess: (next) => {
      if (settingsKey) qc.setQueryData(settingsKey, next)
      setEnabled(next.taskPayEnabled)
      toast.success(t('hr.settings.saved'))
    },
    onError: () => toast.error(t('hr.settings.error')),
  })

  const primesDirty = Boolean(settings && enabled !== settings.taskPayEnabled)

  return (
    <div className="space-y-6">
      <SettingsDirtyBar
        dirty={primesDirty}
        saving={saveMutation.isPending}
        onCancel={() => settings && setEnabled(settings.taskPayEnabled)}
        onSave={() => saveMutation.mutate(enabled)}
      />
      <HrSettingsCard title={t('hr.settings.primesEnabled')}>
        <div className="flex items-center justify-between gap-4">
          <p className="text-body-sm text-content-secondary">{t('hr.settings.primesEnabledHint')}</p>
          <Switch
            size="sm"
            checked={enabled}
            onCheckedChange={setEnabled}
            aria-label={t('hr.settings.primesEnabled')}
          />
        </div>
      </HrSettingsCard>
      <HrVariablePrimesSection enabled={enabled} />
    </div>
  )
}

function AccessPanel() {
  const { t } = useI18n()
  const qc = useQueryClient()
  const { token, adapter, settingsKey } = useHrSettingsQueries()
  const { data: settings, isPending } = useQuery({
    queryKey: settingsKey ?? ['hr', 'settings', 'idle'],
    queryFn: () => adapter.getSettings(),
    enabled: Boolean(settingsKey && token),
  })
  const [roles, setRoles] = useState<HrAppAccessRole[]>([])
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (settings) {
      setRoles([...settings.payrollViewerRoles])
      setVisible(settings.payrollVisibleToAdmins)
    }
  }, [settings])

  const saveMutation = useMutation({
    mutationFn: () =>
      adapter.patchSettings({
        payrollViewerRoles: roles,
        payrollVisibleToAdmins: visible,
      }),
    onSuccess: (next) => {
      if (settingsKey) qc.setQueryData(settingsKey, next)
      toast.success(t('hr.settings.saved'))
    },
    onError: () => toast.error(t('hr.settings.error')),
  })

  if (isPending || !settings) {
    return <SkeletonBar width="100%" className="!h-24" />
  }

  const accessDirty = Boolean(
    settings &&
      (visible !== settings.payrollVisibleToAdmins ||
        JSON.stringify([...roles].sort()) !== JSON.stringify([...settings.payrollViewerRoles].sort())),
  )

  return (
    <div className="space-y-6">
      <SettingsDirtyBar
        dirty={accessDirty}
        saving={saveMutation.isPending}
        onCancel={() => {
          if (!settings) return
          setRoles([...settings.payrollViewerRoles])
          setVisible(settings.payrollVisibleToAdmins)
        }}
        onSave={() => saveMutation.mutate()}
      />
      <HrSettingsCard title={t('hr.settings.access.roles')}>
        <p className={sx.help}>{t('hr.settings.access.rolesHint')}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {ACCESS_ROLES.map((role) => {
            const on = roles.includes(role)
            return (
              <button
                key={role}
                type="button"
                onClick={() =>
                  setRoles((prev) =>
                    on ? prev.filter((r) => r !== role) : [...prev, role],
                  )
                }
                className={cn(
                  'rounded-lg border px-3 py-2 text-body-sm',
                  on
                    ? 'border-primary bg-primary/10 text-content'
                    : 'border-surface-border text-content-secondary',
                )}
              >
                {role}
              </button>
            )
          })}
        </div>
      </HrSettingsCard>
      <HrSettingsCard title={t('hr.settings.payrollVisible')}>
        <div className="flex items-center justify-between gap-4">
          <p className="text-body-sm text-content-secondary">
            {t('hr.settings.access.payrollVisibleHint')}
          </p>
          <Switch
            size="sm"
            checked={visible}
            onCheckedChange={setVisible}
            aria-label={t('hr.settings.payrollVisible')}
          />
        </div>
      </HrSettingsCard>
    </div>
  )
}
