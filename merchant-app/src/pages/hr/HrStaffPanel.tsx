import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { IndexTable as DataTable, toast, type DataTableColumn } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { ModalBody, ModalFooter, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { getHrAdapter } from '@/lib/hr-adapter'
import { formatHrMoney, HR_JOB_PRESETS, hrPayTypeKey } from '@/lib/hr-format'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import type { HrSalaryPaymentType, HrStaffKind, HrStaffRow, UpsertHrStaffInput } from '@/lib/hr-types'
import { HrSection } from '@/pages/hr/hr-ui'

type Draft = UpsertHrStaffInput & { id: string | null }

const emptyDraft = (roleDefault: string): Draft => ({
  id: null,
  fullName: '',
  email: '',
  phone: '',
  jobTitle: HR_JOB_PRESETS[0],
  kind: 'employee',
  salaryTnd: null,
  salaryPaymentType: 'monthly',
  roleLabel: roleDefault,
  active: true,
})

function payLabel(row: HrStaffRow, t: (k: MessageKey) => string) {
  if (row.salaryTnd == null) return '—'
  const amount = formatHrMoney(row.salaryTnd)
  return `${amount} · ${t(hrPayTypeKey(row.salaryPaymentType))}`
}

export function HrStaffPanel() {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const adapter = useMemo(() => getHrAdapter(token), [token])
  const [draft, setDraft] = useState<Draft | null>(null)

  const staffQ = useQuery({
    queryKey: scope ? queryKeys.hr.staff(scope) : ['hr', 'staff', 'off'],
    queryFn: () => adapter.listStaff(),
    enabled: Boolean(token && scope),
  })

  const saveM = useMutation({
    mutationFn: (body: Draft) =>
      adapter.upsertStaff(body.id, {
        fullName: body.fullName,
        email: body.email,
        phone: body.phone,
        jobTitle: body.jobTitle,
        kind: body.kind,
        salaryTnd: body.salaryTnd,
        salaryPaymentType: body.salaryPaymentType,
        roleLabel: body.roleLabel,
        active: body.active,
      }),
    onSuccess: async () => {
      toast.success(t('hr.staff.saved'))
      setDraft(null)
      if (scope) await qc.invalidateQueries({ queryKey: queryKeys.hr.staff(scope) })
    },
    onError: () => toast.error(t('hr.staff.error')),
  })

  const activeM = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => adapter.setStaffActive(id, active),
    onSuccess: async () => {
      if (scope) await qc.invalidateQueries({ queryKey: queryKeys.hr.staff(scope) })
    },
    onError: () => toast.error(t('hr.staff.error')),
  })

  const rows = staffQ.data ?? []
  const columns: DataTableColumn<HrStaffRow>[] = [
    {
      id: 'name',
      header: t('hr.staff.name'),
      cell: (row) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-content">{row.fullName}</p>
          <p className="truncate text-body-xs text-content-secondary">{row.email}</p>
        </div>
      ),
    },
    {
      id: 'job',
      header: t('hr.staff.job'),
      cell: (row) => (
        <span className="text-body-sm text-content">
          {row.jobTitle}
          <span className="ms-1.5 text-content-secondary">
            · {t(row.kind === 'driver' ? 'hr.staff.kind.driver' : 'hr.staff.kind.employee')}
          </span>
        </span>
      ),
    },
    {
      id: 'pay',
      header: t('hr.staff.pay'),
      cell: (row) => <span className="tabular-nums text-body-sm">{payLabel(row, t)}</span>,
    },
    {
      id: 'status',
      header: t('hr.staff.active'),
      cell: (row) => (
        <span
          className={cn(
            'inline-flex h-5 items-center rounded-md px-1.5 text-label-sm font-medium',
            row.active ? 'bg-success-soft text-success-strong' : 'bg-surface-secondary text-content-secondary',
          )}
        >
          {row.active ? t('hr.staff.active') : t('hr.staff.inactive')}
        </span>
      ),
    },
    {
      id: 'actions',
      header: '',
      cell: (row) => (
        <div className="flex justify-end gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() =>
              setDraft({
                id: row.id,
                fullName: row.fullName,
                email: row.email,
                phone: row.phone ?? '',
                jobTitle: row.jobTitle,
                kind: row.kind,
                salaryTnd: row.salaryTnd,
                salaryPaymentType: row.salaryPaymentType,
                roleLabel: row.roleLabel,
                active: row.active,
              })
            }
          >
            {t('hr.staff.edit')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => activeM.mutate({ id: row.id, active: !row.active })}
          >
            {row.active ? t('hr.staff.deactivate') : t('hr.staff.activate')}
          </Button>
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-3">
      <HrSection
        title={t('hr.tab.staff')}
        action={
          <Button
            type="button"
            size="sm"
            onClick={() => setDraft(emptyDraft(t('hr.staff.roleDefault')))}
          >
            <Plus className="size-4" aria-hidden />
            {t('hr.staff.add')}
          </Button>
        }
      >
        {staffQ.isPending && !staffQ.data ? (
          <p className="text-body-sm text-content-secondary">…</p>
        ) : rows.length === 0 ? (
          <p className="text-body-sm text-content-secondary">{t('hr.staff.empty')}</p>
        ) : (
          <DataTable columns={columns} rows={rows} rowKey={(r) => r.id} />
        )}
      </HrSection>

      <Sheet open={draft != null} onOpenChange={(open) => !open && setDraft(null)}>
        <SheetContent side="right" className="flex w-full max-w-md flex-col gap-0 p-0 sm:max-w-md">
          {draft ? (
            <>
              <ModalHeader
                title={draft.id ? t('hr.staff.edit') : t('hr.staff.add')}
                onClose={() => setDraft(null)}
              />
              <ModalBody className="space-y-3">
                <Field label={t('hr.staff.name')}>
                  <Input
                    value={draft.fullName}
                    onChange={(e) => setDraft({ ...draft, fullName: e.target.value })}
                  />
                </Field>
                <Field label={t('hr.staff.email')}>
                  <Input
                    type="email"
                    value={draft.email}
                    onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                  />
                </Field>
                <Field label={t('hr.staff.phone')}>
                  <Input
                    value={draft.phone ?? ''}
                    onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                  />
                </Field>
                <Field label={t('hr.staff.job')}>
                  <Select
                    value={draft.jobTitle}
                    onValueChange={(v) =>
                      setDraft({
                        ...draft,
                        jobTitle: v,
                        kind: /livreur|driver/i.test(v) ? 'driver' : 'employee',
                      })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {HR_JOB_PRESETS.map((job) => (
                        <SelectItem key={job} value={job}>
                          {job}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={t('hr.staff.kind')}>
                  <Select
                    value={draft.kind}
                    onValueChange={(v) => setDraft({ ...draft, kind: v as HrStaffKind })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="employee">{t('hr.staff.kind.employee')}</SelectItem>
                      <SelectItem value="driver">{t('hr.staff.kind.driver')}</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={t('hr.staff.payType')}>
                  <Select
                    value={draft.salaryPaymentType}
                    onValueChange={(v) =>
                      setDraft({ ...draft, salaryPaymentType: v as HrSalaryPaymentType })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="monthly">{t('hr.staff.pay.monthly')}</SelectItem>
                      <SelectItem value="weekly">{t('hr.staff.pay.weekly')}</SelectItem>
                      <SelectItem value="per_task">{t('hr.staff.pay.per_task')}</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label={t('hr.staff.salary')}>
                  <Input
                    inputMode="decimal"
                    value={draft.salaryTnd == null ? '' : String(draft.salaryTnd)}
                    onChange={(e) => {
                      const raw = e.target.value.replace(',', '.').trim()
                      if (!raw) {
                        setDraft({ ...draft, salaryTnd: null })
                        return
                      }
                      const n = Number(raw)
                      if (!Number.isFinite(n) || n < 0) return
                      setDraft({ ...draft, salaryTnd: Math.round(n * 1000) / 1000 })
                    }}
                  />
                </Field>
              </ModalBody>
              <ModalFooter>
                <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
                  {t('hr.staff.cancel')}
                </Button>
                <Button
                  type="button"
                  disabled={!draft.fullName.trim() || !draft.email.trim() || saveM.isPending}
                  onClick={() => saveM.mutate(draft)}
                >
                  {t('hr.staff.save')}
                </Button>
              </ModalFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-label-sm text-content-secondary">{label}</span>
      {children}
    </label>
  )
}
