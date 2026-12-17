import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AnimatedTabs,
  Avatar,
  ConfirmDialog,
  SegmentedControl,
  SkeletonBar,
  SkeletonText,
  skeletonRootClass,
  toast,
} from '@afterlead/ui'
import {
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  MessageCircle,
  Minus,
  Pencil,
  Phone,
  Plus,
  X,
} from 'lucide-react'

import { canViewHrPayroll } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { Button as UiButton, IconButton } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { getHrAdapter } from '@/lib/hr-adapter'
import {
  HR_CONTRACT_OPTIONS,
  hrContractKey,
  hrEventKey,
  formatHrDate,
  formatHrPhone,
  millimesToLabel,
  parseMillimesInput,
} from '@/lib/hr-format'
import { HR_PAYROLL_PARAMS_2026 } from '@/lib/hr-payroll-params'
import type {
  HrContractType,
  HrEmployee,
  HrEmployeeStatus,
  HrIndemnity,
  HrWorkRegime,
  UpsertHrEmployeeInput,
} from '@/lib/hr-types'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { ActivityTimeline } from '@/components/activity/ActivityTimeline'
import type { ActivityTimelineItem } from '@/lib/activity-timeline-types'
import {
  HrDisableAccessOnLeftDialog,
  HrEmployeeAccessCard,
} from '@/pages/hr/HrEmployeeAccessCard'
import { HrPayRegimeBadge } from '@/pages/hr/hr-ui'

/** SMIG 48 h from the active parameter set (decree n° 67/2026). */
const SMIG_MILLIMES = HR_PAYROLL_PARAMS_2026.smig48Millimes

const SHEET_POS = 'top-2 bottom-2 end-2 right-2 h-auto max-h-[calc(100%-1rem)]'
const SHEET_SIZE =
  'w-[clamp(640px,62vw,920px)] max-w-none sm:max-w-none max-[899px]:inset-x-2 max-[899px]:right-2 max-[899px]:left-2 max-[899px]:w-auto'
const SHEET_LOOK =
  'rounded-2xl border-0 bg-surface-secondary p-0 data-[state=open]:[animation-duration:280ms] data-[state=closed]:[animation-duration:220ms] dark:bg-surface-secondary'
const SHEET_SHADOW =
  'shadow-[0_0_0_1px_rgba(0,0,0,0.07),0_24px_60px_-12px_rgba(0,0,0,0.35)] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.08),0_24px_60px_-12px_rgba(0,0,0,0.55)]'
const OVERLAY_CLASS =
  'bg-[rgba(20,20,20,0.28)] backdrop-blur-none supports-backdrop-filter:backdrop-blur-none dark:bg-black/50'
const MOBILE_SHEET =
  'inset-x-0 bottom-0 top-2 h-auto max-h-[calc(100%-0.5rem)] w-full max-w-none rounded-t-2xl rounded-b-none border-0'

type TabId = 'profile' | 'contract' | 'documents' | 'leaves' | 'paie' | 'history'
type CreateStep = 0 | 1 | 2
type CardId =
  | 'identity'
  | 'contact'
  | 'family'
  | 'access'
  | 'emergency'
  | 'notes'
  | 'contract'
  | 'pay'

type Draft = {
  firstName: string
  lastName: string
  email: string
  phone: string
  birthDate: string
  cin: string
  address: string
  jobTitle: string
  roleLabel: string
  teamLabel: string
  warehouseLabel: string
  contractType: HrContractType
  startDate: string
  endDate: string
  trialEndDate: string
  category: string
  workRegimeHours: HrWorkRegime
  salaryInput: string
  indemnities: HrIndemnity[]
  isHeadOfHousehold: boolean
  childrenCount: number
  emergencyName: string
  emergencyPhone: string
  bankName: string
  iban: string
  notes: string
  status: HrEmployeeStatus
}

function emptyDraft(): Draft {
  return {
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    birthDate: '',
    cin: '',
    address: '',
    jobTitle: '',
    roleLabel: '',
    teamLabel: '',
    warehouseLabel: '',
    contractType: 'CDI',
    startDate: '',
    endDate: '',
    trialEndDate: '',
    category: 'Non-cadre',
    workRegimeHours: 40,
    salaryInput: '',
    indemnities: [],
    isHeadOfHousehold: false,
    childrenCount: 0,
    emergencyName: '',
    emergencyPhone: '',
    bankName: '',
    iban: '',
    notes: '',
    status: 'ACTIVE',
  }
}

function draftFromEmployee(e: HrEmployee): Draft {
  return {
    firstName: e.firstName,
    lastName: e.lastName,
    email: e.email ?? '',
    phone: e.phone ?? '',
    birthDate: e.birthDate?.slice(0, 10) ?? '',
    cin: e.cin ?? '',
    address: e.address ?? '',
    jobTitle: e.jobTitle,
    roleLabel: e.roleLabel ?? '',
    teamLabel: e.teamLabel ?? '',
    warehouseLabel: e.warehouseLabel ?? '',
    contractType: e.contractType,
    startDate: e.startDate.slice(0, 10),
    endDate: e.endDate?.slice(0, 10) ?? '',
    trialEndDate: e.trialEndDate?.slice(0, 10) ?? '',
    category: e.category,
    workRegimeHours: e.workRegimeHours,
    salaryInput: millimesToLabel(e.baseSalaryMillimes),
    indemnities: e.indemnities.map((i) => ({ ...i })),
    isHeadOfHousehold: e.isHeadOfHousehold,
    childrenCount: e.childrenCount,
    emergencyName: e.emergencyName ?? '',
    emergencyPhone: e.emergencyPhone ?? '',
    bankName: e.bankName ?? '',
    iban: e.iban ?? '',
    notes: e.notes ?? '',
    status: e.status,
  }
}

function draftToInput(d: Draft): UpsertHrEmployeeInput | null {
  const baseSalaryMillimes = parseMillimesInput(d.salaryInput)
  if (!d.firstName.trim() || !d.lastName.trim() || !d.jobTitle.trim() || !d.startDate || baseSalaryMillimes == null) {
    return null
  }
  return {
    firstName: d.firstName.trim(),
    lastName: d.lastName.trim(),
    email: d.email.trim() || null,
    phone: d.phone.trim() || null,
    birthDate: d.birthDate || null,
    cin: d.cin.trim() || null,
    address: d.address.trim() || null,
    jobTitle: d.jobTitle.trim(),
    roleLabel: d.roleLabel.trim() || null,
    teamLabel: d.teamLabel.trim() || null,
    warehouseLabel: d.warehouseLabel.trim() || null,
    contractType: d.contractType,
    startDate: d.startDate,
    endDate: d.endDate.trim() || null,
    trialEndDate: d.trialEndDate.trim() || null,
    category: d.category.trim() || 'Non-cadre',
    workRegimeHours: d.workRegimeHours,
    baseSalaryMillimes,
    indemnities: d.indemnities,
    isHeadOfHousehold: d.isHeadOfHousehold,
    childrenCount: d.childrenCount,
    emergencyName: d.emergencyName.trim() || null,
    emergencyPhone: d.emergencyPhone.trim() || null,
    bankName: d.bankName.trim() || null,
    iban: d.iban.trim() || null,
    status: d.status,
    notes: d.notes.trim() || null,
  }
}

