import { useMemo, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MoreHorizontal, Plus, Search, Users } from 'lucide-react'
import {
  AnimatedTabs,
  Avatar,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  IndexTable as DataTable,
  SkeletonBar,
  SkeletonTable,
  toast,
  type DataTableColumn,
} from '@afterlead/ui'

import { canViewHrPayroll } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { KpiStrip } from '@/components/charts'
import { getHrAdapter } from '@/lib/hr-adapter'
import {
  formatHrDate,
  formatHrSeniority,
  hrContractShortKey,
  hrDaysUntil,
  millimesToLabel,
} from '@/lib/hr-format'
import type { HrContractType, HrEmployee, HrPayRegime } from '@/lib/hr-types'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { HrEmployeeDrawer } from '@/pages/hr/HrEmployeeDrawer'
import {
  HrMockBanner,
  HrPayRegimeBadge,
  HrStatusPill,
  hrInputClass,
} from '@/pages/hr/hr-ui'
import { PAGE_GUTTER_X } from '@/lib/page-layout'
import { HR_CONTRACT_OPTIONS } from '@/lib/hr-format'

type EmpTab = 'active' | 'onLeave' | 'left' | 'all'

function salaryCell(
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
  row: HrEmployee,
) {
  if (row.payRegime === 'PRESTATAIRE') {
    if (row.baseSalaryMillimes <= 0) return t('hr.employees.salaryFees')
    return (
      <span className="tabular-nums text-content">
        {millimesToLabel(row.baseSalaryMillimes)}{' '}
        <span className="text-content-secondary">{t('hr.currency')}</span>
      </span>
    )
  }
  if (row.baseSalaryMillimes <= 0) return t('hr.employees.salaryTask')
  return (
    <span className="tabular-nums text-content">
      {millimesToLabel(row.baseSalaryMillimes)}{' '}
      <span className="text-content-secondary">{t('hr.currency')}</span>
    </span>
  )
}

