import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, Plus } from 'lucide-react'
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
import { hrLeaveStatusKey } from '@/lib/hr-format'
import type { CreateHrLeaveRequestInput, HrLeaveBalance, HrLeaveRequest } from '@/lib/hr-types'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'

import { HrField, HrPageChrome, HrSection, hrInputClass } from '@/pages/hr/hr-ui'

const KNOWN_LEAVE_TYPE_KEYS = new Set(['annual', 'sick', 'unpaid'])

function leaveTypeLabel(t: (k: MessageKey) => string, key: string) {
  if (KNOWN_LEAVE_TYPE_KEYS.has(key)) return t(`hr.leave.type.${key}` as MessageKey)
  return key
}

type RequestDraft = {
  employeeId: string
  leaveTypeId: string
  startDate: string
  endDate: string
  days: string
  reason: string
}

function emptyRequestDraft(employeeId = '', leaveTypeId = ''): RequestDraft {
  return {
    employeeId,
    leaveTypeId,
    startDate: '',
    endDate: '',
    days: '1',
    reason: '',
  }
}

function requestDraftToInput(d: RequestDraft): CreateHrLeaveRequestInput | null {
  const days = Number(d.days)
  if (!d.employeeId || !d.leaveTypeId || !d.startDate || !d.endDate || !Number.isFinite(days) || days <= 0) {
    return null
  }
  return {
    employeeId: d.employeeId,
    leaveTypeId: d.leaveTypeId,
    startDate: d.startDate,
    endDate: d.endDate,
    days,
    reason: d.reason.trim() || null,
  }
}

function LeaveStatusBadge({ status }: { status: HrLeaveRequest['status'] }) {
  const { t } = useI18n()
  const tone =
    status === 'APPROVED'
      ? 'bg-success-soft text-success-strong'
      : status === 'REJECTED'
        ? 'bg-critical-soft text-critical-strong'
        : status === 'PENDING'
          ? 'bg-caution-soft text-caution-strong'
          : 'bg-surface-secondary text-content-secondary'
  return (
    <span className={cn('inline-flex h-5 items-center rounded-full px-2 text-label-sm font-medium', tone)}>
      {t(hrLeaveStatusKey(status))}
    </span>
  )
}