function phoneDigits(phone: string) {
  const digits = phone.replace(/\D/g, '')
  return digits.length > 8 && digits.startsWith('216') ? digits.slice(3) : digits
}

function maskCin(cin: string) {
  if (!cin || cin.length < 4) return '••••• ----'
  return `••••• ${cin.slice(-4)}`
}

function tenureLabel(
  start: string,
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
) {
  const from = new Date(start)
  if (Number.isNaN(from.getTime())) return ''
  const now = new Date()
  let months =
    (now.getFullYear() - from.getFullYear()) * 12 + (now.getMonth() - from.getMonth())
  if (now.getDate() < from.getDate()) months -= 1
  if (months < 0) months = 0
  if (months < 1) {
    const days = Math.max(1, Math.round((now.getTime() - from.getTime()) / 86_400_000))
    return t('hr.employees.tenure.days', { days })
  }
  const years = Math.floor(months / 12)
  const rem = months % 12
  if (years === 0) return t('hr.employees.tenure.months', { months: rem || months })
  return t('hr.employees.tenure.yearsMonths', { years, months: rem })
}

function statusTone(status: HrEmployeeStatus): string {
  switch (status) {
    case 'ACTIVE':
      return 'bg-success-soft text-success-strong'
    case 'ON_LEAVE':
      return 'bg-info-soft text-info-strong'
    case 'SUSPENDED':
      return 'bg-warning-soft text-warning-strong'
    case 'LEFT':
      return 'bg-surface-secondary text-content-secondary'
  }
}

function money(
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
  millimes: number,
) {
  return t('hr.money', { amount: millimesToLabel(millimes) })
}

function Field({
  label,
  error,
  children,
  className,
}: {
  label: string
  error?: string | null
  children: ReactNode
  className?: string
}) {
  return (
    <label className={cn('flex flex-col gap-1.5', className)}>
      <span className="text-label font-medium text-content-secondary">{label}</span>
      {children}
      {error ? <span className="text-body-xs text-critical-strong">{error}</span> : null}
    </label>
  )
}

function ReadRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-1">
      <span className="text-body-xs text-content-secondary">{label}</span>
      <span className="text-body-sm text-content">{value || '—'}</span>
    </div>
  )
}

function Card({
  title,
  action,
  children,
  className,
}: {
  title: string
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={cn(
        'group/card rounded-xl bg-card p-3.5 shadow-[0_0_0_1px_rgba(0,0,0,0.07),0_1px_2px_rgba(0,0,0,0.05)] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.08)]',
        className,
      )}
    >
      <div className="mb-2.5 flex items-center gap-2 text-label font-semibold text-content">
        <span className="flex-1">{title}</span>
        {action ? (
          <div className="opacity-0 transition-opacity group-hover/card:opacity-100 group-focus-within/card:opacity-100">
            {action}
          </div>
        ) : null}
      </div>
      {children}
    </section>
  )
}

function inputClass(extra?: string) {
  return cn(
    'h-9 w-full rounded-[10px] border border-surface-border bg-surface-1 px-3 text-body-sm text-content outline-none focus-visible:ring-2 focus-visible:ring-content/15',
    extra,
  )
}

function EmployeeDrawerSkeleton({ narrow }: { narrow: boolean }) {
  return (
    <div
      className={cn(
        skeletonRootClass,
        'grid flex-1 gap-3 overflow-hidden p-4',
        narrow ? 'grid-cols-1' : 'grid-cols-[1fr_296px]',
      )}
    >
      <div className="space-y-3">
        <div className="rounded-xl bg-card p-3.5">
          <SkeletonBar width="30%" className="mb-3" />
          <SkeletonText lines={4} />
        </div>
        <div className="rounded-xl bg-card p-3.5">
          <SkeletonBar width="40%" className="mb-3" />
          <SkeletonText lines={3} />
        </div>
      </div>
      {!narrow ? (
        <div className="space-y-3">
          <div className="rounded-xl bg-card p-3.5">
            <SkeletonBar width="50%" className="mb-3" />
            <SkeletonText lines={2} />
          </div>
          <div className="rounded-xl bg-card p-3.5">
            <SkeletonBar width="45%" className="mb-3" />
            <SkeletonText lines={2} />
          </div>
        </div>
      ) : null}
    </div>
  )
}

export type HrEmployeeDrawerProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: 'view' | 'create'
  employee: HrEmployee | null
  employees: HrEmployee[]
  onNavigate: (id: string) => void
}

