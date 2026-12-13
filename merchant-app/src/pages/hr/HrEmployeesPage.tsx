import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Users } from 'lucide-react'
import {
  AnimatedTabs,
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
import { formatAppDateShort } from '@/lib/date-format'
import {
  HR_CONTRACT_OPTIONS,
  HR_JOB_PRESETS,
  hrContractKey,
  hrEventKey,
  millimesToLabel,
  parseMillimesInput,
} from '@/lib/hr-format'
import type { HrContractType, HrEmployee, UpsertHrEmployeeInput } from '@/lib/hr-types'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'

import {
  HrField,
  HrPageChrome,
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

type EmployeeDraft = {
  fullName: string
  email: string
  phone: string
  jobTitle: string
  roleLabel: string
  contractType: HrContractType
  startDate: string
  endDate: string
  salaryInput: string
  notes: string
}

function emptyDraft(): EmployeeDraft {
  return {
    fullName: '',
    email: '',
    phone: '',
    jobTitle: HR_JOB_PRESETS[0] ?? '',
    roleLabel: '',
    contractType: 'CDI',
    startDate: '',
    endDate: '',
    salaryInput: '',
    notes: '',
  }
}

function draftFromEmployee(e: HrEmployee): EmployeeDraft {
  return {
    fullName: e.fullName,
    email: e.email ?? '',
    phone: e.phone ?? '',
    jobTitle: e.jobTitle,
    roleLabel: e.roleLabel ?? '',
    contractType: e.contractType,
    startDate: e.startDate.slice(0, 10),
    endDate: e.endDate ? e.endDate.slice(0, 10) : '',
    salaryInput: millimesToLabel(e.baseSalaryMillimes),
    notes: e.notes ?? '',
  }
}

function draftToInput(d: EmployeeDraft, active: boolean): UpsertHrEmployeeInput | null {
  const baseSalaryMillimes = parseMillimesInput(d.salaryInput)
  if (!d.fullName.trim() || !d.jobTitle.trim() || !d.startDate || baseSalaryMillimes == null) return null
  return {
    fullName: d.fullName.trim(),
    email: d.email.trim() || null,
    phone: d.phone.trim() || null,
    jobTitle: d.jobTitle.trim(),
    roleLabel: d.roleLabel.trim() || null,
    contractType: d.contractType,
    startDate: d.startDate,
    endDate: d.endDate.trim() || null,
    baseSalaryMillimes,
    active,
    notes: d.notes.trim() || null,
  }
}

export function HrEmployeesPage() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t } = useI18n()
  const adapter = useMemo(() => getHrAdapter(token), [token])

  const employeesKey = useMemo(
    () => (scope ? ([...queryKeys.hr.all(scope), 'employees'] as const) : null),
    [scope],
  )

  const { data, isPending } = useQuery({
    queryKey: employeesKey ?? ['hr', 'employees', 'idle'],
    queryFn: () => adapter.listEmployees(),
    enabled: Boolean(employeesKey && token),
  })

  const [sheetOpen, setSheetOpen] = useState(false)
  const [editing, setEditing] = useState<HrEmployee | null>(null)
  const [draft, setDraft] = useState<EmployeeDraft>(emptyDraft)
  const [sheetTab, setSheetTab] = useState<'profile' | 'paie'>('profile')
  const [primesOpen, setPrimesOpen] = useState(true)

  const earningsKey = useMemo(
    () =>
      scope && editing
        ? queryKeys.hr.taskEarnings(scope, editing.id)
        : null,
    [scope, editing],
  )
  const { data: earnings } = useQuery({
    queryKey: earningsKey ?? ['hr', 'taskEarnings', 'idle'],
    queryFn: () => adapter.listTaskEarnings(editing!.id),
    enabled: Boolean(earningsKey && token && sheetOpen && sheetTab === 'paie' && editing),
  })

  const monthPrimes = useMemo(() => {
    if (!earnings) return []
    const now = new Date()
    const y = now.getFullYear()
    const m = now.getMonth()
    return earnings.filter((e) => {
      const d = new Date(e.earnedAt)
      return d.getFullYear() === y && d.getMonth() === m && e.status !== 'VOID'
    })
  }, [earnings])

  const monthPrimesTotal = monthPrimes.reduce((s, e) => s + e.amountMillimes, 0)

  const invalidate = () => {
    if (employeesKey) void qc.invalidateQueries({ queryKey: employeesKey })
  }

  const upsertMutation = useMutation({
    mutationFn: async () => {
      const body = draftToInput(draft, editing?.active ?? true)
      if (!body) throw new Error(t('hr.employees.error'))
      return adapter.upsertEmployee(editing?.id ?? null, body)
    },
    onSuccess: () => {
      invalidate()
      setSheetOpen(false)
      setEditing(null)
      toast.success(t('hr.employees.saved'))
    },
    onError: () => toast.error(t('hr.employees.error')),
  })

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => adapter.setEmployeeActive(id, active),
    onSuccess: () => {
      invalidate()
      toast.success(t('hr.employees.saved'))
    },
    onError: () => toast.error(t('hr.employees.error')),
  })

  function openAdd() {
    setEditing(null)
    setDraft(emptyDraft())
    setSheetTab('profile')
    setSheetOpen(true)
  }

  function openEdit(row: HrEmployee) {
    setEditing(row)
    setDraft(draftFromEmployee(row))
    setSheetTab('profile')
    setSheetOpen(true)
  }

  const columns = useMemo((): Array<DataTableColumn<HrEmployee>> => {
    return [
      {
        id: 'name',
        header: t('hr.employees.name'),
        primary: true,
        hasSubtitle: true,
        cell: (row) => (
          <div className="min-w-0">
            <div className="font-medium text-content">{row.fullName}</div>
            <div className="truncate text-body-sm text-content-secondary">{row.email ?? '—'}</div>
          </div>
        ),
      },
      {
        id: 'job',
        header: t('hr.employees.job'),
        hasSubtitle: true,
        cell: (row) => (
          <div className="min-w-0">
            <div className="text-content">{row.jobTitle}</div>
            <div className="truncate text-body-sm text-content-secondary">
              {row.roleLabel ?? t('hr.employees.roleDefault')}
            </div>
          </div>
        ),
      },
      {
        id: 'contract',
        header: t('hr.employees.contract'),
        cell: (row) => (
          <span className="inline-flex h-5 items-center rounded-full bg-surface-secondary px-2 text-label-sm font-medium text-content-secondary">
            {t(hrContractKey(row.contractType))}
          </span>
        ),
      },
      {
        id: 'salary',
        header: t('hr.employees.salary'),
        align: 'end',
        cell: (row) => (
          <span className="tabular-nums text-content">{formatMoney(t, row.baseSalaryMillimes)}</span>
        ),
      },
      {
        id: 'status',
        header: t('hr.leaves.status'),
        cell: (row) => (
          <HrStatusPill
            active={row.active}
            activeLabel={t('hr.employees.active')}
            inactiveLabel={t('hr.employees.inactive')}
          />
        ),
      },
      {
        id: 'actions',
        header: '',
        align: 'end',
        cell: (row) => (
          <div className="flex flex-wrap justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
            <Button type="button" size="sm" variant="secondary" onClick={() => openEdit(row)}>
              {t('hr.employees.edit')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={row.active ? 'secondary' : 'primary'}
              disabled={toggleActiveMutation.isPending}
              onClick={() => toggleActiveMutation.mutate({ id: row.id, active: !row.active })}
            >
              {row.active ? t('hr.employees.deactivate') : t('hr.employees.activate')}
            </Button>
          </div>
        ),
      },
    ]
  }, [t, toggleActiveMutation.isPending])

  const employees = data ?? []
  const showSkeleton = isPending && !data

  return (
    <HrPageChrome
      title={t('hr.employees.title')}
      subtitle={t('hr.employees.subtitle')}
      actions={
        <Button type="button" size="sm" onClick={openAdd}>
          <Plus className="size-3.5" aria-hidden />
          {t('hr.employees.add')}
        </Button>
      }
    >
      <HrSection>
        {showSkeleton ? (
          <SkeletonTable rows={8} columns={6} />
        ) : employees.length === 0 ? (
          <EmptyState icon={Users} title={t('hr.employees.empty')} className="border-0 bg-transparent p-0 shadow-none" />
        ) : (
          <DataTable columns={columns} rows={employees} rowKey={(row) => row.id} />
        )}
      </HrSection>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent showCloseButton={false} className="w-full gap-0 overflow-hidden p-0 sm:max-w-md">
          <ModalHeader
            title={editing ? t('hr.employees.edit') : t('hr.employees.add')}
            onClose={() => setSheetOpen(false)}
          />
          {editing ? (
            <div className="border-b border-surface-border px-4">
              <AnimatedTabs
                variant="underline"
                ariaLabel={t('hr.employees.edit')}
                value={sheetTab}
                onChange={(id) => setSheetTab(id as 'profile' | 'paie')}
                items={[
                  { id: 'profile', label: t('hr.employees.tab.profile') },
                  { id: 'paie', label: t('hr.employees.tab.paie') },
                ]}
              />
            </div>
          ) : null}
          {sheetTab === 'profile' || !editing ? (
            <>
              <ModalBody className="space-y-4">
                <HrField label={t('hr.employees.name')}>
                  <input
                    className={hrInputClass()}
                    value={draft.fullName}
                    onChange={(e) => setDraft((d) => ({ ...d, fullName: e.target.value }))}
                  />
                </HrField>
                <HrField label={t('hr.employees.email')}>
                  <input
                    className={hrInputClass()}
                    type="email"
                    value={draft.email}
                    onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))}
                  />
                </HrField>
                <HrField label={t('hr.employees.phone')}>
                  <input
                    className={hrInputClass()}
                    value={draft.phone}
                    onChange={(e) => setDraft((d) => ({ ...d, phone: e.target.value }))}
                  />
                </HrField>
                <HrField label={t('hr.employees.job')}>
                  <input
                    className={hrInputClass()}
                    list="hr-job-presets"
                    value={draft.jobTitle}
                    onChange={(e) => setDraft((d) => ({ ...d, jobTitle: e.target.value }))}
                  />
                  <datalist id="hr-job-presets">
                    {HR_JOB_PRESETS.map((p) => (
                      <option key={p} value={p} />
                    ))}
                  </datalist>
                </HrField>
                <HrField label={t('hr.employees.role')}>
                  <input
                    className={hrInputClass()}
                    value={draft.roleLabel}
                    onChange={(e) => setDraft((d) => ({ ...d, roleLabel: e.target.value }))}
                  />
                </HrField>
                <HrField label={t('hr.employees.contract')}>
                  <select
                    className={hrInputClass()}
                    value={draft.contractType}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, contractType: e.target.value as HrContractType }))
                    }
                  >
                    {HR_CONTRACT_OPTIONS.map((c) => (
                      <option key={c} value={c}>
                        {t(hrContractKey(c))}
                      </option>
                    ))}
                  </select>
                </HrField>
                <div className="grid grid-cols-2 gap-3">
                  <HrField label={t('hr.employees.startDate')}>
                    <input
                      className={hrInputClass()}
                      type="date"
                      value={draft.startDate}
                      onChange={(e) => setDraft((d) => ({ ...d, startDate: e.target.value }))}
                    />
                  </HrField>
                  <HrField label={t('hr.employees.endDate')}>
                    <input
                      className={hrInputClass()}
                      type="date"
                      value={draft.endDate}
                      onChange={(e) => setDraft((d) => ({ ...d, endDate: e.target.value }))}
                    />
                  </HrField>
                </div>
                <HrField label={t('hr.employees.salary')}>
                  <input
                    className={hrInputClass()}
                    inputMode="decimal"
                    value={draft.salaryInput}
                    onChange={(e) => setDraft((d) => ({ ...d, salaryInput: e.target.value }))}
                  />
                </HrField>
                <HrField label={t('hr.employees.notes')}>
                  <textarea
                    className={cnTextarea()}
                    rows={3}
                    value={draft.notes}
                    onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
                  />
                </HrField>
              </ModalBody>
              <ModalFooter
                cancelLabel={t('hr.employees.cancel')}
                onCancel={() => setSheetOpen(false)}
                confirmLabel={t('hr.employees.save')}
                confirmLoading={upsertMutation.isPending}
                confirmDisabled={!draftToInput(draft, true)}
                onConfirm={() => upsertMutation.mutate()}
              />
            </>
          ) : (
            <ModalBody className="space-y-3">
              <button
                type="button"
                className="flex w-full items-center justify-between rounded-lg border border-surface-border px-3 py-2 text-start"
                onClick={() => setPrimesOpen((v) => !v)}
              >
                <span className="text-body-sm font-medium text-content">
                  {t('hr.employees.primesMonth')}
                </span>
                <span className="tabular-nums text-body-sm text-content">
                  {formatMoney(t, monthPrimesTotal)}
                </span>
              </button>
              {primesOpen ? (
                monthPrimes.length === 0 ? (
                  <p className="text-body-sm text-content-secondary">{t('hr.employees.primesEmpty')}</p>
                ) : (
                  <ul className="divide-y divide-surface-border rounded-lg border border-surface-border">
                    {monthPrimes.map((e) => (
                      <li
                        key={e.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-body-sm"
                      >
                        <span className="min-w-0 truncate text-content-secondary">
                          {t(hrEventKey(e.eventType))}
                          {e.orderLabel ? ` · ${e.orderLabel}` : ''}
                          {' · '}
                          {formatAppDateShort(e.earnedAt)}
                        </span>
                        <span className="shrink-0 tabular-nums text-content">
                          {formatMoney(t, e.amountMillimes)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )
              ) : null}
            </ModalBody>
          )}
        </SheetContent>
      </Sheet>
    </HrPageChrome>
  )
}

function cnTextarea() {
  return `${hrInputClass()} min-h-[4.5rem] resize-y py-2`
}