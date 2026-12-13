import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Coins, Plus, Wallet } from 'lucide-react'
import {
  Button,
  EmptyState,
  IndexTable as DataTable,
  SkeletonTable,
  toast,
  type DataTableColumn,
} from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { ModalBody, ModalFooter, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { formatAppDateShort } from '@/lib/date-format'
import { getHrAdapter } from '@/lib/hr-adapter'
import {
  HR_EVENT_OPTIONS,
  hrEventKey,
  millimesToLabel,
  parseMillimesInput,
} from '@/lib/hr-format'
import type {
  HrEmployee,
  HrTaskEarning,
  HrTaskEarningStatus,
  HrTaskPayEventType,
  HrTaskPayRule,
  UpsertHrTaskPayRuleInput,
} from '@/lib/hr-types'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'

import {
  HrField,
  HrPageChrome,
  HrPhasePlaceholder,
  HrSection,
  HrStatusPill,
  hrInputClass,
} from '@/pages/hr/hr-ui'

function formatMoney(
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
  millimes: number,
) {
  return t('hr.money', { amount: millimesToLabel(millimes) })
}

function earningStatusKey(status: HrTaskEarningStatus): MessageKey {
  return `hr.earning.${status}` as MessageKey
}

type RuleDraft = {
  name: string
  eventType: HrTaskPayEventType
  amountInput: string
  roleLabel: string
  employeeId: string
}

function emptyRuleDraft(): RuleDraft {
  return {
    name: '',
    eventType: HR_EVENT_OPTIONS[0] ?? 'ORDER_CONFIRMED',
    amountInput: '',
    roleLabel: '',
    employeeId: '',
  }
}

function ruleFromRow(row: HrTaskPayRule): RuleDraft {
  return {
    name: row.name,
    eventType: row.eventType,
    amountInput: millimesToLabel(row.amountMillimes),
    roleLabel: row.roleLabel ?? '',
    employeeId: row.employeeId ?? '',
  }
}

function ruleDraftToInput(d: RuleDraft, active: boolean): UpsertHrTaskPayRuleInput | null {
  const amountMillimes = parseMillimesInput(d.amountInput)
  if (!d.name.trim() || amountMillimes == null) return null
  return {
    name: d.name.trim(),
    eventType: d.eventType,
    amountMillimes,
    roleLabel: d.roleLabel.trim() || null,
    employeeId: d.employeeId.trim() || null,
    active,
  }
}

function EarningStatusBadge({ status }: { status: HrTaskEarningStatus }) {
  const { t } = useI18n()
  const tone =
    status === 'PAID'
      ? 'bg-success-soft text-success-strong'
      : status === 'VOID'
        ? 'bg-surface-secondary text-content-secondary'
        : status === 'INCLUDED'
          ? 'bg-primary/10 text-primary'
          : 'bg-caution-soft text-caution-strong'
  return (
    <span className={cn('inline-flex h-5 items-center rounded-full px-2 text-label-sm font-medium', tone)}>
      {t(earningStatusKey(status))}
    </span>
  )
}

export function HrPayrollPage() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t } = useI18n()
  const adapter = useMemo(() => getHrAdapter(token), [token])

  const rulesKey = useMemo(
    () => (scope ? ([...queryKeys.hr.all(scope), 'taskPayRules'] as const) : null),
    [scope],
  )
  const earningsKey = useMemo(
    () => (scope ? ([...queryKeys.hr.all(scope), 'taskEarnings'] as const) : null),
    [scope],
  )
  const employeesKey = useMemo(
    () => (scope ? ([...queryKeys.hr.all(scope), 'employees'] as const) : null),
    [scope],
  )

  const rulesQuery = useQuery({
    queryKey: rulesKey ?? ['hr', 'taskPayRules', 'idle'],
    queryFn: () => adapter.listTaskPayRules(),
    enabled: Boolean(rulesKey && token),
  })
  const earningsQuery = useQuery({
    queryKey: earningsKey ?? ['hr', 'taskEarnings', 'idle'],
    queryFn: () => adapter.listTaskEarnings(),
    enabled: Boolean(earningsKey && token),
  })
  const employeesQuery = useQuery({
    queryKey: employeesKey ?? ['hr', 'employees', 'idle'],
    queryFn: () => adapter.listEmployees(),
    enabled: Boolean(employeesKey && token),
  })

  const [sheetOpen, setSheetOpen] = useState(false)
  const [editing, setEditing] = useState<HrTaskPayRule | null>(null)
  const [draft, setDraft] = useState<RuleDraft>(emptyRuleDraft)

  const invalidateRules = () => {
    if (rulesKey) void qc.invalidateQueries({ queryKey: rulesKey })
  }

  const upsertMutation = useMutation({
    mutationFn: async () => {
      const body = ruleDraftToInput(draft, editing?.active ?? true)
      if (!body) throw new Error(t('hr.payroll.error'))
      return adapter.upsertTaskPayRule(editing?.id ?? null, body)
    },
    onSuccess: () => {
      invalidateRules()
      setSheetOpen(false)
      setEditing(null)
      toast.success(t('hr.payroll.saved'))
    },
    onError: () => toast.error(t('hr.payroll.error')),
  })

  const toggleRuleMutation = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => adapter.setTaskPayRuleActive(id, active),
    onSuccess: () => {
      invalidateRules()
      toast.success(t('hr.payroll.saved'))
    },
    onError: () => toast.error(t('hr.payroll.error')),
  })

  const employees = employeesQuery.data ?? []

  function ruleScopeLabel(row: HrTaskPayRule) {
    if (row.employeeName) return row.employeeName
    if (row.roleLabel) return row.roleLabel
    return t('hr.payroll.ruleScopeAll')
  }

  const ruleColumns = useMemo((): Array<DataTableColumn<HrTaskPayRule>> => {
    return [
      {
        id: 'name',
        header: t('hr.payroll.ruleName'),
        primary: true,
        cell: (row) => row.name,
      },
      {
        id: 'event',
        header: t('hr.payroll.ruleEvent'),
        cell: (row) => t(hrEventKey(row.eventType)),
      },
      {
        id: 'amount',
        header: t('hr.payroll.ruleAmount'),
        align: 'end',
        cell: (row) => (
          <span className="tabular-nums">{formatMoney(t, row.amountMillimes)}</span>
        ),
      },
      {
        id: 'scope',
        header: t('hr.payroll.ruleRole'),
        cell: (row) => ruleScopeLabel(row),
      },
      {
        id: 'active',
        header: t('hr.leaves.status'),
        cell: (row) => (
          <HrStatusPill
            active={row.active}
            activeLabel={t('hr.payroll.active')}
            inactiveLabel={t('hr.payroll.inactive')}
          />
        ),
      },
      {
        id: 'actions',
        header: '',
        align: 'end',
        cell: (row) => (
          <div className="flex flex-wrap justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                setEditing(row)
                setDraft(ruleFromRow(row))
                setSheetOpen(true)
              }}
            >
              {t('hr.employees.edit')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={row.active ? 'secondary' : 'primary'}
              disabled={toggleRuleMutation.isPending}
              onClick={() => toggleRuleMutation.mutate({ id: row.id, active: !row.active })}
            >
              {row.active ? t('hr.payroll.deactivate') : t('hr.payroll.activate')}
            </Button>
          </div>
        ),
      },
    ]
  }, [t, toggleRuleMutation.isPending])

  const earningColumns = useMemo((): Array<DataTableColumn<HrTaskEarning>> => {
    return [
      {
        id: 'employee',
        header: t('hr.leaves.employee'),
        primary: true,
        cell: (row) => row.employeeName,
      },
      {
        id: 'event',
        header: t('hr.payroll.ruleEvent'),
        cell: (row) => t(hrEventKey(row.eventType)),
      },
      {
        id: 'amount',
        header: t('hr.payroll.ruleAmount'),
        align: 'end',
        cell: (row) => (
          <span className="tabular-nums">{formatMoney(t, row.amountMillimes)}</span>
        ),
      },
      {
        id: 'order',
        header: t('hr.payroll.earningOrder'),
        cell: (row) => row.orderLabel ?? '—',
      },
      {
        id: 'at',
        header: t('hr.payroll.earningAt'),
        cell: (row) => formatAppDateShort(row.earnedAt),
      },
      {
        id: 'status',
        header: t('hr.payroll.earningStatus'),
        cell: (row) => <EarningStatusBadge status={row.status} />,
      },
    ]
  }, [t])

  const rules = rulesQuery.data
  const earnings = earningsQuery.data

  function openAddRule() {
    setEditing(null)
    setDraft(emptyRuleDraft())
    setSheetOpen(true)
  }

  return (
    <HrPageChrome title={t('hr.payroll.title')} subtitle={t('hr.payroll.subtitle')}>
      <HrPhasePlaceholder
        phaseLabel={t('hr.payroll.phase')}
        title={t('hr.payroll.placeholderTitle')}
        body={t('hr.payroll.placeholderBody')}
      />

      <HrSection title={t('hr.payroll.taskPay')} description={t('hr.payroll.taskPayHint')}>
        <div className="space-y-6">
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-body-md font-medium text-content">{t('hr.payroll.rules')}</h3>
              <Button type="button" size="sm" onClick={openAddRule}>
                <Plus className="size-3.5" aria-hidden />
                {t('hr.payroll.addRule')}
              </Button>
            </div>
            {rulesQuery.isPending && !rules ? (
              <SkeletonTable rows={5} columns={6} />
            ) : (rules?.length ?? 0) === 0 ? (
              <EmptyState icon={Coins} title={t('hr.payroll.emptyRules')} className="border-0 bg-transparent p-0 shadow-none" />
            ) : (
              <DataTable columns={ruleColumns} rows={rules ?? []} rowKey={(row) => row.id} />
            )}
          </div>

          <div>
            <h3 className="mb-3 text-body-md font-medium text-content">{t('hr.payroll.earnings')}</h3>
            {earningsQuery.isPending && !earnings ? (
              <SkeletonTable rows={6} columns={6} />
            ) : (earnings?.length ?? 0) === 0 ? (
              <EmptyState
                icon={Wallet}
                title={t('hr.payroll.emptyEarnings')}
                className="border-0 bg-transparent p-0 shadow-none"
              />
            ) : (
              <DataTable columns={earningColumns} rows={earnings ?? []} rowKey={(row) => row.id} />
            )}
          </div>
        </div>
      </HrSection>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent showCloseButton={false} className="w-full gap-0 overflow-hidden p-0 sm:max-w-md">
          <ModalHeader
            title={editing ? t('hr.payroll.editRule') : t('hr.payroll.addRule')}
            onClose={() => setSheetOpen(false)}
          />
          <ModalBody className="space-y-4">
            <HrField label={t('hr.payroll.ruleName')}>
              <input
                className={hrInputClass()}
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
              />
            </HrField>
            <HrField label={t('hr.payroll.ruleEvent')}>
              <select
                className={hrInputClass()}
                value={draft.eventType}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, eventType: e.target.value as HrTaskPayEventType }))
                }
              >
                {HR_EVENT_OPTIONS.map((ev) => (
                  <option key={ev} value={ev}>
                    {t(hrEventKey(ev))}
                  </option>
                ))}
              </select>
            </HrField>
            <HrField label={t('hr.payroll.ruleAmount')}>
              <input
                className={hrInputClass()}
                inputMode="decimal"
                value={draft.amountInput}
                onChange={(e) => setDraft((d) => ({ ...d, amountInput: e.target.value }))}
              />
            </HrField>
            <HrField label={t('hr.payroll.ruleRole')}>
              <input
                className={hrInputClass()}
                value={draft.roleLabel}
                onChange={(e) => setDraft((d) => ({ ...d, roleLabel: e.target.value }))}
              />
            </HrField>
            <HrField label={t('hr.payroll.ruleEmployee')}>
              <select
                className={hrInputClass()}
                value={draft.employeeId}
                onChange={(e) => setDraft((d) => ({ ...d, employeeId: e.target.value }))}
              >
                <option value="">{t('hr.payroll.ruleScopeAll')}</option>
                {employees.map((e: HrEmployee) => (
                  <option key={e.id} value={e.id}>
                    {e.fullName}
                  </option>
                ))}
              </select>
            </HrField>
          </ModalBody>
          <ModalFooter
            cancelLabel={t('hr.payroll.cancel')}
            onCancel={() => setSheetOpen(false)}
            confirmLabel={t('hr.payroll.save')}
            confirmLoading={upsertMutation.isPending}
            confirmDisabled={!ruleDraftToInput(draft, true)}
            onConfirm={() => upsertMutation.mutate()}
          />
        </SheetContent>
      </Sheet>
    </HrPageChrome>
  )
}