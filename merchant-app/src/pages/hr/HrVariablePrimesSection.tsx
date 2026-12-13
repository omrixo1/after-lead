import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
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
import { getHrAdapter } from '@/lib/hr-adapter'
import {
  HR_EVENT_OPTIONS,
  hrEventKey,
  millimesToLabel,
  parseMillimesInput,
} from '@/lib/hr-format'
import type {
  HrEmployee,
  HrTaskPayEventType,
  HrTaskPayRule,
  UpsertHrTaskPayRuleInput,
} from '@/lib/hr-types'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'

import { HrField, HrSection, HrStatusPill, hrInputClass } from '@/pages/hr/hr-ui'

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

/** Paramètres RH › Primes variables (rules CRUD). */
export function HrVariablePrimesSection({ enabled }: { enabled: boolean }) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t } = useI18n()
  const adapter = useMemo(() => getHrAdapter(token), [token])
  const [draft, setDraft] = useState<RuleDraft | null>(null)
  const [editId, setEditId] = useState<string | null>(null)

  const rulesKey = useMemo(
    () => (scope ? queryKeys.hr.taskPayRules(scope) : null),
    [scope],
  )
  const employeesKey = useMemo(
    () => (scope ? queryKeys.hr.employees(scope) : null),
    [scope],
  )

  const { data: rules, isPending } = useQuery({
    queryKey: rulesKey ?? ['hr', 'taskPayRules', 'idle'],
    queryFn: () => adapter.listTaskPayRules(),
    enabled: Boolean(rulesKey && token && enabled),
  })
  const { data: employees } = useQuery({
    queryKey: employeesKey ?? ['hr', 'employees', 'idle'],
    queryFn: () => adapter.listEmployees(),
    enabled: Boolean(employeesKey && token && enabled),
  })

  const saveMutation = useMutation({
    mutationFn: (input: UpsertHrTaskPayRuleInput) => adapter.upsertTaskPayRule(editId, input),
    onSuccess: () => {
      if (rulesKey) void qc.invalidateQueries({ queryKey: rulesKey })
      setDraft(null)
      setEditId(null)
      toast.success(t('hr.primes.saved'))
    },
    onError: () => toast.error(t('hr.primes.error')),
  })
  const toggleMutation = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      adapter.setTaskPayRuleActive(id, active),
    onSuccess: () => {
      if (rulesKey) void qc.invalidateQueries({ queryKey: rulesKey })
      toast.success(t('hr.primes.saved'))
    },
    onError: () => toast.error(t('hr.primes.error')),
  })

  const columns = useMemo<DataTableColumn<HrTaskPayRule>[]>(
    () => [
      { id: 'name', header: t('hr.primes.ruleName'), cell: (r) => r.name },
      {
        id: 'event',
        header: t('hr.primes.ruleEvent'),
        cell: (r) => t(hrEventKey(r.eventType)),
      },
      {
        id: 'amount',
        header: t('hr.primes.ruleAmount'),
        align: 'end',
        cell: (r) => (
          <span className="tabular-nums">
            {t('hr.money', { amount: millimesToLabel(r.amountMillimes) })}
          </span>
        ),
      },
      {
        id: 'scope',
        header: t('hr.primes.ruleScope'),
        cell: (r) =>
          r.employeeName ||
          r.roleLabel ||
          t('hr.primes.ruleScopeAll'),
      },
      {
        id: 'active',
        header: t('hr.primes.active'),
        cell: (r) => (
          <HrStatusPill
            active={r.active}
            activeLabel={t('hr.primes.active')}
            inactiveLabel={t('hr.primes.inactive')}
          />
        ),
      },
      {
        id: 'actions',
        header: '',
        cell: (r) => (
          <div className="flex gap-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={(e) => {
                e.stopPropagation()
                setEditId(r.id)
                setDraft(ruleFromRow(r))
              }}
            >
              {t('hr.primes.editRule')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={toggleMutation.isPending}
              onClick={(e) => {
                e.stopPropagation()
                toggleMutation.mutate({ id: r.id, active: !r.active })
              }}
            >
              {r.active ? t('hr.primes.deactivate') : t('hr.primes.activate')}
            </Button>
          </div>
        ),
      },
    ],
    [t, toggleMutation],
  )

  if (!enabled) {
    return (
      <HrSection title={t('hr.primes.title')} description={t('hr.primes.hintOff')}>
        <p className="text-body-sm text-content-secondary">{t('hr.primes.enableFirst')}</p>
      </HrSection>
    )
  }

  return (
    <>
      <HrSection
        title={t('hr.primes.title')}
        description={t('hr.primes.hint')}
        action={
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setEditId(null)
              setDraft(emptyRuleDraft())
            }}
          >
            <Plus className="size-3.5" aria-hidden />
            {t('hr.primes.addRule')}
          </Button>
        }
      >
        {isPending && !rules ? (
          <SkeletonTable rows={4} columns={5} />
        ) : !rules?.length ? (
          <EmptyState icon={Plus} title={t('hr.primes.emptyRules')} />
        ) : (
          <DataTable
            rows={rules}
            columns={columns}
            rowKey={(r) => r.id}
            pageSize={24}
            aria-label={t('hr.primes.title')}
          />
        )}
      </HrSection>

      <Sheet
        open={draft != null}
        onOpenChange={(next) => {
          if (!next) {
            setDraft(null)
            setEditId(null)
          }
        }}
      >
        <SheetContent showCloseButton={false} className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
          <ModalHeader
            title={editId ? t('hr.primes.editRule') : t('hr.primes.addRule')}
            onClose={() => {
              setDraft(null)
              setEditId(null)
            }}
          />
          {draft ? (
            <>
              <ModalBody className="space-y-3">
                <HrField label={t('hr.primes.ruleName')}>
                  <input
                    className={hrInputClass()}
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                </HrField>
                <HrField label={t('hr.primes.ruleEvent')}>
                  <select
                    className={hrInputClass()}
                    value={draft.eventType}
                    onChange={(e) =>
                      setDraft({ ...draft, eventType: e.target.value as HrTaskPayEventType })
                    }
                  >
                    {HR_EVENT_OPTIONS.map((ev) => (
                      <option key={ev} value={ev}>
                        {t(hrEventKey(ev))}
                      </option>
                    ))}
                  </select>
                </HrField>
                <HrField label={t('hr.primes.ruleAmount')}>
                  <input
                    className={cn(hrInputClass(), 'tabular-nums')}
                    value={draft.amountInput}
                    onChange={(e) => setDraft({ ...draft, amountInput: e.target.value })}
                  />
                </HrField>
                <HrField label={t('hr.primes.ruleRole')}>
                  <input
                    className={hrInputClass()}
                    value={draft.roleLabel}
                    onChange={(e) => setDraft({ ...draft, roleLabel: e.target.value })}
                  />
                </HrField>
                <HrField label={t('hr.primes.ruleEmployee')}>
                  <select
                    className={hrInputClass()}
                    value={draft.employeeId}
                    onChange={(e) => setDraft({ ...draft, employeeId: e.target.value })}
                  >
                    <option value="">{t('hr.primes.ruleScopeAll')}</option>
                    {(employees as HrEmployee[] | undefined)?.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.fullName}
                      </option>
                    ))}
                  </select>
                </HrField>
              </ModalBody>
              <ModalFooter
                cancelLabel={t('hr.primes.cancel')}
                onCancel={() => {
                  setDraft(null)
                  setEditId(null)
                }}
                confirmLabel={t('hr.primes.save')}
                confirmLoading={saveMutation.isPending}
                onConfirm={() => {
                  const input = ruleDraftToInput(draft, true)
                  if (!input) {
                    toast.error(t('hr.primes.error'))
                    return
                  }
                  saveMutation.mutate(input)
                }}
              />
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  )
}