export function HrEmployeesPage() {
  const { token, user } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t } = useI18n()
  const adapter = useMemo(() => getHrAdapter(token), [token])
  const canMass = canViewHrPayroll(user)

  const employeesKey = useMemo(
    () => (scope ? ([...queryKeys.hr.all(scope), 'employees'] as const) : null),
    [scope],
  )

  const { data, isPending } = useQuery({
    queryKey: employeesKey ?? ['hr', 'employees', 'idle'],
    queryFn: () => adapter.listEmployees(),
    enabled: Boolean(employeesKey && token),
    placeholderData: keepPreviousData,
  })

  const [sheetOpen, setSheetOpen] = useState(false)
  const [mode, setMode] = useState<'view' | 'create'>('view')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [tab, setTab] = useState<EmpTab>('active')
  const [q, setQ] = useState('')
  const [contractFilter, setContractFilter] = useState<HrContractType | ''>('')
  const [regimeFilter, setRegimeFilter] = useState<HrPayRegime | ''>('')
  const [teamFilter, setTeamFilter] = useState('')

  const invalidate = () => {
    if (employeesKey) void qc.invalidateQueries({ queryKey: employeesKey })
  }

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      adapter.setEmployeeActive(id, active),
    onSuccess: () => {
      invalidate()
      toast.success(t('hr.employees.saved'))
    },
    onError: () => toast.error(t('hr.employees.error')),
  })

  const endContractMutation = useMutation({
    mutationFn: async (row: HrEmployee) => {
      const today = new Date()
      const ymd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
      return adapter.upsertEmployee(row.id, {
        firstName: row.firstName,
        lastName: row.lastName,
        email: row.email,
        phone: row.phone,
        jobTitle: row.jobTitle,
        contractType: row.contractType,
        payRegime: row.payRegime,
        paymentMode: row.paymentMode,
        startDate: row.startDate,
        endDate: ymd,
        baseSalaryMillimes: row.baseSalaryMillimes,
        status: 'LEFT',
        active: false,
        leftAt: ymd,
      })
    },
    onSuccess: () => {
      invalidate()
      toast.success(t('hr.employees.saved'))
    },
    onError: () => toast.error(t('hr.employees.error')),
  })

  function openAdd() {
    setMode('create')
    setSelectedId(null)
    setSheetOpen(true)
  }

  function openEdit(row: HrEmployee) {
    setMode('view')
    setSelectedId(row.id)
    setSheetOpen(true)
  }

  const employees = data ?? []

  const counts = useMemo(() => {
    let active = 0
    let onLeave = 0
    let left = 0
    for (const e of employees) {
      if (e.status === 'LEFT' || !e.active) left += 1
      else if (e.status === 'ON_LEAVE') onLeave += 1
      else active += 1
    }
    return { active, onLeave, left, all: employees.length }
  }, [employees])

  const teamOptions = useMemo(() => {
    const set = new Set<string>()
    for (const e of employees) {
      if (e.teamLabel) set.add(e.teamLabel)
      if (e.warehouseLabel) set.add(e.warehouseLabel)
    }
    return [...set].sort()
  }, [employees])

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return employees.filter((e) => {
      if (tab === 'active') {
        if (!e.active || e.status === 'LEFT' || e.status === 'ON_LEAVE') return false
      } else if (tab === 'onLeave') {
        if (e.status !== 'ON_LEAVE') return false
      } else if (tab === 'left') {
        if (!(e.status === 'LEFT' || !e.active)) return false
      }
      if (contractFilter && e.contractType !== contractFilter) return false
      if (regimeFilter && e.payRegime !== regimeFilter) return false
      if (teamFilter) {
        if (e.teamLabel !== teamFilter && e.warehouseLabel !== teamFilter) return false
      }
      if (!needle) return true
      const hay = `${e.fullName} ${e.jobTitle} ${e.phone ?? ''} ${e.email ?? ''}`.toLowerCase()
      return hay.includes(needle)
    })
  }, [employees, tab, q, contractFilter, regimeFilter, teamFilter])

  const kpiItems = useMemo(() => {
    const activeCount = employees.filter((e) => e.active && e.status !== 'LEFT').length
    const onLeaveToday = employees.filter((e) => e.status === 'ON_LEAVE').length
    const mass = employees
      .filter((e) => e.active && e.status !== 'LEFT' && e.payRegime === 'SALARIE')
      .reduce((s, e) => s + e.baseSalaryMillimes, 0)
    const ending = employees.filter((e) => {
      if (e.contractType !== 'CDD' && e.contractType !== 'CIVP' && e.contractType !== 'KARAMA') {
        return false
      }
      const days = hrDaysUntil(e.endDate)
      return days != null && days >= 0 && days <= 30
    }).length
    return [
      { key: 'active', label: t('hr.employees.kpi.active'), value: String(activeCount) },
      { key: 'onLeave', label: t('hr.employees.kpi.onLeave'), value: String(onLeaveToday) },
      {
        key: 'mass',
        label: t('hr.employees.kpi.mass'),
        value: canMass ? `${millimesToLabel(mass)} ${t('hr.currency')}` : '—',
      },
      { key: 'ending', label: t('hr.employees.kpi.ending'), value: String(ending) },
    ]
  }, [employees, t, canMass])

  const columns = useMemo((): Array<DataTableColumn<HrEmployee>> => {
    return [
      {
        id: 'name',
        header: t('hr.employees.name'),
        primary: true,
        hasSubtitle: true,
        secondary: false,
        cell: (row) => (
          <div className="flex min-w-0 items-center gap-2.5">
            <Avatar name={row.fullName} src={row.photoUrl} size="sm" />
            <div className="min-w-0">
              <div className="font-medium text-content">{row.fullName}</div>
              <div className="truncate text-body-sm text-content-secondary">
                {row.email ?? '—'}
              </div>
            </div>
          </div>
        ),
      },
      {
        id: 'job',
        header: t('hr.employees.job'),
        secondary: false,
        cell: (row) => <span className="text-content">{row.jobTitle}</span>,
      },
      {
        id: 'contract',
        header: t('hr.employees.contract'),
        secondary: false,
        cell: (row) => {
          const days = hrDaysUntil(row.endDate)
          const showEnd =
            row.contractType === 'CDD' && days != null && days >= 0 && days <= 30
          return (
            <div className="flex flex-wrap items-center gap-1">
              <span className="inline-flex h-5 items-center rounded-full bg-surface-secondary px-2 text-label-sm font-medium text-content-secondary">
                {t(hrContractShortKey(row.contractType))}
              </span>
              {row.payRegime !== 'SALARIE' ? <HrPayRegimeBadge regime={row.payRegime} /> : null}
              {showEnd ? (
                <span className="inline-flex h-5 items-center rounded-full bg-amber-100 px-2 text-label-sm font-medium text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
                  {t('hr.employees.endChip', { date: formatHrDate(row.endDate) })}
                </span>
              ) : null}
            </div>
          )
        },
      },
      {
        id: 'seniority',
        header: t('hr.employees.seniority'),
        secondary: false,
        cell: (row) => (
          <span className="text-body-sm text-content-secondary">
            {formatHrSeniority(t, row.seniorityDate ?? row.startDate)}
          </span>
        ),
      },
      {
        id: 'salary',
        header: t('hr.employees.salary'),
        align: 'end',
        secondary: false,
        cell: (row) => salaryCell(t, row),
      },
      {
        id: 'status',
        header: t('hr.leaves.status'),
        secondary: false,
        cell: (row) => (
          <HrStatusPill
            active={row.active && row.status !== 'LEFT'}
            activeLabel={t(`hr.employees.status.${row.status}` as MessageKey)}
            inactiveLabel={t('hr.employees.status.LEFT')}
          />
        ),
      },
      {
        id: 'actions',
        header: '',
        align: 'end',
        secondary: false,
        cell: (row) => (
          <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" size="sm" variant="ghost" aria-label={t('hr.employees.rowMenu')}>
                  <MoreHorizontal className="size-4" aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem onSelect={() => openEdit(row)}>
                  {t('hr.employees.edit')}
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={toggleActiveMutation.isPending}
                  onSelect={() =>
                    toggleActiveMutation.mutate({ id: row.id, active: !row.active })
                  }
                >
                  {row.active ? t('hr.employees.deactivate') : t('hr.employees.activate')}
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={endContractMutation.isPending || row.status === 'LEFT'}
                  onSelect={() => endContractMutation.mutate(row)}
                >
                  {t('hr.employees.endContract')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ),
      },
    ]
  }, [t, toggleActiveMutation.isPending, endContractMutation.isPending])

  const selected = selectedId ? employees.find((e) => e.id === selectedId) ?? null : null
  const showSkeleton = isPending && !data
  const hasFilters = Boolean(q || contractFilter || regimeFilter || teamFilter)

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-surface-1">
      <HrMockBanner />
      <div className={cn('shrink-0 space-y-3 pb-3 pt-4', PAGE_GUTTER_X)}>
        <div
          data-skeleton-block="header"
          className="flex flex-wrap items-start justify-between gap-3"
        >
          <div className="min-w-0">
            <h1 className="text-heading-lg text-content">{t('hr.employees.title')}</h1>
            <p className="mt-0.5 text-body-sm text-content-secondary">
              {t('hr.employees.subtitle')}
            </p>
          </div>
          <Button type="button" size="sm" onClick={openAdd}>
            <Plus className="size-4" aria-hidden />
            {t('hr.employees.add')}
          </Button>
        </div>

        <div data-skeleton-block="kpi">
          <KpiStrip
            loading={showSkeleton}
            items={
              showSkeleton
                ? [
                    { key: 'a', label: '\u00a0', value: 0 },
                    { key: 'b', label: '\u00a0', value: 0 },
                    { key: 'c', label: '\u00a0', value: 0 },
                    { key: 'd', label: '\u00a0', value: 0 },
                  ]
                : kpiItems
            }
            aria-label={t('hr.employees.title')}
          />
        </div>

        <div data-skeleton-block="tabs">
          <AnimatedTabs
            value={tab}
            onChange={(v) => setTab(v as EmpTab)}
            items={[
              { id: 'active', label: t('hr.employees.tab.active'), count: counts.active },
              { id: 'onLeave', label: t('hr.employees.tab.onLeave'), count: counts.onLeave },
              { id: 'left', label: t('hr.employees.tab.left'), count: counts.left },
              { id: 'all', label: t('hr.employees.tab.all'), count: counts.all },
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search
              className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-content-secondary"
              aria-hidden
            />
            <input
              className={cn(hrInputClass(), 'ps-9')}
              placeholder={t('hr.employees.search')}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <select
            className={cn(hrInputClass(), 'w-auto min-w-[8rem]')}
            value={contractFilter}
            onChange={(e) => setContractFilter(e.target.value as HrContractType | '')}
            aria-label={t('hr.employees.filterContract')}
          >
            <option value="">{t('hr.employees.filterAll')}</option>
            {HR_CONTRACT_OPTIONS.map((c) => (
              <option key={c} value={c}>
                {t(hrContractShortKey(c))}
              </option>
            ))}
          </select>
          <select
            className={cn(hrInputClass(), 'w-auto min-w-[8rem]')}
            value={regimeFilter}
            onChange={(e) => setRegimeFilter(e.target.value as HrPayRegime | '')}
            aria-label={t('hr.employees.filterRegime')}
          >
            <option value="">{t('hr.employees.filterAll')}</option>
            {(['SALARIE', 'CIVP', 'STAGE', 'PRESTATAIRE'] as HrPayRegime[]).map((r) => (
              <option key={r} value={r}>
                {t(`hr.payRegime.${r}` as MessageKey)}
              </option>
            ))}
          </select>
          <select
            className={cn(hrInputClass(), 'w-auto min-w-[8rem]')}
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            aria-label={t('hr.employees.filterTeam')}
          >
            <option value="">{t('hr.employees.filterAll')}</option>
            {teamOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className={cn('min-h-0 flex-1 overflow-auto pb-8', PAGE_GUTTER_X)}>
        {showSkeleton ? (
          <div
            data-skeleton-block="table"
            className="rounded-xl border border-surface-border bg-surface-2 p-3"
            aria-busy="true"
          >
            <SkeletonBar width="40%" className="mb-3 !h-4" />
            <SkeletonTable rows={8} columns={6} />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Users}
            title={hasFilters ? t('hr.employees.emptyFiltered') : t('hr.employees.empty')}
            className="border-0 bg-transparent p-0 shadow-none"
          />
        ) : (
          <div
            data-skeleton-block="table"
            className="overflow-hidden rounded-xl border border-surface-border bg-surface-2"
          >
            <DataTable
              columns={columns}
              rows={filtered}
              rowKey={(row) => row.id}
              onRowClick={(row) => openEdit(row)}
            />
          </div>
        )}
      </div>

      <HrEmployeeDrawer
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        mode={mode}
        employee={selected}
        employees={employees}
        onNavigate={(id) => {
          setMode('view')
          setSelectedId(id)
        }}
      />
    </div>
  )
}
