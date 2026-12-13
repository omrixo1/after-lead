import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Users } from 'lucide-react'
import {
  Button,
  EmptyState,
  IndexTable as DataTable,
  SkeletonTable,
  toast,
  type DataTableColumn,
} from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { getHrAdapter } from '@/lib/hr-adapter'
import { hrContractKey, millimesToLabel } from '@/lib/hr-format'
import type { HrEmployee } from '@/lib/hr-types'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { HrEmployeeDrawer } from '@/pages/hr/HrEmployeeDrawer'
import { HrPageChrome, HrSection, HrStatusPill } from '@/pages/hr/hr-ui'

function formatMoney(
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
  millimes: number,
) {
  return t('hr.money', { amount: millimesToLabel(millimes) })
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
  const [mode, setMode] = useState<'view' | 'create'>('view')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const invalidate = () => {
    if (employeesKey) void qc.invalidateQueries({ queryKey: employeesKey })
  }

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => adapter.setEmployeeActive(id, active),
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
            activeLabel={t(`hr.employees.status.${row.status}` as MessageKey)}
            inactiveLabel={t('hr.employees.status.LEFT')}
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
  const selected = selectedId ? employees.find((e) => e.id === selectedId) ?? null : null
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
    </HrPageChrome>
  )
}