export function HrEmployeeDrawer({
  open,
  onOpenChange,
  mode,
  employee,
  employees,
  onNavigate,
}: HrEmployeeDrawerProps) {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const adapter = useMemo(() => getHrAdapter(token), [token])
  /** Resize (not only matchMedia) so CDP/device emulation updates the sheet side. */
  const [narrow, setNarrow] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= 899,
  )
  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth <= 899)
    onResize()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  const canPaie = canViewHrPayroll(user)

  const [tab, setTab] = useState<TabId>('profile')
  const [createStep, setCreateStep] = useState<CreateStep>(0)
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [baseline, setBaseline] = useState<Draft>(emptyDraft)
  const [editingCard, setEditingCard] = useState<CardId | null>(null)
  const [cardDraft, setCardDraft] = useState<Draft | null>(null)
  const [showCin, setShowCin] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  const [primesOpen, setPrimesOpen] = useState(true)
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof Draft, string>>>({})
  const [liveEmployee, setLiveEmployee] = useState<HrEmployee | null>(null)
  const [proposeDisableAccess, setProposeDisableAccess] = useState(false)

  const isCreate = mode === 'create'

  const leaveBalancesKey = useMemo(
    () =>
      scope && employee?.id
        ? ([...queryKeys.hr.all(scope), 'leave-balances', employee.id] as const)
        : null,
    [scope, employee?.id],
  )
  const { data: leaveBalances } = useQuery({
    queryKey: leaveBalancesKey ?? ['hr', 'leave-balances', 'idle'],
    queryFn: () => adapter.listLeaveBalances(),
    enabled: Boolean(leaveBalancesKey && token && open && !isCreate),
  })
  const annualBalance = useMemo(() => {
    const id = employee?.id
    if (!id || !leaveBalances) return null
    return (
      leaveBalances.find((b) => b.employeeId === id && b.leaveTypeKey === 'annual') ??
      leaveBalances.find((b) => b.employeeId === id) ??
      null
    )
  }, [leaveBalances, employee?.id])

  const nextPayLabel = useMemo(() => {
    const now = new Date()
    const next = new Date(now.getFullYear(), now.getMonth() + 1, 1)
    return formatHrDate(
      `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-01`,
    )
  }, [])
  const sheetEmployee = liveEmployee ?? employee
  const dirty =
    isCreate || editingCard != null
      ? JSON.stringify(cardDraft ?? draft) !== JSON.stringify(baseline)
      : false

  useEffect(() => {
    if (!open) return
    setTab('profile')
    setCreateStep(0)
    setEditingCard(null)
    setCardDraft(null)
    setShowCin(false)
    setFieldErrors({})
    setProposeDisableAccess(false)
    setLiveEmployee(employee ?? null)
    if (mode === 'create') {
      const d = emptyDraft()
      setDraft(d)
      setBaseline(d)
    } else if (employee) {
      const d = draftFromEmployee(employee)
      setDraft(d)
      setBaseline(d)
    }
  }, [open, mode, employee?.id])

  const idx = employee ? employees.findIndex((e) => e.id === employee.id) : -1
  const canPrev = idx > 0
  const canNext = idx >= 0 && idx < employees.length - 1

  const earningsKey = useMemo(
    () => (scope && employee ? queryKeys.hr.taskEarnings(scope, employee.id) : null),
    [scope, employee],
  )
  const { data: earnings } = useQuery({
    queryKey: earningsKey ?? ['hr', 'taskEarnings', 'idle'],
    queryFn: () => adapter.listTaskEarnings(employee!.id),
    enabled: Boolean(earningsKey && token && open && tab === 'paie' && employee && canPaie),
  })

  const monthPrimes = useMemo(() => {
    if (!earnings) return []
    const now = new Date()
    return earnings.filter((e) => {
      const d = new Date(e.earnedAt)
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && e.status !== 'VOID'
    })
  }, [earnings])
  const monthPrimesTotal = monthPrimes.reduce((s, e) => s + e.amountMillimes, 0)

  const invalidate = () => {
    if (scope) void qc.invalidateQueries({ queryKey: [...queryKeys.hr.all(scope), 'employees'] })
  }

  const saveMutation = useMutation({
    mutationFn: async (body: UpsertHrEmployeeInput) =>
      adapter.upsertEmployee(isCreate ? null : employee?.id ?? null, body),
    onSuccess: (row) => {
      invalidate()
      toast.success(t('hr.employees.saved'))
      if (isCreate) {
        onOpenChange(false)
      } else {
        const prevStatus = sheetEmployee?.status
        const d = draftFromEmployee(row)
        setDraft(d)
        setBaseline(d)
        setEditingCard(null)
        setCardDraft(null)
        setLiveEmployee(row)
        if (
          prevStatus !== 'LEFT' &&
          row.status === 'LEFT' &&
          (row.appAccess.state === 'LINKED' || row.appAccess.state === 'DISABLED') &&
          row.appAccess.state !== 'DISABLED'
        ) {
          setProposeDisableAccess(true)
        }
      }
    },
    onError: () => toast.error(t('hr.employees.error')),
  })

  const working = cardDraft ?? draft

  const startEdit = (card: CardId) => {
    setEditingCard(card)
    setCardDraft({ ...draft, indemnities: draft.indemnities.map((i) => ({ ...i })) })
    setFieldErrors({})
  }

  const cancelEdit = () => {
    setEditingCard(null)
    setCardDraft(null)
    setFieldErrors({})
  }

  const saveCard = () => {
    if (!cardDraft) return
    const body = draftToInput(cardDraft)
    if (!body) {
      const errs: Partial<Record<keyof Draft, string>> = {}
      if (!cardDraft.firstName.trim()) errs.firstName = t('hr.employees.required')
      if (!cardDraft.lastName.trim()) errs.lastName = t('hr.employees.required')
      if (!cardDraft.jobTitle.trim()) errs.jobTitle = t('hr.employees.required')
      if (!cardDraft.startDate) errs.startDate = t('hr.employees.required')
      if (parseMillimesInput(cardDraft.salaryInput) == null) errs.salaryInput = t('hr.employees.required')
      setFieldErrors(errs)
      return
    }
    setDraft(cardDraft)
    saveMutation.mutate(body)
  }

  const requestClose = useCallback(() => {
    if (dirty || editingCard) setConfirmClose(true)
    else onOpenChange(false)
  }, [dirty, editingCard, onOpenChange])

  const handleOpenChange = (next: boolean) => {
    if (!next) requestClose()
    else onOpenChange(true)
  }

  useEffect(() => {
    if (!open || isCreate) return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'k' || e.key === 'K') {
        if (canPrev) onNavigate(employees[idx - 1]!.id)
      }
      if (e.key === 'j' || e.key === 'J') {
        if (canNext) onNavigate(employees[idx + 1]!.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, isCreate, canPrev, canNext, employees, idx, onNavigate])

  const displayName = isCreate
    ? [working.firstName, working.lastName].filter(Boolean).join(' ') || t('hr.employees.add')
    : employee?.fullName ?? '—'

  const metaParts = [
    working.jobTitle || employee?.jobTitle,
    working.teamLabel || working.warehouseLabel || employee?.teamLabel || employee?.warehouseLabel,
  ].filter(Boolean)

  const since =
    (working.startDate || employee?.startDate) &&
    t('hr.employees.since', {
      date: formatHrDate(working.startDate || employee!.startDate),
      tenure: tenureLabel(working.startDate || employee!.startDate, t),
    })

  const tabs = useMemo(() => {
    const items: Array<{ id: TabId; label: string }> = [
      { id: 'profile', label: t('hr.employees.tab.profile') },
      { id: 'contract', label: t('hr.employees.tab.contract') },
      { id: 'documents', label: t('hr.employees.tab.documents') },
      { id: 'leaves', label: t('hr.employees.tab.leaves') },
    ]
    if (canPaie) items.push({ id: 'paie', label: t('hr.employees.tab.paie') })
    items.push({ id: 'history', label: t('hr.employees.tab.history') })
    return items
  }, [t, canPaie])

  const salaryMillimes = parseMillimesInput(working.salaryInput)
  const underSmig = salaryMillimes != null && salaryMillimes < SMIG_MILLIMES

  const editLink = (card: CardId) =>
    !isCreate && editingCard == null ? (
      <IconButton
        type="button"
        variant="ghost"
        size="icon-sm"
        className="size-7 text-content-secondary hover:text-content"
        icon={<Pencil className="size-3.5" />}
        label={t('hr.employees.cardEdit')}
        onClick={() => startEdit(card)}
      />
    ) : null

  const cardFooter = (card: CardId) =>
    editingCard === card ? (
      <div className="mt-3 flex justify-end gap-2 border-t border-surface-border-subtle pt-3">
        <UiButton type="button" size="sm" variant="secondary" onClick={cancelEdit}>
          {t('hr.employees.cancel')}
        </UiButton>
        <UiButton
          type="button"
          size="sm"
          disabled={saveMutation.isPending}
          onClick={saveCard}
        >
          {t('hr.employees.save')}
        </UiButton>
      </div>
    ) : null

  const setW = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setCardDraft((d) => (d ? { ...d, [key]: value } : d))
    if (!editingCard) setDraft((d) => ({ ...d, [key]: value }))
  }

  const identityCard = (
    <Card title={t('hr.employees.card.identity')} action={editLink('identity')}>
      {editingCard === 'identity' || isCreate ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('hr.employees.firstName')} error={fieldErrors.firstName}>
            <input
              className={inputClass()}
              value={working.firstName}
              onChange={(e) => setW('firstName', e.target.value)}
            />
          </Field>
          <Field label={t('hr.employees.lastName')} error={fieldErrors.lastName}>
            <input
              className={inputClass()}
              value={working.lastName}
              onChange={(e) => setW('lastName', e.target.value)}
            />
          </Field>
          <Field label={t('hr.employees.birthDate')} className="col-span-2 sm:col-span-1">
            <DatePicker value={working.birthDate} onChange={(v) => setW('birthDate', v)} />
          </Field>
          <Field label={t('hr.employees.cin')} className="col-span-2 sm:col-span-1">
            <input
              className={inputClass()}
              value={working.cin}
              onChange={(e) => setW('cin', e.target.value)}
            />
          </Field>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-x-4 gap-y-1">
          <ReadRow label={t('hr.employees.firstName')} value={draft.firstName} />
          <ReadRow label={t('hr.employees.lastName')} value={draft.lastName} />
          <ReadRow
            label={t('hr.employees.birthDate')}
            value={draft.birthDate ? formatHrDate(draft.birthDate) : '—'}
          />
          <ReadRow
            label={t('hr.employees.cin')}
            value={
              <span className="inline-flex items-center gap-2">
                {showCin ? draft.cin || '—' : maskCin(draft.cin)}
                {draft.cin ? (
                  <button
                    type="button"
                    className="text-body-xs font-medium text-content-secondary underline-offset-2 hover:underline"
                    onClick={() => setShowCin((v) => !v)}
                  >
                    {showCin ? t('hr.employees.cinHide') : t('hr.employees.cinShow')}
                  </button>
                ) : null}
              </span>
            }
          />
        </div>
      )}
      {cardFooter('identity')}
    </Card>
  )

  const contactCard = (
    <Card title={t('hr.employees.card.contact')} action={editLink('contact')}>
      {editingCard === 'contact' || isCreate ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('hr.employees.phone')}>
            <input
              className={inputClass()}
              value={working.phone}
              onChange={(e) => setW('phone', e.target.value)}
            />
          </Field>
          <Field label={t('hr.employees.email')}>
            <input
              className={inputClass()}
              type="email"
              value={working.email}
              onChange={(e) => setW('email', e.target.value)}
            />
          </Field>
          <Field label={t('hr.employees.address')} className="col-span-2">
            <input
              className={inputClass()}
              value={working.address}
              onChange={(e) => setW('address', e.target.value)}
            />
          </Field>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-end justify-between gap-2">
            <ReadRow label={t('hr.employees.phone')} value={formatHrPhone(draft.phone)} />
            {draft.phone ? (
              <div className="mb-1 flex shrink-0 items-center gap-0.5">
                <IconButton
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-7"
                  icon={<Phone className="size-3.5" />}
                  label={t('hr.employees.phone.call')}
                  onClick={() => {
                    window.location.href = `tel:+216${phoneDigits(draft.phone)}`
                  }}
                />
                <IconButton
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-7"
                  icon={<MessageCircle className="size-3.5" />}
                  label={t('hr.employees.phone.whatsapp')}
                  onClick={() => {
                    window.open(`https://wa.me/216${phoneDigits(draft.phone)}`, '_blank', 'noreferrer')
                  }}
                />
                <IconButton
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-7"
                  icon={<Copy className="size-3.5" />}
                  label={t('hr.employees.phone.copy')}
                  onClick={() => {
                    void navigator.clipboard.writeText(phoneDigits(draft.phone)).then(() => {
                      toast.success(t('hr.employees.phone.copied'))
                    })
                  }}
                />
              </div>
            ) : null}
          </div>
          <ReadRow label={t('hr.employees.email')} value={draft.email || '—'} />
          <ReadRow label={t('hr.employees.address')} value={draft.address || '—'} />
        </div>
      )}
      {cardFooter('contact')}
    </Card>
  )

  const familyCard = (
    <Card title={t('hr.employees.card.family')} action={editLink('family')}>
      {editingCard === 'family' || isCreate ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-body-sm text-content">{t('hr.employees.headOfHousehold')}</span>
            <Switch
              checked={working.isHeadOfHousehold}
              onCheckedChange={(v) => setW('isHeadOfHousehold', v)}
            />
          </div>
          <Field label={t('hr.employees.children')}>
            <div className="inline-flex overflow-hidden rounded-lg shadow-[0_0_0_1px_rgba(0,0,0,0.07)] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.08)]">
              <IconButton
                type="button"
                variant="ghost"
                size="icon-sm"
                className="size-[30px] rounded-none"
                icon={<Minus className="size-4" />}
                label="−"
                onClick={() => setW('childrenCount', Math.max(0, working.childrenCount - 1))}
              />
              <span className="grid min-w-10 place-items-center border-x border-surface-border-subtle text-body-sm tabular-nums">
                {working.childrenCount}
              </span>
              <IconButton
                type="button"
                variant="ghost"
                size="icon-sm"
                className="size-[30px] rounded-none"
                icon={<Plus className="size-4" />}
                label="+"
                onClick={() => setW('childrenCount', working.childrenCount + 1)}
              />
            </div>
          </Field>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-x-4">
          <ReadRow
            label={t('hr.employees.headOfHousehold')}
            value={draft.isHeadOfHousehold ? t('hr.common.yes') : t('hr.common.no')}
          />
          <ReadRow label={t('hr.employees.children')} value={String(draft.childrenCount)} />
        </div>
      )}
      {cardFooter('family')}
    </Card>
  )

  const accessCard = (
    <HrEmployeeAccessCard
      employee={sheetEmployee}
      editing={editingCard === 'access'}
      onStartEdit={() => startEdit('access')}
      onCancelEdit={cancelEdit}
      onEmployeeChange={(row) => {
        setLiveEmployee(row)
        invalidate()
      }}
    />
  )

  const emergencyCard = (
    <Card title={t('hr.employees.card.emergency')} action={editLink('emergency')}>
      {editingCard === 'emergency' || isCreate ? (
        <div className="space-y-3">
          <Field label={t('hr.employees.emergencyName')}>
            <input
              className={inputClass()}
              value={working.emergencyName}
              onChange={(e) => setW('emergencyName', e.target.value)}
            />
          </Field>
          <Field label={t('hr.employees.emergencyPhone')}>
            <input
              className={inputClass()}
              value={working.emergencyPhone}
              onChange={(e) => setW('emergencyPhone', e.target.value)}
            />
          </Field>
        </div>
      ) : (
        <div className="space-y-1">
          <ReadRow label={t('hr.employees.emergencyName')} value={draft.emergencyName || '—'} />
          <ReadRow label={t('hr.employees.emergencyPhone')} value={formatHrPhone(draft.emergencyPhone)} />
        </div>
      )}
      {cardFooter('emergency')}
    </Card>
  )

  const notesCard = (
    <Card title={t('hr.employees.card.notes')} action={editLink('notes')}>
      {editingCard === 'notes' || isCreate ? (
        <textarea
          className={cn(inputClass(), 'min-h-[4.5rem] resize-y py-2')}
          value={working.notes}
          onChange={(e) => setW('notes', e.target.value)}
        />
      ) : (
        <p className="whitespace-pre-wrap text-body-sm text-content">
          {draft.notes || t('hr.employees.notesEmpty')}
        </p>
      )}
      {cardFooter('notes')}
    </Card>
  )

  const contractCard = (
    <Card title={t('hr.employees.card.contract')} action={editLink('contract')}>
      {editingCard === 'contract' || isCreate ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('hr.employees.contract')}>
              <Select
                value={working.contractType}
                onValueChange={(v) => setW('contractType', v as HrContractType)}
              >
                <SelectTrigger className="h-9 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {HR_CONTRACT_OPTIONS.map((c) => (
                    <SelectItem key={c} value={c}>
                      {t(hrContractKey(c))}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label={t('hr.employees.job')} error={fieldErrors.jobTitle}>
              <input
                className={inputClass()}
                value={working.jobTitle}
                onChange={(e) => setW('jobTitle', e.target.value)}
              />
            </Field>
            <Field label={t('hr.employees.category')}>
              <input
                className={inputClass()}
                value={working.category}
                onChange={(e) => setW('category', e.target.value)}
              />
            </Field>
            <Field label={t('hr.employees.regime')}>
              <SegmentedControl
                variant="pill"
                ariaLabel={t('hr.employees.regime')}
                value={String(working.workRegimeHours)}
                onChange={(id) => setW('workRegimeHours', Number(id) as HrWorkRegime)}
                items={[
                  { id: '40', label: t('hr.employees.regime40') },
                  { id: '48', label: t('hr.employees.regime48') },
                ]}
              />
            </Field>
            <Field label={t('hr.employees.startDate')} error={fieldErrors.startDate}>
              <DatePicker value={working.startDate} onChange={(v) => setW('startDate', v)} />
            </Field>
            <Field label={t('hr.employees.endDate')}>
              <DatePicker value={working.endDate} onChange={(v) => setW('endDate', v)} />
            </Field>
            <Field label={t('hr.employees.trialEnd')} className="col-span-2">
              <DatePicker value={working.trialEndDate} onChange={(v) => setW('trialEndDate', v)} />
            </Field>
            <Field label={t('hr.employees.team')}>
              <input
                className={inputClass()}
                value={working.teamLabel}
                onChange={(e) => setW('teamLabel', e.target.value)}
              />
            </Field>
            <Field label={t('hr.employees.warehouse')}>
              <input
                className={inputClass()}
                value={working.warehouseLabel}
                onChange={(e) => setW('warehouseLabel', e.target.value)}
              />
            </Field>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-x-4 gap-y-1">
          <ReadRow label={t('hr.employees.contract')} value={t(hrContractKey(draft.contractType))} />
          <ReadRow label={t('hr.employees.job')} value={draft.jobTitle} />
          <ReadRow label={t('hr.employees.category')} value={draft.category} />
          <ReadRow
            label={t('hr.employees.regime')}
            value={draft.workRegimeHours === 48 ? t('hr.employees.regime48') : t('hr.employees.regime40')}
          />
          <ReadRow
            label={t('hr.employees.startDate')}
            value={draft.startDate ? formatHrDate(draft.startDate) : '—'}
          />
          <ReadRow
            label={t('hr.employees.endDate')}
            value={draft.endDate ? formatHrDate(draft.endDate) : '—'}
          />
          <ReadRow
            label={t('hr.employees.trialEnd')}
            value={draft.trialEndDate ? formatHrDate(draft.trialEndDate) : '—'}
          />
        </div>
      )}
      {cardFooter('contract')}
    </Card>
  )

  const payCard = (
    <Card title={t('hr.employees.card.pay')} action={editLink('pay')}>
      {editingCard === 'pay' || isCreate ? (
        <div className="space-y-3">
          <Field label={t('hr.employees.salary')} error={fieldErrors.salaryInput}>
            <div className="relative">
              <input
                className={inputClass('pe-14 text-end tabular-nums')}
                inputMode="decimal"
                value={working.salaryInput}
                onChange={(e) => setW('salaryInput', e.target.value)}
              />
              <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-body-xs text-content-secondary">
                {t('hr.employees.salarySuffix')}
              </span>
            </div>
            {underSmig ? (
              <span className="mt-1 block text-body-xs text-warning-strong">
                {t('hr.employees.smigWarn', { amount: millimesToLabel(SMIG_MILLIMES) })}
              </span>
            ) : null}
          </Field>
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-label font-medium text-content-secondary">
                {t('hr.employees.indemnities')}
              </span>
              <UiButton
                type="button"
                size="sm"
                variant="secondary"
                onClick={() =>
                  setW('indemnities', [
                    ...working.indemnities,
                    {
                      id: `ind_${Math.random().toString(36).slice(2, 8)}`,
                      label: '',
                      amountMillimes: 0,
                      cnssSubject: true,
                      taxable: true,
                    },
                  ])
                }
              >
                <Plus className="size-3.5" aria-hidden />
                {t('hr.employees.indemnityAdd')}
              </UiButton>
            </div>
            {working.indemnities.length === 0 ? (
              <p className="text-body-sm text-content-secondary">{t('hr.employees.indemnityEmpty')}</p>
            ) : (
              <ul className="space-y-2">
                {working.indemnities.map((ind, i) => (
                  <li key={ind.id} className="grid grid-cols-[1fr_120px_auto] gap-2">
                    <input
                      className={inputClass()}
                      placeholder={t('hr.employees.indemnityLabel')}
                      value={ind.label}
                      onChange={(e) => {
                        const next = working.indemnities.map((x, j) =>
                          j === i ? { ...x, label: e.target.value } : x,
                        )
                        setW('indemnities', next)
                      }}
                    />
                    <div className="relative">
                      <input
                        className={inputClass('pe-10 text-end tabular-nums')}
                        inputMode="decimal"
                        value={millimesToLabel(ind.amountMillimes)}
                        onChange={(e) => {
                          const m = parseMillimesInput(e.target.value) ?? 0
                          const next = working.indemnities.map((x, j) =>
                            j === i ? { ...x, amountMillimes: m } : x,
                          )
                          setW('indemnities', next)
                        }}
                      />
                      <span className="pointer-events-none absolute inset-y-0 end-2 flex items-center text-details text-content-secondary">
                        TND
                      </span>
                    </div>
                    <IconButton
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      icon={<X className="size-3.5" />}
                      label={t('hr.employees.cancel')}
                      onClick={() =>
                        setW(
                          'indemnities',
                          working.indemnities.filter((_, j) => j !== i),
                        )
                      }
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <ReadRow label={t('hr.employees.salary')} value={money(t, employee?.baseSalaryMillimes ?? 0)} />
          {draft.indemnities.length === 0 ? (
            <p className="text-body-sm text-content-secondary">{t('hr.employees.indemnityEmpty')}</p>
          ) : (
            <ul className="divide-y divide-surface-border-subtle">
              {draft.indemnities.map((ind) => (
                <li key={ind.id} className="flex justify-between gap-2 py-1.5 text-body-sm">
                  <span>{ind.label}</span>
                  <span className="tabular-nums">{money(t, ind.amountMillimes)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {cardFooter('pay')}
    </Card>
  )

  const historyCard = (
    <Card title={t('hr.employees.card.history')}>
      {!sheetEmployee || sheetEmployee.contractHistory.length === 0 ? (
        <p className="text-body-sm text-content-secondary">{t('hr.employees.contractHistoryEmpty')}</p>
      ) : (
        <ol className="relative space-y-3 border-s border-surface-border-subtle ps-4">
          {sheetEmployee.contractHistory.map((h) => (
            <li key={h.id} className="relative">
              <span
                aria-hidden
                className="absolute -start-[1.3rem] top-1.5 size-2 rounded-full bg-content-secondary"
              />
              <div className="text-body-sm font-medium text-content">
                {t(hrContractKey(h.contractType))} · {h.jobTitle}
              </div>
              <div className="text-body-xs text-content-secondary">
                {formatHrDate(h.startDate)}
                {' → '}
                {h.endDate ? formatHrDate(h.endDate) : t('hr.employees.contractPresent')}
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  )

  const hrTimelineItems: ActivityTimelineItem[] = useMemo(() => {
    if (!sheetEmployee) return []
    return sheetEmployee.activityLog.map((a) => {
      const meta: Record<string, string | number | boolean | null> = { ...(a.meta ?? {}) }
      if (typeof meta.role === 'string') {
        meta.role = t(`hr.employees.access.role.${meta.role}` as MessageKey)
      }
      if (typeof meta.status === 'string') {
        meta.status = t(`hr.employees.status.${meta.status}` as MessageKey)
      }
      const tVars: Record<string, string | number> = {}
      for (const [k, v] of Object.entries(meta)) {
        if (v == null) continue
        tVars[k] = typeof v === 'boolean' ? String(v) : v
      }
      const fallback = t(`hr.employees.activity.${a.kind}` as MessageKey, tVars)
      return {
        id: a.id,
        at: a.at,
        filter: 'hr' as const,
        kind: a.kind,
        icon: 'user' as const,
        actorName: a.actorName,
        actorUserId: null,
        summaryKey: `hr.employees.activity.${a.kind}`,
        summaryParams: meta,
        fallback,
      }
    })
  }, [sheetEmployee, t])

  const historyBody = (
    <div
      className={cn(
        'min-h-0 flex-1 overflow-y-auto p-4',
        'grid gap-3',
        narrow ? 'grid-cols-1' : 'grid-cols-[1fr_296px] items-start',
      )}
    >
      <div className="min-h-0 rounded-xl bg-card p-3.5 shadow-[0_0_0_1px_rgba(0,0,0,0.07),0_1px_2px_rgba(0,0,0,0.05)] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.08)]">
        <ActivityTimeline
          items={hrTimelineItems}
          filter="hr"
          onFilterChange={() => undefined}
          filters={['hr']}
          emptyKey="hr.employees.activity.empty"
        />
      </div>
      <div className="space-y-3">{historyCard}</div>
    </div>
  )

  const bankFields = (
    <div className="grid grid-cols-2 gap-3">
      <Field label={t('hr.employees.bankName')}>
        <input
          className={inputClass()}
          value={working.bankName}
          onChange={(e) => setW('bankName', e.target.value)}
        />
      </Field>
      <Field label={t('hr.employees.iban')}>
        <input
          className={inputClass()}
          value={working.iban}
          onChange={(e) => setW('iban', e.target.value)}
        />
      </Field>
    </div>
  )

  const profileBody = (
    <div
      className={cn(
        'min-h-0 flex-1 overflow-y-auto p-4',
        'grid gap-3',
        narrow ? 'grid-cols-1' : 'grid-cols-2 items-start',
      )}
    >
      <div className="space-y-3">
        {identityCard}
        {contactCard}
        {familyCard}
      </div>
      <div className="space-y-3">
        {accessCard}
        {emergencyCard}
        {notesCard}
      </div>
    </div>
  )

  const contractBody = (
    <div
      className={cn(
        'min-h-0 flex-1 overflow-y-auto p-4',
        'grid gap-3',
        narrow ? 'grid-cols-1' : 'grid-cols-[1fr_296px] items-start',
      )}
    >
      <div className="space-y-3">
        {contractCard}
        {payCard}
      </div>
      <div className="space-y-3">{historyCard}</div>
    </div>
  )

  const placeholderBody = (key: MessageKey) => (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <Card title={t(key)}>
        <p className="text-body-sm text-content-secondary">{t(key)}</p>
      </Card>
    </div>
  )

  const paieBody = (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <Card title={t('hr.employees.primesMonth')}>
        <button
          type="button"
          className="mb-2 flex w-full items-center justify-between rounded-lg border border-surface-border px-3 py-2 text-start"
          onClick={() => setPrimesOpen((v) => !v)}
        >
          <span className="text-body-sm font-medium text-content">{t('hr.employees.primesMonth')}</span>
          <span className="tabular-nums text-body-sm text-content">{money(t, monthPrimesTotal)}</span>
        </button>
        {primesOpen ? (
          monthPrimes.length === 0 ? (
            <p className="text-body-sm text-content-secondary">{t('hr.employees.primesEmpty')}</p>
          ) : (
            <ul className="divide-y divide-surface-border rounded-lg border border-surface-border">
              {monthPrimes.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-2 px-3 py-2 text-body-sm">
                  <span className="min-w-0 truncate text-content-secondary">
                    {t(hrEventKey(e.eventType))}
                    {e.orderLabel ? ` · ${e.orderLabel}` : ''}
                    {' · '}
                    {formatHrDate(e.earnedAt)}
                  </span>
                  <span className="shrink-0 tabular-nums text-content">{money(t, e.amountMillimes)}</span>
                </li>
              ))}
            </ul>
          )
        ) : null}
      </Card>
    </div>
  )

  const createBody = (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <div className="mx-auto max-w-xl space-y-3">
        {createStep === 0 ? (
          <>
            {identityCard}
            {contactCard}
          </>
        ) : null}
        {createStep === 1 ? (
          <>
            {contractCard}
            {payCard}
          </>
        ) : null}
        {createStep === 2 ? (
          <>
            {familyCard}
            <Card title={t('hr.employees.create.step.family')}>{bankFields}</Card>
            {emergencyCard}
            {notesCard}
          </>
        ) : null}
      </div>
    </div>
  )

  const stepLabels = [
    t('hr.employees.create.step.identity'),
    t('hr.employees.create.step.contract'),
    t('hr.employees.create.step.family'),
  ]

  return (
    <>
      <Sheet open={open} onOpenChange={handleOpenChange}>
        <SheetContent
          side={narrow ? 'bottom' : 'right'}
          showCloseButton={false}
          overlayClassName={OVERLAY_CLASS}
          className={cn(
            'flex flex-col gap-0 overflow-hidden',
            narrow ? MOBILE_SHEET : cn(SHEET_POS, SHEET_SIZE),
            SHEET_LOOK,
            SHEET_SHADOW,
          )}
        >
          <header className="shrink-0 border-b border-surface-border-subtle bg-card px-4 pb-0 pt-3.5 sm:px-6">
            <div className="flex items-start gap-2.5">
              <Avatar name={displayName} src={employee?.photoUrl} size="lg" className="!size-10 [&_*]:!size-10" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {/* typography-ignore — order-drawer sheet title size (20 px semibold) */}
                  <h2 className="text-[20px] font-semibold tracking-tight text-content">{displayName}</h2>
                  {!isCreate ? (
                    <>
                      <span
                        className={cn(
                          'inline-flex h-[22px] items-center rounded-md px-2 text-body-xs font-medium',
                          statusTone(employee?.status ?? 'ACTIVE'),
                        )}
                      >
                        {t(`hr.employees.status.${employee?.status ?? 'ACTIVE'}` as MessageKey)}
                      </span>
                      <span className="inline-flex h-[22px] items-center rounded-md bg-surface-secondary px-2 text-body-xs font-medium text-content-secondary">
                        {t(hrContractKey(employee?.contractType ?? 'CDI'))}
                      </span>
                      {employee?.payRegime ? (
                        <HrPayRegimeBadge regime={employee.payRegime} />
                      ) : null}
                    </>
                  ) : null}
                </div>
                {!isCreate ? (
                  <div className="mt-1 flex min-h-5 flex-wrap items-center gap-2 text-body-sm text-content-secondary">
                    {metaParts.map((p, i) => (
                      <span key={`${p}-${i}`} className="inline-flex items-center gap-2">
                        {i > 0 ? (
                          <span className="size-0.5 rounded-full bg-content-secondary" aria-hidden />
                        ) : null}
                        {p}
                      </span>
                    ))}
                    {since ? (
                      <>
                        <span className="size-0.5 rounded-full bg-content-secondary" aria-hidden />
                        <span>{since}</span>
                      </>
                    ) : null}
                  </div>
                ) : (
                  <div className="mt-2 flex items-center gap-2">
                    {stepLabels.map((label, i) => (
                      <span
                        key={label}
                        className={cn(
                          'inline-flex items-center gap-1.5 text-body-xs font-medium',
                          i === createStep ? 'text-content' : 'text-content-secondary',
                        )}
                      >
                        <span
                          className={cn(
                            'grid size-5 place-items-center rounded-full text-details',
                            i === createStep
                              ? 'bg-content text-surface-1'
                              : i < createStep
                                ? 'bg-success-soft text-success-strong'
                                : 'bg-surface-secondary text-content-secondary',
                          )}
                        >
                          {i + 1}
                        </span>
                        {label}
                        {i < stepLabels.length - 1 ? (
                          <span className="mx-1 h-px w-4 bg-surface-border" aria-hidden />
                        ) : null}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {!isCreate ? (
                  <>
                    <span className="hidden items-center gap-1 text-body-xs text-content-secondary sm:inline-flex">
                      <kbd className="inline-grid h-5 min-w-5 place-items-center rounded bg-surface-secondary px-1 text-details font-semibold">
                        K
                      </kbd>
                      <kbd className="inline-grid h-5 min-w-5 place-items-center rounded bg-surface-secondary px-1 text-details font-semibold">
                        J
                      </kbd>
                    </span>
                    <div className="inline-flex overflow-hidden rounded-lg shadow-[0_0_0_1px_rgba(0,0,0,0.07)] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.08)]">
                      <IconButton
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="size-[30px] rounded-none"
                        icon={<ChevronUp className="size-4" />}
                        label={t('hr.employees.prev')}
                        disabled={!canPrev}
                        onClick={() => canPrev && onNavigate(employees[idx - 1]!.id)}
                      />
                      <IconButton
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="size-[30px] rounded-none border-s border-surface-border-subtle"
                        icon={<ChevronDown className="size-4" />}
                        label={t('hr.employees.next')}
                        disabled={!canNext}
                        onClick={() => canNext && onNavigate(employees[idx + 1]!.id)}
                      />
                    </div>
                    <IconButton
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="size-[30px] rounded-lg"
                      icon={<ExternalLink className="size-4" />}
                      label={t('hr.employees.openFull')}
                      disabled
                    />
                  </>
                ) : null}
                <IconButton
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-[30px] rounded-lg"
                  icon={<X className="size-4" />}
                  label={t('common.close')}
                  onClick={requestClose}
                />
              </div>
            </div>

            {!isCreate ? (
              <>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-lg bg-surface-secondary/70 px-2.5 py-2">
                    <p className="text-body-xs text-content-secondary">
                      {t('hr.employees.summary.base')}
                    </p>
                    <p className="mt-0.5 text-body-sm font-medium tabular-nums text-content">
                      {canPaie
                        ? money(t, employee?.baseSalaryMillimes ?? 0)
                        : '—'}
                    </p>
                  </div>
                  <div className="rounded-lg bg-surface-secondary/70 px-2.5 py-2">
                    <p className="text-body-xs text-content-secondary">
                      {employee?.endDate
                        ? t('hr.employees.summary.contractEnd')
                        : t('hr.employees.summary.trialEnd')}
                    </p>
                    <p className="mt-0.5 text-body-sm font-medium text-content">
                      {formatHrDate(employee?.endDate || employee?.trialEndDate)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-surface-secondary/70 px-2.5 py-2">
                    <p className="text-body-xs text-content-secondary">
                      {t('hr.employees.summary.leaveBalance')}
                    </p>
                    <p className="mt-0.5 text-body-sm font-medium tabular-nums text-content">
                      {annualBalance
                        ? `${annualBalance.remainingDays} / ${annualBalance.entitledDays}`
                        : '—'}
                    </p>
                    {annualBalance && annualBalance.entitledDays > 0 ? (
                      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-surface-border">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{
                            width: `${Math.min(
                              100,
                              (annualBalance.remainingDays / annualBalance.entitledDays) * 100,
                            )}%`,
                          }}
                        />
                      </div>
                    ) : null}
                  </div>
                  <div className="rounded-lg bg-surface-secondary/70 px-2.5 py-2">
                    <p className="text-body-xs text-content-secondary">
                      {t('hr.employees.summary.nextPay')}
                    </p>
                    <p className="mt-0.5 text-body-sm font-medium text-content">{nextPayLabel}</p>
                  </div>
                </div>
                <AnimatedTabs
                  variant="underline"
                  ariaLabel={t('hr.employees.edit')}
                  value={tab}
                  onChange={(id) => setTab(id as TabId)}
                  className="mt-3 gap-1"
                  itemClassName="h-[34px] px-2.5 text-button font-medium"
                  items={tabs}
                />
              </>
            ) : (
              <div className="h-3" />
            )}
          </header>

          {!isCreate && !employee ? (
            <EmployeeDrawerSkeleton narrow={narrow} />
          ) : isCreate ? (
            createBody
          ) : tab === 'profile' ? (
            profileBody
          ) : tab === 'contract' ? (
            contractBody
          ) : tab === 'paie' ? (
            paieBody
          ) : tab === 'documents' ? (
            placeholderBody('hr.employees.docs.placeholder')
          ) : tab === 'leaves' ? (
            placeholderBody('hr.employees.leaves.placeholder')
          ) : (
            historyBody
          )}

          {isCreate ? (
            <footer className="flex h-auto min-h-14 shrink-0 items-center gap-2 border-t border-surface-border-subtle bg-card px-4 py-3 sm:px-6">
              {createStep > 0 ? (
                <UiButton
                  type="button"
                  variant="secondary"
                  className="rounded-full"
                  onClick={() => setCreateStep((s) => (s - 1) as CreateStep)}
                >
                  {t('hr.employees.create.back')}
                </UiButton>
              ) : (
                <UiButton type="button" variant="secondary" className="rounded-full" onClick={requestClose}>
                  {t('hr.employees.cancel')}
                </UiButton>
              )}
              <div className="flex-1" />
              {createStep < 2 ? (
                <UiButton
                  type="button"
                  className="rounded-full"
                  onClick={() => {
                    if (createStep === 0) {
                      const errs: Partial<Record<keyof Draft, string>> = {}
                      if (!working.firstName.trim()) errs.firstName = t('hr.employees.required')
                      if (!working.lastName.trim()) errs.lastName = t('hr.employees.required')
                      setFieldErrors(errs)
                      if (Object.keys(errs).length) return
                    }
                    if (createStep === 1) {
                      const errs: Partial<Record<keyof Draft, string>> = {}
                      if (!working.jobTitle.trim()) errs.jobTitle = t('hr.employees.required')
                      if (!working.startDate) errs.startDate = t('hr.employees.required')
                      if (parseMillimesInput(working.salaryInput) == null)
                        errs.salaryInput = t('hr.employees.required')
                      setFieldErrors(errs)
                      if (Object.keys(errs).length) return
                    }
                    setCreateStep((s) => (s + 1) as CreateStep)
                  }}
                >
                  {t('hr.employees.create.next')}
                </UiButton>
              ) : (
                <UiButton
                  type="button"
                  className="rounded-full"
                  disabled={saveMutation.isPending || !draftToInput(working)}
                  onClick={() => {
                    const body = draftToInput(working)
                    if (!body) return
                    saveMutation.mutate(body)
                  }}
                >
                  {t('hr.employees.create.submit')}
                </UiButton>
              )}
            </footer>
          ) : null}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={confirmClose}
        onOpenChange={setConfirmClose}
        title={t('hr.employees.unsavedTitle')}
        description={t('hr.employees.unsavedBody')}
        confirmLabel={t('hr.employees.unsavedLeave')}
        cancelLabel={t('hr.employees.unsavedStay')}
        destructive
        onConfirm={() => {
          setConfirmClose(false)
          setEditingCard(null)
          setCardDraft(null)
          onOpenChange(false)
        }}
      />

      <HrDisableAccessOnLeftDialog
        open={proposeDisableAccess}
        onOpenChange={setProposeDisableAccess}
        employeeId={sheetEmployee?.id ?? null}
        onDone={(row) => setLiveEmployee(row)}
      />
    </>
  )
}
