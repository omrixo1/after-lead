import { useMemo, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import {
  AnimatedTabs,
  Avatar,
  Button,
  EmptyState,
  IndexTable as DataTable,
  SkeletonBar,
  SkeletonTable,
  StatusBadge,
  toast,
  type DataTableColumn,
} from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { DateRangePicker } from '@/components/ui/date-picker'
import { ModalBody, ModalFooter, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { formatHrDate } from '@/lib/hr-format'
import { getHrAdapter } from '@/lib/hr-adapter'
import { hrLeaveStatusKey } from '@/lib/hr-format'
import type {
  CreateHrLeaveRequestInput,
  HrEmployee,
  HrLeaveBalance,
  HrLeaveRequest,
  HrLeaveType,
  HrPublicHoliday,
} from '@/lib/hr-types'
import {
  adjustHrWorkingDaysForHalfDays,
  countHrWorkingDays,
  formatHrYmd,
  parseHrYmd,
} from '@/lib/hr-working-days'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'

import { HrField, HrPageChrome, hrInputClass } from '@/pages/hr/hr-ui'

const KNOWN_LEAVE_TYPE_KEYS = new Set(['annual', 'sick', 'unpaid'])

function leaveTypeLabel(t: (k: MessageKey) => string, key: string) {
  if (KNOWN_LEAVE_TYPE_KEYS.has(key)) return t(`hr.leave.type.${key}` as MessageKey)
  return key
}

function todayYmd() {
  const d = new Date()
  return formatHrYmd(
    new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())),
  )
}

function ymdInRange(ymd: string, start: string, end: string) {
  return ymd >= start && ymd <= end
}