export function HrLeavesPage() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t } = useI18n()
  const adapter = useMemo(() => getHrAdapter(token), [token])

  const balancesKey = useMemo(
    () => (scope ? ([...queryKeys.hr.all(scope), 'leaveBalances'] as const) : null),
    [scope],
  )
  const requestsKey = useMemo(
    () => (scope ? ([...queryKeys.hr.all(scope), 'leaveRequests'] as const) : null),
    [scope],
  )
  const typesKey = useMemo(
    () => (scope ? ([...queryKeys.hr.all(scope), 'leaveTypes'] as const) : null),
    [scope],
  )
  const employeesKey = useMemo(
    () => (scope ? ([...queryKeys.hr.all(scope), 'employees'] as const) : null),
    [scope],
  )

  const balancesQuery = useQuery({
    queryKey: balancesKey ?? ['hr', 'leaveBalances', 'idle'],
    queryFn: () => adapter.listLeaveBalances(),
    enabled: Boolean(balancesKey && token),
  })
  const requestsQuery = useQuery({
    queryKey: requestsKey ?? ['hr', 'leaveRequests', 'idle'],
    queryFn: () => adapter.listLeaveRequests(),
    enabled: Boolean(requestsKey && token),
  })
  const typesQuery = useQuery({
    queryKey: typesKey ?? ['hr', 'leaveTypes', 'idle'],
    queryFn: () => adapter.listLeaveTypes(),
    enabled: Boolean(typesKey && token),
  })
  const employeesQuery = useQuery({
    queryKey: employeesKey ?? ['hr', 'employees', 'idle'],
    queryFn: () => adapter.listEmployees(),
    enabled: Boolean(employeesKey && token),
  })

  const [sheetOpen, setSheetOpen] = useState(false)
  const [draft, setDraft] = useState<RequestDraft>(() => emptyRequestDraft())

  const invalidate = () => {
    if (balancesKey) void qc.invalidateQueries({ queryKey: balancesKey })
    if (requestsKey) void qc.invalidateQueries({ queryKey: requestsKey })
  }

  const createMutation = useMutation({
    mutationFn: async () => {
      const body = requestDraftToInput(draft)
      if (!body) throw new Error(t('hr.leaves.error'))
      return adapter.createLeaveRequest(body)
    },
    onSuccess: () => {
      invalidate()
      setSheetOpen(false)
      toast.success(t('hr.leaves.saved'))
    },
    onError: () => toast.error(t('hr.leaves.error')),
  })

  const decideMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'APPROVED' | 'REJECTED' }) =>
      adapter.decideLeaveRequest(id, status),
    onSuccess: () => {
      invalidate()
      toast.success(t('hr.leaves.decided'))
    },
    onError: () => toast.error(t('hr.leaves.error')),
  })

  const balanceColumns = useMemo((): Array<DataTableColumn<HrLeaveBalance>> => {
    return [
      {
        id: 'employee',
        header: t('hr.leaves.employee'),
        primary: true,
        cell: (row) => row.employeeName,
      },
      {
        id: 'type',
        header: t('hr.leaves.type'),
        cell: (row) => leaveTypeLabel(t, row.leaveTypeKey),
      },
      {
        id: 'entitled',
        header: t('hr.leaves.entitled'),
        align: 'end',
        cell: (row) => <span className="tabular-nums">{row.entitledDays}</span>,
      },
      {
        id: 'used',
        header: t('hr.leaves.used'),
        align: 'end',
        cell: (row) => <span className="tabular-nums">{row.usedDays}</span>,
      },
      {
        id: 'remaining',
        header: t('hr.leaves.remaining'),
        align: 'end',
        cell: (row) => <span className="tabular-nums font-medium">{row.remainingDays}</span>,
      },
    ]
  }, [t])

  const requestColumns = useMemo((): Array<DataTableColumn<HrLeaveRequest>> => {
    return [
      {
        id: 'employee',
        header: t('hr.leaves.employee'),
        primary: true,
        cell: (row) => row.employeeName,
      },
      {
        id: 'type',
        header: t('hr.leaves.type'),
        cell: (row) => leaveTypeLabel(t, row.leaveTypeKey),
      },
      {
        id: 'from',
        header: t('hr.leaves.from'),
        cell: (row) => formatAppDateShort(row.startDate),
      },
      {
        id: 'to',
        header: t('hr.leaves.to'),
        cell: (row) => formatAppDateShort(row.endDate),
      },
      {
        id: 'days',
        header: t('hr.leaves.days'),
        align: 'end',
        cell: (row) => <span className="tabular-nums">{row.days}</span>,
      },
      {
        id: 'status',
        header: t('hr.leaves.status'),
        cell: (row) => <LeaveStatusBadge status={row.status} />,
      },
      {
        id: 'actions',
        header: '',
        align: 'end',
        cell: (row) =>
          row.status === 'PENDING' ? (
            <div className="flex flex-wrap justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
              <Button
                type="button"
                size="sm"
                disabled={decideMutation.isPending}
                onClick={() => decideMutation.mutate({ id: row.id, status: 'APPROVED' })}
              >
                {t('hr.leaves.approve')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={decideMutation.isPending}
                onClick={() => decideMutation.mutate({ id: row.id, status: 'REJECTED' })}
              >
                {t('hr.leaves.reject')}
              </Button>
            </div>
          ) : null,
      },
    ]
  }, [t, decideMutation.isPending])

  const employees = employeesQuery.data ?? []
  const leaveTypes = typesQuery.data ?? []
  const balances = balancesQuery.data
  const requests = requestsQuery.data

  function openNewRequest() {
    const firstEmployee = employees.find((e) => e.active)?.id ?? employees[0]?.id ?? ''
    const firstType = leaveTypes[0]?.id ?? ''
    setDraft(emptyRequestDraft(firstEmployee, firstType))
    setSheetOpen(true)
  }

  return (
    <HrPageChrome
      title={t('hr.leaves.title')}
      subtitle={t('hr.leaves.subtitle')}
      actions={
        <Button type="button" size="sm" onClick={openNewRequest} disabled={employees.length === 0}>
          <Plus className="size-3.5" aria-hidden />
          {t('hr.leaves.new')}
        </Button>
      }
    >
      <HrSection title={t('hr.leaves.balances')}>
        {balancesQuery.isPending && !balances ? (
          <SkeletonTable rows={6} columns={5} />
        ) : (balances?.length ?? 0) === 0 ? (
          <EmptyState icon={CalendarDays} title={t('hr.leaves.emptyBalances')} className="border-0 bg-transparent p-0 shadow-none" />
        ) : (
          <DataTable columns={balanceColumns} rows={balances ?? []} rowKey={(row) => row.id} />
        )}
      </HrSection>

      <HrSection title={t('hr.leaves.requests')}>
        {requestsQuery.isPending && !requests ? (
          <SkeletonTable rows={6} columns={7} />
        ) : (requests?.length ?? 0) === 0 ? (
          <EmptyState icon={CalendarDays} title={t('hr.leaves.emptyRequests')} className="border-0 bg-transparent p-0 shadow-none" />
        ) : (
          <DataTable columns={requestColumns} rows={requests ?? []} rowKey={(row) => row.id} />
        )}
      </HrSection>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent showCloseButton={false} className="w-full gap-0 overflow-hidden p-0 sm:max-w-md">
          <ModalHeader title={t('hr.leaves.new')} onClose={() => setSheetOpen(false)} />
          <ModalBody className="space-y-4">
            <HrField label={t('hr.leaves.employee')}>
              <select
                className={hrInputClass()}
                value={draft.employeeId}
                onChange={(e) => setDraft((d) => ({ ...d, employeeId: e.target.value }))}
              >
                <option value="">{t('hr.leaves.employee')}</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.fullName}
                  </option>
                ))}
              </select>
            </HrField>
            <HrField label={t('hr.leaves.type')}>
              <select
                className={hrInputClass()}
                value={draft.leaveTypeId}
                onChange={(e) => setDraft((d) => ({ ...d, leaveTypeId: e.target.value }))}
              >
                <option value="">{t('hr.leaves.type')}</option>
                {leaveTypes.map((lt) => (
                  <option key={lt.id} value={lt.id}>
                    {leaveTypeLabel(t, lt.key)}
                  </option>
                ))}
              </select>
            </HrField>
            <div className="grid grid-cols-2 gap-3">
              <HrField label={t('hr.leaves.from')}>
                <input
                  className={hrInputClass()}
                  type="date"
                  value={draft.startDate}
                  onChange={(e) => setDraft((d) => ({ ...d, startDate: e.target.value }))}
                />
              </HrField>
              <HrField label={t('hr.leaves.to')}>
                <input
                  className={hrInputClass()}
                  type="date"
                  value={draft.endDate}
                  onChange={(e) => setDraft((d) => ({ ...d, endDate: e.target.value }))}
                />
              </HrField>
            </div>
            <HrField label={t('hr.leaves.days')}>
              <input
                className={hrInputClass()}
                type="number"
                min={0.5}
                step={0.5}
                value={draft.days}
                onChange={(e) => setDraft((d) => ({ ...d, days: e.target.value }))}
              />
            </HrField>
            <HrField label={t('hr.leaves.reason')}>
              <textarea
                className={`${hrInputClass()} min-h-[4.5rem] resize-y py-2`}
                rows={3}
                value={draft.reason}
                onChange={(e) => setDraft((d) => ({ ...d, reason: e.target.value }))}
              />
            </HrField>
          </ModalBody>
          <ModalFooter
            cancelLabel={t('hr.leaves.cancel')}
            onCancel={() => setSheetOpen(false)}
            confirmLabel={t('hr.leaves.save')}
            confirmLoading={createMutation.isPending}
            confirmDisabled={!requestDraftToInput(draft)}
            onConfirm={() => createMutation.mutate()}
          />
        </SheetContent>
      </Sheet>
    </HrPageChrome>
  )
}