import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { IndexTable as DataTable, Switch, toast, type DataTableColumn } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { getHrAdapter } from '@/lib/hr-adapter'
import { formatHrMoney, HR_EVENT_OPTIONS, hrEventKey } from '@/lib/hr-format'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import type { HrTaskEventType, HrTaskRow, HrTaskRuleRow } from '@/lib/hr-types'
import { HrSection } from '@/pages/hr/hr-ui'

export function HrTasksPanel() {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const adapter = useMemo(() => getHrAdapter(token), [token])

  const [taskName, setTaskName] = useState('')
  const [taskPrice, setTaskPrice] = useState('0.350')
  const [ruleStaffId, setRuleStaffId] = useState('')
  const [ruleTaskId, setRuleTaskId] = useState('')
  const [ruleEvent, setRuleEvent] = useState<HrTaskEventType>('ORDER_CONFIRMED')
  const [rulePrice, setRulePrice] = useState('0.350')

  const tasksQ = useQuery({
    queryKey: scope ? queryKeys.hr.tasks(scope) : ['hr', 'tasks', 'off'],
    queryFn: () => adapter.listTasks(),
    enabled: Boolean(token && scope),
  })
  const rulesQ = useQuery({
    queryKey: scope ? queryKeys.hr.rules(scope) : ['hr', 'rules', 'off'],
    queryFn: () => adapter.listTaskRules(),
    enabled: Boolean(token && scope),
  })
  const staffQ = useQuery({
    queryKey: scope ? queryKeys.hr.staff(scope) : ['hr', 'staff', 'off'],
    queryFn: () => adapter.listStaff(),
    enabled: Boolean(token && scope),
  })

  const invalidate = async () => {
    if (!scope) return
    await qc.invalidateQueries({ queryKey: queryKeys.hr.all(scope) })
  }

  const addTaskM = useMutation({
    mutationFn: () =>
      adapter.upsertTask(null, {
        name: taskName.trim(),
        priceTnd: Math.round(Number(taskPrice.replace(',', '.')) * 1000) / 1000,
      }),
    onSuccess: async () => {
      toast.success(t('hr.tasks.saved'))
      setTaskName('')
      await invalidate()
    },
    onError: () => toast.error(t('hr.tasks.error')),
  })

  const addRuleM = useMutation({
    mutationFn: () =>
      adapter.upsertTaskRule(null, {
        staffId: ruleStaffId,
        hrTaskId: ruleTaskId,
        eventType: ruleEvent,
        priceTnd: Math.round(Number(rulePrice.replace(',', '.')) * 1000) / 1000,
      }),
    onSuccess: async () => {
      toast.success(t('hr.tasks.saved'))
      await invalidate()
    },
    onError: () => toast.error(t('hr.tasks.error')),
  })

  const toggleRuleM = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      adapter.setTaskRuleActive(id, isActive),
    onSuccess: () => void invalidate(),
    onError: () => toast.error(t('hr.tasks.error')),
  })

  const tasks = tasksQ.data ?? []
  const rules = rulesQ.data ?? []
  const staff = (staffQ.data ?? []).filter((s) => s.active)

  const taskCols: DataTableColumn<HrTaskRow>[] = [
    { id: 'name', header: t('hr.tasks.name'), cell: (r) => r.name },
    {
      id: 'price',
      header: t('hr.tasks.price'),
      cell: (r) => <span className="tabular-nums">{formatHrMoney(r.priceTnd)}</span>,
    },
  ]

  const ruleCols: DataTableColumn<HrTaskRuleRow>[] = [
    { id: 'staff', header: t('hr.tasks.ruleStaff'), cell: (r) => r.staffName },
    { id: 'task', header: t('hr.tasks.name'), cell: (r) => r.taskName },
    {
      id: 'event',
      header: t('hr.tasks.ruleEvent'),
      cell: (r) => t(hrEventKey(r.eventType)),
    },
    {
      id: 'price',
      header: t('hr.tasks.rulePrice'),
      cell: (r) => <span className="tabular-nums">{formatHrMoney(r.priceTnd)}</span>,
    },
    {
      id: 'active',
      header: t('hr.tasks.ruleActive'),
      cell: (r) => (
        <Switch
          checked={r.isActive}
          onCheckedChange={(v) => toggleRuleM.mutate({ id: r.id, isActive: v })}
          aria-label={t('hr.tasks.ruleActive')}
        />
      ),
    },
  ]

  return (
    <div className="space-y-3">
      <HrSection
        title={t('hr.tab.tasks')}
        action={
          <div className="flex flex-wrap items-end gap-2">
            <Input
              className="h-8 w-44"
              placeholder={t('hr.tasks.name')}
              value={taskName}
              onChange={(e) => setTaskName(e.target.value)}
            />
            <Input
              className="h-8 w-24"
              inputMode="decimal"
              value={taskPrice}
              onChange={(e) => setTaskPrice(e.target.value)}
            />
            <Button
              type="button"
              size="sm"
              disabled={!taskName.trim() || addTaskM.isPending}
              onClick={() => addTaskM.mutate()}
            >
              <Plus className="size-4" aria-hidden />
              {t('hr.tasks.add')}
            </Button>
          </div>
        }
      >
        {tasksQ.isPending && !tasksQ.data ? (
          <p className="text-body-sm text-content-secondary">…</p>
        ) : tasks.length === 0 ? (
          <p className="text-body-sm text-content-secondary">{t('hr.tasks.empty')}</p>
        ) : (
          <DataTable columns={taskCols} rows={tasks} rowKey={(r) => r.id} />
        )}
      </HrSection>

      <HrSection
        title={t('hr.tasks.rules')}
        action={
          <div className="flex flex-wrap items-end gap-2">
            <Select value={ruleStaffId || undefined} onValueChange={setRuleStaffId}>
              <SelectTrigger className="h-8 w-40">
                <SelectValue placeholder={t('hr.tasks.ruleStaff')} />
              </SelectTrigger>
              <SelectContent>
                {staff.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.fullName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={ruleTaskId || undefined} onValueChange={setRuleTaskId}>
              <SelectTrigger className="h-8 w-40">
                <SelectValue placeholder={t('hr.tasks.name')} />
              </SelectTrigger>
              <SelectContent>
                {tasks.map((task) => (
                  <SelectItem key={task.id} value={task.id}>
                    {task.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={ruleEvent} onValueChange={(v) => setRuleEvent(v as HrTaskEventType)}>
              <SelectTrigger className="h-8 w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {HR_EVENT_OPTIONS.map((ev) => (
                  <SelectItem key={ev} value={ev}>
                    {t(hrEventKey(ev))}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              className="h-8 w-24"
              inputMode="decimal"
              value={rulePrice}
              onChange={(e) => setRulePrice(e.target.value)}
            />
            <Button
              type="button"
              size="sm"
              disabled={!ruleStaffId || !ruleTaskId || addRuleM.isPending}
              onClick={() => addRuleM.mutate()}
            >
              {t('hr.tasks.addRule')}
            </Button>
          </div>
        }
      >
        {rulesQ.isPending && !rulesQ.data ? (
          <p className="text-body-sm text-content-secondary">…</p>
        ) : rules.length === 0 ? (
          <p className="text-body-sm text-content-secondary">{t('hr.tasks.empty')}</p>
        ) : (
          <DataTable columns={ruleCols} rows={rules} rowKey={(r) => r.id} />
        )}
      </HrSection>
    </div>
  )
}