function monthYmd(year: number, monthIndex: number) {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`
}

function daysInMonthYmds(year: number, monthIndex: number): string[] {
  const last = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
  const out: string[] = []
  for (let d = 1; d <= last; d += 1) {
    out.push(
      formatHrYmd(new Date(Date.UTC(year, monthIndex, d))),
    )
  }
  return out
}

function shiftMonth(period: string, delta: number): string {
  const [y, m] = period.split('-').map(Number)
  const d = new Date(Date.UTC(y, (m ?? 1) - 1 + delta, 1))
  return monthYmd(d.getUTCFullYear(), d.getUTCMonth())
}

type RequestDraft = {
  employeeId: string
  leaveTypeId: string
  startDate: string
  endDate: string
  startHalfDay: boolean
  endHalfDay: boolean
  reason: string
}

function emptyRequestDraft(employeeId = '', leaveTypeId = ''): RequestDraft {
  return {
    employeeId,
    leaveTypeId,
    startDate: '',
    endDate: '',
    startHalfDay: false,
    endHalfDay: false,
    reason: '',
  }
}

function requestDraftToInput(
  d: RequestDraft,
  days: number,
): CreateHrLeaveRequestInput | null {
  if (!d.employeeId || !d.leaveTypeId || !d.startDate || !d.endDate || days <= 0) return null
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
      ? ('success' as const)
      : status === 'REJECTED'
        ? ('critical' as const)
        : status === 'PENDING'
          ? ('caution' as const)
          : ('neutral' as const)
  return (
    <StatusBadge tone={tone} muted={status === 'CANCELLED'}>
      {t(hrLeaveStatusKey(status))}
    </StatusBadge>
  )
}

function leaveColorForRequest(
  req: HrLeaveRequest,
  types: HrLeaveType[],
): string {
  return types.find((lt) => lt.id === req.leaveTypeId)?.color ?? '#94a3b8'
}

function LeaveTeamCalendar({
  periodMonth,
  onPeriodChange,
  employees,
  requests,
  holidays,
  types,
  today,
}: {
  periodMonth: string
  onPeriodChange: (next: string) => void
  employees: HrEmployee[]
  requests: HrLeaveRequest[]
  holidays: HrPublicHoliday[]
  types: HrLeaveType[]
  today: string
}) {
  const { t, locale } = useI18n()
  const [y, m] = periodMonth.split('-').map(Number)
  const monthIndex = (m ?? 1) - 1
  const dayYmds = daysInMonthYmds(y, monthIndex)
  const holidaySet = useMemo(() => new Set(holidays.map((h) => h.date)), [holidays])
  const monthLabel = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en' : 'fr-TN',
    { month: 'long', year: 'numeric' },
  ).format(new Date(Date.UTC(y, monthIndex, 1)))

  const activeEmployees = employees.filter((e) => e.active && e.status !== 'LEFT')
  const calendarRequests = requests.filter(
    (r) => r.status === 'APPROVED' || r.status === 'PENDING',
  )

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-body-md font-medium text-content">{t('hr.leaves.calendar')}</h2>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label={t('hr.leaves.prevMonth')}
            onClick={() => onPeriodChange(shiftMonth(periodMonth, -1))}
          >
            <ChevronLeft className="size-4" aria-hidden />
          </Button>
          <span className="min-w-[10rem] text-center text-body-sm font-medium text-content">
            {monthLabel}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label={t('hr.leaves.nextMonth')}
            onClick={() => onPeriodChange(shiftMonth(periodMonth, 1))}
          >
            <ChevronRight className="size-4" aria-hidden />
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-surface-border bg-surface-2">
        <div
          className="grid min-w-[640px] text-label-sm"
          style={{
            gridTemplateColumns: `minmax(8rem, 11rem) repeat(${dayYmds.length}, minmax(1.25rem, 1fr))`,
          }}
        >
          <div className="sticky start-0 z-10 border-b border-e border-surface-border bg-surface-2 px-2 py-2 text-content-secondary" />
          {dayYmds.map((ymd) => {
            const d = parseHrYmd(ymd).getUTCDate()
            const isToday = ymd === today
            return (
              <div
                key={ymd}
                className={cn(
                  'border-b border-surface-border px-0.5 py-2 text-center tabular-nums text-content-secondary',
                  isToday && 'bg-primary/5 font-semibold text-primary',
                  holidaySet.has(ymd) && 'bg-neutral-100/80 dark:bg-neutral-900/50',
                )}
              >
                {d}
              </div>
            )
          })}

          {activeEmployees.map((emp) => (
            <LeaveCalendarEmployeeRow
              key={emp.id}
              employee={emp}
              dayYmds={dayYmds}
              today={today}
              holidaySet={holidaySet}
              requests={calendarRequests.filter((r) => r.employeeId === emp.id)}
              types={types}
              leaveColorForRequest={leaveColorForRequest}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

function LeaveCalendarEmployeeRow({
  employee,
  dayYmds,
  today,
  holidaySet,
  requests,
  types,
  leaveColorForRequest: colorFor,
}: {
  employee: HrEmployee
  dayYmds: string[]
  today: string
  holidaySet: Set<string>
  requests: HrLeaveRequest[]
  types: HrLeaveType[]
  leaveColorForRequest: (req: HrLeaveRequest, types: HrLeaveType[]) => string
}) {
  const { t } = useI18n()

  return (
    <>
      <div className="sticky start-0 z-10 flex items-center gap-2 border-b border-e border-surface-border bg-surface-2 px-2 py-1.5">
        <Avatar name={employee.fullName} src={employee.photoUrl} size="sm" />
        <span className="min-w-0 truncate text-body-sm text-content" title={employee.fullName}>
          {employee.fullName}
        </span>
      </div>
      {dayYmds.map((ymd) => {
        const req = requests.find((r) => ymdInRange(ymd, r.startDate, r.endDate))
        const isToday = ymd === today
        const holiday = holidaySet.has(ymd)
        const color = req ? colorFor(req, types) : undefined
        const pending = req?.status === 'PENDING'
        return (
          <div
            key={`${employee.id}-${ymd}`}
            className={cn(
              'relative min-h-[2rem] border-b border-surface-border',
              holiday && 'bg-neutral-100/60 dark:bg-neutral-900/40',
              isToday && 'ring-1 ring-inset ring-primary/40',
            )}
            title={
              holiday
                ? t('hr.leaves.publicHoliday')
                : req
                  ? `${leaveTypeLabel(t, req.leaveTypeKey)} · ${formatHrDate(req.startDate)} – ${formatHrDate(req.endDate)}`
                  : undefined
            }
          >
            {req ? (
              <span
                className={cn(
                  'absolute inset-x-0.5 top-1/2 block h-1.5 -translate-y-1/2 rounded-full',
                  pending && 'opacity-55',
                )}
                style={{ backgroundColor: color }}
              />
            ) : null}
          </div>
        )
      })}
    </>
  )
}

function PendingLeaveCard({
  row,
  types,
  onApprove,
  onReject,
  refusing,
  rejectNote,
  onRejectNoteChange,
  onStartReject,
  onCancelReject,
  busy,
}: {
  row: HrLeaveRequest
  types: HrLeaveType[]
  onApprove: () => void
  onReject: () => void
  refusing: boolean
  rejectNote: string
  onRejectNoteChange: (v: string) => void
  onStartReject: () => void
  onCancelReject: () => void
  busy: boolean
}) {
  const { t } = useI18n()
  const lt = types.find((x) => x.id === row.leaveTypeId)
  return (
    <li className="rounded-lg border border-surface-border bg-surface-1 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium text-content">{row.employeeName}</p>
          <p className="mt-0.5 text-body-sm text-content-secondary">
            <span
              className="me-1.5 inline-block size-2 rounded-full align-middle"
              style={{ backgroundColor: lt?.color ?? '#94a3b8' }}
              aria-hidden
            />
            {leaveTypeLabel(t, row.leaveTypeKey)}
            {' · '}
            {formatHrDate(row.startDate)} → {formatHrDate(row.endDate)}
            {' · '}
            <span className="tabular-nums">{row.days}</span> {t('hr.leaves.days')}
          </p>
          {row.reason ? (
            <p className="mt-1 text-body-sm text-content-secondary">{row.reason}</p>
          ) : null}
        </div>
        {!refusing ? (
          <div className="flex shrink-0 gap-1.5">
            <Button type="button" size="sm" disabled={busy} onClick={onApprove}>
              {t('hr.leaves.approve')}
            </Button>
            <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={onStartReject}>
              {t('hr.leaves.reject')}
            </Button>
          </div>
        ) : null}
      </div>
      {refusing ? (
        <div className="mt-3 space-y-2 border-t border-surface-border pt-3">
          <HrField label={t('hr.leaves.rejectReason')}>
            <textarea
              className={`${hrInputClass()} min-h-[3.5rem] resize-y py-2`}
              rows={2}
              value={rejectNote}
              onChange={(e) => onRejectNoteChange(e.target.value)}
            />
          </HrField>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onCancelReject}>
              {t('hr.leaves.cancel')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy || !rejectNote.trim()}
              onClick={onReject}
            >
              {t('hr.leaves.rejectConfirm')}
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  )
}

export function HrLeavesPage() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t } = useI18n()
  const adapter = useMemo(() => getHrAdapter(token), [token])
  const today = todayYmd()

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
  const paramsKey = useMemo(
    () => (scope ? ([...queryKeys.hr.all(scope), 'payrollParams'] as const) : null),
    [scope],
  )

  const balancesQuery = useQuery({
    queryKey: balancesKey ?? ['hr', 'leaveBalances', 'idle'],
    queryFn: () => adapter.listLeaveBalances(),
    enabled: Boolean(balancesKey && token),
    placeholderData: keepPreviousData,
  })
  const requestsQuery = useQuery({
    queryKey: requestsKey ?? ['hr', 'leaveRequests', 'idle'],
    queryFn: () => adapter.listLeaveRequests(),
    enabled: Boolean(requestsKey && token),
    placeholderData: keepPreviousData,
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
  const paramsQuery = useQuery({
    queryKey: paramsKey ?? ['hr', 'payrollParams', 'idle'],
    queryFn: () => adapter.listPayrollParameterSets(),
    enabled: Boolean(paramsKey && token),
  })

  const [viewMode, setViewMode] = useState<'month' | 'list'>('month')
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const [y, m] = today.split('-')
    return `${y}-${m}`
  })
  const calendarYear = Number(calendarMonth.split('-')[0])

  const holidaysQuery = useQuery({
    queryKey: scope
      ? ([...queryKeys.hr.all(scope), 'publicHolidays', calendarYear] as const)
      : ['hr', 'holidays', 'idle'],
    queryFn: () => adapter.listPublicHolidays(calendarYear),
    enabled: Boolean(scope && token),
    placeholderData: keepPreviousData,
  })

  const [sheetOpen, setSheetOpen] = useState(false)
  const [draft, setDraft] = useState<RequestDraft>(() => emptyRequestDraft())
  const [refusingId, setRefusingId] = useState<string | null>(null)
  const [rejectNote, setRejectNote] = useState('')

  const invalidate = () => {
    if (balancesKey) void qc.invalidateQueries({ queryKey: balancesKey })
    if (requestsKey) void qc.invalidateQueries({ queryKey: requestsKey })
  }

  const workingDays = paramsQuery.data?.[0]?.workingDays ?? ['mon', 'tue', 'wed', 'thu', 'fri', 'sat']
  const holidayYmds = useMemo(
    () => (holidaysQuery.data ?? []).map((h) => h.date),
    [holidaysQuery.data],
  )

  const computedDays = useMemo(() => {
    if (!draft.startDate || !draft.endDate) return 0
    const full = countHrWorkingDays(draft.startDate, draft.endDate, workingDays, holidayYmds)
    return adjustHrWorkingDaysForHalfDays(full, {
      startHalfDay: draft.startHalfDay,
      endHalfDay: draft.endHalfDay,
    })
  }, [draft.startDate, draft.endDate, draft.startHalfDay, draft.endHalfDay, workingDays, holidayYmds])

  const selectedLeaveType = (typesQuery.data ?? []).find((lt) => lt.id === draft.leaveTypeId)
  const balanceAfter = useMemo(() => {
    if (!selectedLeaveType?.deductsBalance || !draft.employeeId) return null
    const bal = (balancesQuery.data ?? []).find(
      (b) => b.employeeId === draft.employeeId && b.leaveTypeId === draft.leaveTypeId,
    )
    if (!bal) return null
    return Math.round((bal.remainingDays - computedDays) * 100) / 100
  }, [
    selectedLeaveType?.deductsBalance,
    draft.employeeId,
    draft.leaveTypeId,
    balancesQuery.data,
    computedDays,
  ])

  const createMutation = useMutation({
    mutationFn: async () => {
      const body = requestDraftToInput(draft, computedDays)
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
    mutationFn: ({
      id,
      status,
      note,
    }: {
      id: string
      status: 'APPROVED' | 'REJECTED'
      note?: string
    }) => adapter.decideLeaveRequest(id, status, note),
    onSuccess: () => {
      invalidate()
      setRefusingId(null)
      setRejectNote('')
      toast.success(t('hr.leaves.decided'))
    },
    onError: () => toast.error(t('hr.leaves.error')),
  })

  const employees = employeesQuery.data ?? []
  const leaveTypes = typesQuery.data ?? []
  const balances = balancesQuery.data
  const requests = requestsQuery.data ?? []

  const employeeById = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees])

  const absentToday = useMemo(() => {
    const seen = new Set<string>()
    const out: HrEmployee[] = []
    for (const r of requests) {
      if (r.status !== 'APPROVED' || !ymdInRange(today, r.startDate, r.endDate)) continue
      if (seen.has(r.employeeId)) continue
      seen.add(r.employeeId)
      const emp = employeeById.get(r.employeeId)
      if (emp) out.push(emp)
    }
    return out
  }, [requests, today, employeeById])

  const pendingRequests = useMemo(
    () => requests.filter((r) => r.status === 'PENDING'),
    [requests],
  )

  const balanceColumns = useMemo((): Array<DataTableColumn<HrLeaveBalance>> => {
    return [
      {
        id: 'employee',
        header: t('hr.leaves.employee'),
        primary: true,
        cell: (row) => {
          const emp = employeeById.get(row.employeeId)
          return (
            <div className="flex min-w-0 items-center gap-2">
              <Avatar
                name={row.employeeName}
                src={emp?.photoUrl ?? null}
                size="sm"
              />
              <span className="truncate font-medium">{row.employeeName}</span>
            </div>
          )
        },
      },
      {
        id: 'type',
        header: t('hr.leaves.type'),
        cell: (row) => leaveTypeLabel(t, row.leaveTypeKey),
      },
      {
        id: 'entitled',
        header: t('hr.leaves.acquired'),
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
        cell: (row) => {
          const pct =
            row.entitledDays > 0
              ? Math.min(100, Math.round((row.usedDays / row.entitledDays) * 100))
              : 0
          return (
            <div className="flex min-w-[5.5rem] flex-col items-end gap-1">
              <span className="tabular-nums font-medium">{row.remainingDays}</span>
              <span className="h-1 w-full overflow-hidden rounded-full bg-surface-secondary">
                <span
                  className="block h-full rounded-full bg-primary/70"
                  style={{ width: `${pct}%` }}
                />
              </span>
            </div>
          )
        },
      },
    ]
  }, [t, employeeById])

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
        cell: (row) => formatHrDate(row.startDate),
      },
      {
        id: 'to',
        header: t('hr.leaves.to'),
        cell: (row) => formatHrDate(row.endDate),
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
    ]
  }, [t])

  function openNewRequest() {
    const firstEmployee = employees.find((e) => e.active)?.id ?? employees[0]?.id ?? ''
    const firstType = leaveTypes[0]?.id ?? ''
    setDraft(emptyRequestDraft(firstEmployee, firstType))
    setSheetOpen(true)
  }

  const showBalancesSkeleton = balancesQuery.isPending && !balances
  const showRequestsSkeleton = requestsQuery.isPending && !requestsQuery.data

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
      <section className="space-y-2">
        <h2 className="text-body-md font-medium text-content">{t('hr.leaves.absentToday')}</h2>
        {absentToday.length === 0 ? (
          <p className="text-body-sm text-content-secondary">{t('hr.leaves.absentToday.empty')}</p>
        ) : (
          <div className="flex flex-wrap gap-3">
            {absentToday.map((emp) => (
              <div
                key={emp.id}
                className="flex items-center gap-2 rounded-full border border-surface-border bg-surface-2 py-1 pe-3 ps-1"
              >
                <Avatar name={emp.fullName} src={emp.photoUrl} size="sm" />
                <span className="text-body-sm font-medium text-content">{emp.fullName}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {pendingRequests.length > 0 ? (
        <section className="rounded-xl border border-caution/30 bg-caution/5 p-4 shadow-card">
          <h2 className="text-body-md font-semibold text-content">
            {t('hr.leaves.pendingTitle', { count: pendingRequests.length })}
          </h2>
          <ul className="mt-3 space-y-2">
            {pendingRequests.map((row) => (
              <PendingLeaveCard
                key={row.id}
                row={row}
                types={leaveTypes}
                busy={decideMutation.isPending}
                refusing={refusingId === row.id}
                rejectNote={rejectNote}
                onRejectNoteChange={setRejectNote}
                onStartReject={() => {
                  setRefusingId(row.id)
                  setRejectNote('')
                }}
                onCancelReject={() => {
                  setRefusingId(null)
                  setRejectNote('')
                }}
                onApprove={() => decideMutation.mutate({ id: row.id, status: 'APPROVED' })}
                onReject={() =>
                  decideMutation.mutate({
                    id: row.id,
                    status: 'REJECTED',
                    note: rejectNote.trim(),
                  })
                }
              />
            ))}
          </ul>
        </section>
      ) : null}

      <section className="space-y-3">
        <AnimatedTabs
          variant="underline"
          ariaLabel={t('hr.leaves.requests')}
          value={viewMode}
          onChange={(id) => setViewMode(id as 'month' | 'list')}
          items={[
            { id: 'month', label: t('hr.leaves.view.month') },
            { id: 'list', label: t('hr.leaves.view.list') },
          ]}
        />
        {viewMode === 'month' ? (
          showRequestsSkeleton ? (
            <SkeletonBar width="100%" className="!h-48" />
          ) : (
            <LeaveTeamCalendar
              periodMonth={calendarMonth}
              onPeriodChange={setCalendarMonth}
              employees={employees}
              requests={requests}
              holidays={holidaysQuery.data ?? []}
              types={leaveTypes}
              today={today}
            />
          )
        ) : (
          <div className="space-y-2">
            <h2 className="text-body-md font-medium text-content">{t('hr.leaves.listSection')}</h2>
            {showRequestsSkeleton ? (
              <SkeletonTable rows={6} columns={6} />
            ) : requests.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title={t('hr.leaves.emptyRequests')}
                className="border-0 bg-transparent p-0 shadow-none"
              />
            ) : (
              <div className="overflow-hidden rounded-xl border border-surface-border bg-surface-2">
                <DataTable columns={requestColumns} rows={requests} rowKey={(row) => row.id} />
              </div>
            )}
          </div>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-body-md font-medium text-content">{t('hr.leaves.balances')}</h2>
        {showBalancesSkeleton ? (
          <SkeletonTable rows={6} columns={5} />
        ) : (balances?.length ?? 0) === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title={t('hr.leaves.emptyBalances')}
            className="border-0 bg-transparent p-0 shadow-none"
          />
        ) : (
          <div className="overflow-hidden rounded-xl border border-surface-border bg-surface-2">
            <DataTable columns={balanceColumns} rows={balances ?? []} rowKey={(row) => row.id} />
          </div>
        )}
      </section>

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
            <HrField label={`${t('hr.leaves.from')} – ${t('hr.leaves.to')}`}>
              <DateRangePicker
                value={{ from: draft.startDate, to: draft.endDate }}
                onChange={(v) =>
                  setDraft((d) => ({
                    ...d,
                    startDate: v.from,
                    endDate: v.to,
                  }))
                }
              />
            </HrField>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex cursor-pointer items-center gap-2 text-body-sm text-content">
                <input
                  type="checkbox"
                  className="size-4 rounded border-surface-border"
                  checked={draft.startHalfDay}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, startHalfDay: e.target.checked }))
                  }
                />
                {t('hr.leaves.halfDayStart')}
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-body-sm text-content">
                <input
                  type="checkbox"
                  className="size-4 rounded border-surface-border"
                  checked={draft.endHalfDay}
                  onChange={(e) => setDraft((d) => ({ ...d, endHalfDay: e.target.checked }))}
                />
                {t('hr.leaves.halfDayEnd')}
              </label>
            </div>
            <div className="rounded-lg border border-surface-border bg-surface-1 px-3 py-2 text-body-sm">
              <p className="text-content-secondary">{t('hr.leaves.computedDays')}</p>
              <p className="tabular-nums text-heading-sm text-content">{computedDays || '—'}</p>
              {selectedLeaveType?.deductsBalance ? (
                <p className="mt-1 text-content-secondary">
                  {t('hr.leaves.balanceAfter')}:{' '}
                  <span className="font-medium tabular-nums text-content">
                    {balanceAfter != null ? balanceAfter : '—'}
                  </span>
                </p>
              ) : selectedLeaveType ? (
                <p className="mt-1 text-content-secondary">{t('hr.leaves.balanceAfter.na')}</p>
              ) : null}
            </div>
            {selectedLeaveType?.requiresDocument ? (
              <HrField label={t('hr.leaves.document')}>
                <Button type="button" variant="outline" size="sm" disabled className="w-full">
                  {t('hr.leaves.upload')}
                </Button>
                <p className="mt-1 text-label-sm text-content-secondary">
                  {t('hr.leaves.documentStub')}
                </p>
              </HrField>
            ) : null}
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
            confirmDisabled={!requestDraftToInput(draft, computedDays)}
            onConfirm={() => createMutation.mutate()}
          />
        </SheetContent>
      </Sheet>
    </HrPageChrome>
  )
}