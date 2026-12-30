import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { FilePlus, MessageCircle, MoreHorizontal, Phone, Plus } from 'lucide-react'
import { AnimatedTabs, Skeleton, initialsOf } from '@afterlead/ui'

import { hasUiPermission } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { SupplierPaymentModal } from '@/components/finance/SupplierPaymentModal'
import { Button } from '@/components/ui/button'
import {
  Dropzone,
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
  type DropzoneValue,
} from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent } from '@/components/ui/tabs'
import {
  addFinanceSupplierDocument,
  archiveFinanceSupplier,
  fetchFinanceSupplier,
  fetchSupplierTab,
  millimesToLabel,
  revealFinanceSupplierRib,
  updateFinanceSupplier,
  uploadFinanceAttachment,
} from '@/lib/finance-api'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { formatAppDateShort, formatAppDateTime } from '@/lib/date-format'
import { stableLogoColor } from '@/lib/workspace-logo-color'
import { usePageLocationDetail } from '@/components/layout/page-location-detail'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { IndexTable as DataTable, type DataTableColumn } from '@afterlead/ui'
import {
  FinanceEmpty,
  FinanceField,
  FinanceSection,
  FinanceSkeleton,
  financeInputClass,
} from '@/pages/finance/finance-ui'
import { useProcurementGate } from '@/pages/products/ProcurementPages'

type SupplierTab =
  | 'purchases'
  | 'receipts'
  | 'payments'
  | 'products'
  | 'expenses'
  | 'documents'
  | 'history'

const TAB_UI: Array<{ id: SupplierTab; labelKey: MessageKey }> = [
  { id: 'purchases', labelKey: 'supplier.tab.orders' },
  { id: 'receipts', labelKey: 'supplier.tab.receipts' },
  { id: 'payments', labelKey: 'supplier.tab.payments' },
  { id: 'products', labelKey: 'supplier.tab.products' },
  { id: 'expenses', labelKey: 'supplier.tab.expenses' },
  { id: 'documents', labelKey: 'supplier.tab.documents' },
  { id: 'history', labelKey: 'supplier.tab.history' },
]

function moneyMillimes(v: unknown): number {
  if (v == null) return 0
  if (typeof v === 'number') return v
  return Number((v as { amountMillimes?: number })?.amountMillimes) || 0
}

function waHref(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '')
  if (!digits) return null
  return `https://wa.me/${digits}`
}

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,170px)_1fr] gap-2 border-b border-neutral-100 py-2 last:border-0 dark:border-neutral-800">
      <dt className="text-neutral-500">{label}</dt>
      <dd className="min-w-0 text-neutral-900 dark:text-neutral-100">{children}</dd>
    </div>
  )
}

function SupplierHeroAvatar({ name, size = 'md' }: { name: string; size?: 'md' | 'lg' }) {
  const initials = initialsOf(name).slice(0, 2).toUpperCase()
  const lg = size === 'lg'
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center rounded-xl font-medium text-white',
        lg ? 'size-12 text-heading-lg' : 'size-8 text-body-sm',
      )}
      style={{ backgroundColor: stableLogoColor(name) }}
      aria-hidden
    >
      {initials}
    </span>
  )
}

const TAB_EMPTY: Record<
  SupplierTab,
  { titleKey: MessageKey; icon: 'wallet' | 'receipt' | 'users' | 'package' | 'banknote' }
> = {
  purchases: { titleKey: 'supplier.empty.orders', icon: 'package' },
  receipts: { titleKey: 'supplier.empty.receipts', icon: 'package' },
  payments: { titleKey: 'supplier.empty.payments', icon: 'banknote' },
  products: { titleKey: 'supplier.empty.products', icon: 'package' },
  expenses: { titleKey: 'supplier.empty.expenses', icon: 'receipt' },
  documents: { titleKey: 'supplier.empty.documents', icon: 'receipt' },
  history: { titleKey: 'supplier.empty.history', icon: 'wallet' },
}

function SupplierPaginatedTab({
  token,
  supplierId,
  tab,
  columns,
  rowKey,
  refreshKey = 0,
  emptyAction,
}: {
  token: string
  supplierId: string
  tab: SupplierTab
  columns: Array<DataTableColumn<Record<string, unknown>>>
  rowKey: (row: Record<string, unknown>) => string
  refreshKey?: number
  emptyAction?: ReactNode
}) {
  const { t } = useI18n()
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [items, setItems] = useState<Array<Record<string, unknown>>>([])
  const [loading, setLoading] = useState(true)
  const pageSize = 20
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const empty = TAB_EMPTY[tab]

  useEffect(() => {
    setPage(1)
  }, [refreshKey])

  useEffect(() => {
    setLoading(true)
    void fetchSupplierTab(token, supplierId, tab, page, pageSize).then((raw) => {
      const data = raw as { total?: number; items?: Array<Record<string, unknown>> }
      setTotal(data.total ?? 0)
      setItems(data.items ?? [])
      setLoading(false)
    })
  }, [token, supplierId, tab, page, refreshKey])

  return (
    <div className="flex flex-col gap-3">
      {loading ? (
        <Skeleton className="h-40 w-full rounded-xl" />
      ) : items.length === 0 ? (
        <FinanceEmpty icon={empty.icon} title={t(empty.titleKey)} action={emptyAction} />
      ) : (
        <>
          <DataTable
            rows={items}
            columns={columns}
            rowKey={rowKey}
            pageSize={pageSize}
            aria-label={t(empty.titleKey)}
          />
          {total > pageSize ? (
            <div className="flex items-center justify-between gap-2 text-body-md">
              <span className="text-neutral-500">
                {t('activity.pagination.pageOf', { page: String(page), pageCount: String(pageCount) })}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  {t('activity.pagination.prev')}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={page >= pageCount}
                  onClick={() => setPage((p) => p + 1)}
                >
                  {t('activity.pagination.next')}
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}

const PURCHASE_STATUS_KEYS: Record<string, MessageKey> = {
  DRAFT: 'procurement.status.draft',
  SENT: 'procurement.status.sent',
  PARTIALLY_RECEIVED: 'procurement.status.partial',
  RECEIVED: 'procurement.status.received',
  CLOSED: 'procurement.status.closed',
  CANCELLED: 'procurement.status.cancelled',
}

export function SupplierAccountPage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const { token } = useAuth()
  const { ok, manage } = useProcurementGate(token ?? null)
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null)
  const [loading, setLoading] = useState(true)
  usePageLocationDetail(detail?.name != null ? String(detail.name) : null)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [ribFull, setRibFull] = useState<string | null>(null)
  const [revealBusy, setRevealBusy] = useState(false)
  const [tab, setTab] = useState('overview')
  const [tabCounts, setTabCounts] = useState<Partial<Record<SupplierTab, number>>>({})
  const [recentHistory, setRecentHistory] = useState<Array<Record<string, unknown>>>([])
  const [nextDue, setNextDue] = useState<Record<string, unknown> | null>(null)
  const [tabRefreshKey, setTabRefreshKey] = useState(0)
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [docOpen, setDocOpen] = useState(false)
  const [docKind, setDocKind] = useState('INVOICE')
  const [docFile, setDocFile] = useState<DropzoneValue | null>(null)
  const [docBusy, setDocBusy] = useState(false)

  const [editPaymentTerms, setEditPaymentTerms] = useState('')
  const [editPreferredPayment, setEditPreferredPayment] = useState('')
  const [editNote, setEditNote] = useState('')
  const [editAddress, setEditAddress] = useState('')
  const [editContactName, setEditContactName] = useState('')
  const [editPhone, setEditPhone] = useState('')

  const canRevealRib =
    hasUiPermission('procurement.manage')

  const reload = useCallback(async () => {
    if (!token || !id) return
    setLoading(true)
    try {
      const d = (await fetchFinanceSupplier(token, id)) as Record<string, unknown>
      setDetail(d)
      setEditPaymentTerms(String(d.paymentTerms ?? ''))
      setEditPreferredPayment(String(d.preferredPaymentMethod ?? ''))
      setEditNote(String(d.note ?? ''))
      setEditAddress(String(d.address ?? d.addressLine ?? ''))
      setEditContactName(String(d.contactName ?? ''))
      setEditPhone(String(d.phone ?? ''))
    } finally {
      setLoading(false)
    }
  }, [token, id])

  const refreshTabs = useCallback(async () => {
    if (!token || !id) return
    await reload()
    setTabRefreshKey((k) => k + 1)
    const pairs = await Promise.all(
      TAB_UI.map(async (x) => {
        const raw = await fetchSupplierTab(token, id, x.id, 1, 1)
        const data = raw as { total?: number }
        return [x.id, data.total ?? 0] as const
      }),
    )
    const next: Partial<Record<SupplierTab, number>> = {}
    for (const [k, v] of pairs) next[k] = v
    setTabCounts(next)
    const hist = (await fetchSupplierTab(token, id, 'history', 1, 3)) as {
      items?: Array<Record<string, unknown>>
    }
    setRecentHistory(hist.items ?? [])
    const purchases = (await fetchSupplierTab(token, id, 'purchases', 1, 30)) as {
      items?: Array<Record<string, unknown>>
    }
    setNextDue((purchases.items ?? []).find((p) => moneyMillimes(p.owed) > 0) ?? null)
  }, [token, id, reload])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    if (!token || !id) return
    void Promise.all(
      TAB_UI.map(async (x) => {
        const raw = await fetchSupplierTab(token, id, x.id, 1, 1)
        const data = raw as { total?: number }
        return [x.id, data.total ?? 0] as const
      }),
    ).then((pairs) => {
      const next: Partial<Record<SupplierTab, number>> = {}
      for (const [k, v] of pairs) next[k] = v
      setTabCounts(next)
    })
    void fetchSupplierTab(token, id, 'history', 1, 3).then((raw) => {
      const data = raw as { items?: Array<Record<string, unknown>> }
      setRecentHistory(data.items ?? [])
    })
    void fetchSupplierTab(token, id, 'purchases', 1, 30).then((raw) => {
      const data = raw as { items?: Array<Record<string, unknown>> }
      const open = (data.items ?? []).find((p) => moneyMillimes(p.owed) > 0)
      setNextDue(open ?? null)
    })
  }, [token, id])

  const kpis = useMemo(() => {
    const k = (detail?.kpis as Record<string, unknown> | undefined) ?? detail
    return {
      purchased: moneyMillimes(k?.purchased),
      paid: moneyMillimes(k?.paid),
      owed: moneyMillimes(k?.owed),
      lastPurchaseAt: (k?.lastPurchaseAt ?? detail?.lastPurchaseAt) as string | null | undefined,
      avgLeadDays: k?.avgLeadDays ?? detail?.avgLeadDays,
    }
  }, [detail])

  const tabItems = useMemo(
    () => [
      { id: 'overview', label: t('supplier.tab.overview') },
      ...TAB_UI.map((x) => ({
        id: x.id,
        label: t(x.labelKey),
        count: tabCounts[x.id] ?? 0,
      })),
    ],
    [t, tabCounts],
  )

  if (!ok) return <Navigate to="/app" replace />
  if (!id) return <Navigate to="/app/products/achats?tab=fournisseurs" replace />
  if (loading && !detail) return <div className="p-4 md:p-6"><FinanceSkeleton /></div>
  if (!detail) return <Navigate to="/app/products/achats?tab=fournisseurs" replace />

  const supplierType = String(detail.type ?? 'SOCIETE')
  const phone = String(detail.phone ?? '')
  const wa = waHref(detail.whatsapp as string | undefined) ?? waHref(phone)
  const ribDisplay =
    ribFull ??
    (detail.rib != null ? String(detail.rib) : null) ??
    String(detail.ribMasked ?? t('supplier.ribHidden'))
  const supplierName = String(detail.name)
  const statusKey = String(detail.status ?? 'ACTIVE')
  const addressLine = [
    detail.addressLine ?? detail.address,
    detail.delegation,
    detail.governorate,
  ]
    .filter(Boolean)
    .join(', ')
  const contactLine = [detail.contactName, detail.phone2 ?? detail.phone].filter(Boolean).join(' · ')

  return (
    <div className="flex flex-col gap-4 p-4 md:p-6">
      <Link
        to="/app/products/achats?tab=fournisseurs"
        className="text-button text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
      >
        ← {t('nav.tab.fournisseurs')}
      </Link>

      <section className="overflow-hidden rounded-xl border border-surface-border bg-surface-2 shadow-card">
        <div className="flex flex-wrap items-center gap-3 p-4">
          <SupplierHeroAvatar name={supplierName} size="lg" />
          <div className="min-w-0 flex-1">
            <h1 className="text-display-sm tracking-tight">{supplierName}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-body-sm">
              <span className="rounded-full bg-neutral-100 px-2 py-0.5 font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                {t(`supplier.type.${supplierType}` as MessageKey)}
              </span>
              {detail.activite ? (
                <span className="rounded-full bg-neutral-100 px-2 py-0.5 font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                  {String(detail.activite)}
                </span>
              ) : null}
              {detail.mf ? (
                <span className="font-mono text-neutral-600 dark:text-neutral-400">
                  MF {String(detail.mf)}
                </span>
              ) : null}
              {phone ? <span className="text-neutral-600 dark:text-neutral-400">{phone}</span> : null}
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 font-medium',
                  statusKey === 'ACTIVE'
                    ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800',
                )}
              >
                {t(`supplier.status.${statusKey}` as MessageKey)}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {phone ? (
              <Button type="button" variant="secondary" size="sm" asChild>
                <a href={`tel:${phone}`}>
                  <Phone className="size-3.5" />
                  {t('supplier.action.call')}
                </a>
              </Button>
            ) : null}
            {wa ? (
              <Button type="button" variant="secondary" size="sm" asChild>
                <a href={wa} target="_blank" rel="noreferrer">
                  <MessageCircle className="size-3.5" />
                  {t('supplier.action.whatsapp')}
                </a>
              </Button>
            ) : null}
            {token && manage ? (
              <Button type="button" variant="secondary" size="sm" onClick={() => setPaymentOpen(true)}>
                {t('supplier.action.payment')}
              </Button>
            ) : null}
            <Button type="button" size="sm" asChild>
              <Link to={`/app/products/achats?tab=bons&supplierId=${id}`}>
                <Plus className="size-3.5" />
                {t('supplier.action.newPo')}
              </Link>
            </Button>
            {manage ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="ghost" size="sm" aria-label={t('supplier.action.edit')}>
                    <MoreHorizontal className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setEditing(true)}>{t('supplier.action.edit')}</DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={async () => {
                      if (!token) return
                      await archiveFinanceSupplier(token, id)
                      navigate('/app/products/achats?tab=fournisseurs')
                    }}
                  >
                    {t('supplier.action.archive')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        </div>
        <div className="grid grid-cols-2 border-t border-neutral-100 sm:grid-cols-5 dark:border-neutral-800 [&>div]:border-e [&>div]:border-neutral-100 [&>div:nth-child(2n)]:border-e-0 sm:[&>div:nth-child(2n)]:border-e sm:[&>div:last-child]:border-e-0 dark:[&>div]:border-neutral-800">
          <div className="px-4 py-3">
            <p className="text-body-sm text-neutral-500">{t('supplier.kpi.purchased')}</p>
            <p className="mt-1 text-heading-lg tabular-nums">{millimesToLabel(kpis.purchased)}</p>
          </div>
          <div className="px-4 py-3">
            <p className="text-body-sm text-neutral-500">{t('supplier.kpi.paid')}</p>
            <p className="mt-1 text-heading-lg tabular-nums">{millimesToLabel(kpis.paid)}</p>
          </div>
          <div className="px-4 py-3">
            <p className="text-body-sm text-neutral-500">{t('supplier.kpi.owed')}</p>
            <p
              className={cn(
                'mt-1 text-heading-lg tabular-nums',
                kpis.owed > 0 ? 'text-red-600 dark:text-red-400' : undefined,
              )}
            >
              {millimesToLabel(kpis.owed)}
            </p>
          </div>
          <div className="px-4 py-3">
            <p className="text-body-sm text-neutral-500">{t('supplier.kpi.lastPurchase')}</p>
            <p className="mt-1 text-heading-lg tabular-nums">
              {kpis.lastPurchaseAt ? formatAppDateShort(kpis.lastPurchaseAt) : '—'}
            </p>
          </div>
          <div className="px-4 py-3">
            <p className="text-body-sm text-neutral-500">{t('supplier.kpi.lead')}</p>
            <p className="mt-1 text-heading-lg tabular-nums">
              {kpis.avgLeadDays != null ? t('supplier.kpi.leadDays', { n: String(kpis.avgLeadDays) }) : '—'}
            </p>
          </div>
        </div>
      </section>

      <Tabs value={tab} onValueChange={setTab}>
        <AnimatedTabs
          variant="underline"
          ariaLabel={t('nav.tab.fournisseurs')}
          itemClassName="px-2.5 py-2 text-button"
          items={tabItems}
          value={tab}
          onChange={setTab}
        />

        <TabsContent value="overview" className="mt-4">
          <div className="grid gap-4 md:grid-cols-2">
            <FinanceSection
              title={t('supplier.section.information')}
              actions={
                manage ? (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setEditing((e) => !e)}>
                    {t('supplier.action.edit')}
                  </Button>
                ) : undefined
              }
            >
              {editing && manage ? (
                <form
                  className="flex flex-col gap-3"
                  onSubmit={async (e) => {
                    e.preventDefault()
                    if (!token) return
                    setSaving(true)
                    try {
                      await updateFinanceSupplier(token, id, {
                        paymentTerms: editPaymentTerms.trim() || null,
                        preferredPaymentMethod: editPreferredPayment.trim() || null,
                        note: editNote.trim() || null,
                        address: editAddress.trim() || null,
                        contactName: editContactName.trim() || null,
                        phone: editPhone.trim() || null,
                      })
                      setEditing(false)
                      await reload()
                    } finally {
                      setSaving(false)
                    }
                  }}
                >
                  <FinanceField label={t('supplier.contactName')}>
                    <input
                      className={financeInputClass}
                      value={editContactName}
                      onChange={(e) => setEditContactName(e.target.value)}
                    />
                  </FinanceField>
                  <FinanceField label={t('supplier.phone')}>
                    <input
                      className={financeInputClass}
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                    />
                  </FinanceField>
                  <FinanceField label={t('supplier.address')}>
                    <textarea
                      className={cn(financeInputClass, 'min-h-20 resize-none py-2')}
                      value={editAddress}
                      onChange={(e) => setEditAddress(e.target.value)}
                    />
                  </FinanceField>
                  <FinanceField label={t('supplier.paymentTerms')}>
                    <input
                      className={financeInputClass}
                      value={editPaymentTerms}
                      onChange={(e) => setEditPaymentTerms(e.target.value)}
                    />
                  </FinanceField>
                  <FinanceField label={t('supplier.preferredPayment')}>
                    <input
                      className={financeInputClass}
                      value={editPreferredPayment}
                      onChange={(e) => setEditPreferredPayment(e.target.value)}
                    />
                  </FinanceField>
                  <FinanceField label={t('supplier.note')}>
                    <textarea
                      className={cn(financeInputClass, 'min-h-20 resize-none py-2')}
                      value={editNote}
                      onChange={(e) => setEditNote(e.target.value)}
                    />
                  </FinanceField>
                  <Button type="submit" size="sm" disabled={saving}>
                    {saving ? t('common.saving') : t('supplier.save')}
                  </Button>
                </form>
              ) : (
                <dl className="text-label">
                  <InfoRow label={t('supplier.type')}>{t(`supplier.type.${supplierType}` as MessageKey)}</InfoRow>
                  {detail.raisonSociale ? (
                    <InfoRow label={t('supplier.raisonSociale')}>{String(detail.raisonSociale)}</InfoRow>
                  ) : null}
                  {detail.firstName || detail.lastName ? (
                    <InfoRow label={`${t('supplier.firstName')} / ${t('supplier.lastName')}`}>
                      {[detail.firstName, detail.lastName].filter(Boolean).join(' ')}
                    </InfoRow>
                  ) : null}
                  {detail.mf ? (
                    <InfoRow label={t('supplier.mf')}>
                      <span className="font-mono">{String(detail.mf)}</span>
                    </InfoRow>
                  ) : null}
                  {detail.rne ? (
                    <InfoRow label={t('supplier.rne')}>
                      <span className="font-mono">{String(detail.rne)}</span>
                    </InfoRow>
                  ) : null}
                  {contactLine ? <InfoRow label={t('supplier.contactName')}>{contactLine}</InfoRow> : null}
                  {detail.email ? <InfoRow label={t('supplier.email')}>{String(detail.email)}</InfoRow> : null}
                  {addressLine ? <InfoRow label={t('supplier.address')}>{addressLine}</InfoRow> : null}
                </dl>
              )}
            </FinanceSection>

            <div className="flex flex-col gap-4">
              <FinanceSection title={t('supplier.section.payment')}>
                <dl className="text-label">
                  <InfoRow label={t('supplier.paymentTerms')}>{String(detail.paymentTerms ?? '—')}</InfoRow>
                  <InfoRow label={t('supplier.preferredPayment')}>
                    {String(detail.preferredPaymentMethod ?? '—')}
                  </InfoRow>
                  <InfoRow label={t('supplier.rib')}>
                    <span className="inline-flex flex-wrap items-center gap-2">
                      <span className="font-mono text-body-sm">{ribDisplay}</span>
                      {canRevealRib && !ribFull && detail.rib == null ? (
                        <button
                          type="button"
                          className="text-button text-neutral-500 underline hover:text-neutral-800 dark:hover:text-neutral-200"
                          disabled={revealBusy}
                          onClick={async () => {
                            if (!token) return
                            setRevealBusy(true)
                            try {
                              const res = await revealFinanceSupplierRib(token, id)
                              setRibFull(res.rib)
                            } finally {
                              setRevealBusy(false)
                            }
                          }}
                        >
                          {t('supplier.ribShow')}
                        </button>
                      ) : null}
                    </span>
                  </InfoRow>
                  {nextDue ? (
                    <InfoRow label={t('supplier.nextDue')}>
                      <span className="inline-flex rounded-full bg-red-50 px-2 py-0.5 text-body-xs text-red-700 dark:bg-red-500/15 dark:text-red-300">
                        {String(nextDue.number ?? nextDue.id)} · {millimesToLabel(moneyMillimes(nextDue.owed))}
                      </span>
                    </InfoRow>
                  ) : null}
                </dl>
              </FinanceSection>

              <FinanceSection title={t('supplier.section.recentActivity')}>
                <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {recentHistory.length === 0 ? (
                    <li className="py-2 text-body-md text-neutral-500">{t('supplier.empty.recentActivity')}</li>
                  ) : (
                    recentHistory.map((h) => {
                      const action = String(h.action ?? '')
                      const actionKey = `activity.action.${action}` as MessageKey
                      const actionLabel = t(actionKey)
                      const label =
                        actionLabel !== actionKey
                          ? actionLabel
                          : h.description && h.description !== action
                            ? String(h.description)
                            : action
                      return (
                        <li
                          key={String(h.id)}
                          className="grid grid-cols-[10px_1fr_auto] items-start gap-2 py-2 text-body-md"
                        >
                          <span className="mt-1.5 size-2 rounded-full bg-neutral-400" aria-hidden />
                          <span>{label}</span>
                          <span className="text-label-sm text-neutral-500">
                            {h.occurredAt ? formatAppDateShort(h.occurredAt as string) : '—'}
                          </span>
                        </li>
                      )
                    })
                  )}
                </ul>
              </FinanceSection>
            </div>
          </div>
        </TabsContent>

        {token ? (
          <>
            <TabsContent value="purchases" className="mt-4">
              <SupplierPaginatedTab
                token={token}
                supplierId={id}
                tab="purchases"
                refreshKey={tabRefreshKey}
                rowKey={(p) => String(p.id)}
                columns={[
                  {
                    id: 'reference',
                    header: t('finance.col.reference'),
                    primary: true,
                    cell: (p) => String(p.number ?? p.id),
                  },
                  {
                    id: 'date',
                    header: t('finance.col.date'),
                    cell: (p) => formatAppDateTime(p.date as string),
                  },
                  {
                    id: 'status',
                    header: t('finance.col.status'),
                    cell: (p) =>
                      PURCHASE_STATUS_KEYS[String(p.status)]
                        ? t(PURCHASE_STATUS_KEYS[String(p.status)])
                        : String(p.status),
                  },
                  {
                    id: 'amount',
                    header: t('finance.col.amount'),
                    align: 'end',
                    cell: (p) => millimesToLabel(moneyMillimes(p.received)),
                  },
                ]}
                emptyAction={
                  <Button type="button" size="sm" asChild>
                    <Link to={`/app/products/achats?tab=bons&supplierId=${id}`}>
                      <Plus className="size-3.5" />
                      {t('supplier.action.newPo')}
                    </Link>
                  </Button>
                }
              />
            </TabsContent>

            <TabsContent value="receipts" className="mt-4">
              <SupplierPaginatedTab
                token={token}
                supplierId={id}
                tab="receipts"
                refreshKey={tabRefreshKey}
                rowKey={(r) => String(r.id)}
                columns={[
                  {
                    id: 'date',
                    header: t('finance.col.date'),
                    cell: (r) => formatAppDateTime(r.receivedAt as string),
                  },
                  {
                    id: 'reference',
                    header: t('finance.col.reference'),
                    primary: true,
                    cell: (r) => String(r.purchaseNumber ?? r.purchaseId),
                  },
                  {
                    id: 'note',
                    header: t('finance.col.note'),
                    cell: (r) => String(r.note ?? '—'),
                  },
                ]}
              />
            </TabsContent>

            <TabsContent value="payments" className="mt-4">
              <SupplierPaginatedTab
                token={token}
                supplierId={id}
                tab="payments"
                refreshKey={tabRefreshKey}
                rowKey={(p) => String(p.id)}
                columns={[
                  {
                    id: 'date',
                    header: t('finance.col.date'),
                    cell: (p) => formatAppDateTime(p.date as string),
                  },
                  {
                    id: 'amount',
                    header: t('finance.col.amount'),
                    align: 'end',
                    primary: true,
                    cell: (p) => millimesToLabel(moneyMillimes(p.amount)),
                  },
                  {
                    id: 'reference',
                    header: t('finance.col.reference'),
                    cell: (p) => String(p.reference ?? '—'),
                  },
                  {
                    id: 'note',
                    header: t('finance.col.note'),
                    cell: (p) => String(p.note ?? '—'),
                  },
                ]}
                emptyAction={
                  manage ? (
                    <Button type="button" size="sm" onClick={() => setPaymentOpen(true)}>
                      {t('supplier.action.payment')}
                    </Button>
                  ) : undefined
                }
              />
            </TabsContent>

            <TabsContent value="products" className="mt-4">
              <SupplierPaginatedTab
                token={token}
                supplierId={id}
                tab="products"
                refreshKey={tabRefreshKey}
                rowKey={(p) => String(p.variantId)}
                columns={[
                  {
                    id: 'name',
                    header: t('supplier.col.name'),
                    primary: true,
                    cell: (p) => String(p.label),
                  },
                  {
                    id: 'sku',
                    header: t('products.create.sku'),
                    cell: (p) => String(p.sku ?? '—'),
                  },
                  {
                    id: 'amount',
                    header: t('finance.col.amount'),
                    align: 'end',
                    cell: (p) =>
                      millimesToLabel(moneyMillimes(p.lastUnitCost ?? p.lastUnitCostMillimes)),
                  },
                ]}
              />
            </TabsContent>

            <TabsContent value="expenses" className="mt-4">
              <SupplierPaginatedTab
                token={token}
                supplierId={id}
                tab="expenses"
                refreshKey={tabRefreshKey}
                rowKey={(e) => String(e.id)}
                columns={[
                  {
                    id: 'date',
                    header: t('finance.col.date'),
                    cell: (e) => formatAppDateTime(e.date as string),
                  },
                  {
                    id: 'category',
                    header: t('finance.col.category'),
                    cell: (e) => String(e.category ?? '—'),
                  },
                  {
                    id: 'amount',
                    header: t('finance.col.amount'),
                    align: 'end',
                    cell: (e) => millimesToLabel(moneyMillimes(e.amount)),
                  },
                  {
                    id: 'note',
                    header: t('finance.col.note'),
                    cell: (e) => String(e.note ?? '—'),
                  },
                ]}
              />
            </TabsContent>

            <TabsContent value="documents" className="mt-4">
              <SupplierPaginatedTab
                token={token}
                supplierId={id}
                tab="documents"
                refreshKey={tabRefreshKey}
                rowKey={(d) => String(d.id)}
                columns={[
                  {
                    id: 'date',
                    header: t('finance.col.date'),
                    cell: (d) => formatAppDateTime(d.createdAt as string),
                  },
                  {
                    id: 'reference',
                    header: t('finance.col.reference'),
                    primary: true,
                    cell: (d) => (
                      <>
                        {t(`supplier.doc.${String(d.kind)}` as MessageKey)}
                        {d.fileName ? ` · ${String(d.fileName)}` : ''}
                      </>
                    ),
                  },
                  {
                    id: 'note',
                    header: t('finance.col.note'),
                    cell: (d) => String(d.note ?? '—'),
                  },
                ]}
                emptyAction={
                  manage ? (
                    <Button type="button" size="sm" onClick={() => setDocOpen(true)}>
                      <FilePlus className="size-3.5" />
                      {t('supplier.doc.upload')}
                    </Button>
                  ) : undefined
                }
              />
            </TabsContent>

            <TabsContent value="history" className="mt-4">
              <SupplierPaginatedTab
                token={token}
                supplierId={id}
                tab="history"
                refreshKey={tabRefreshKey}
                rowKey={(h) => String(h.id)}
                columns={[
                  {
                    id: 'date',
                    header: t('finance.col.date'),
                    cell: (h) => formatAppDateTime(h.occurredAt as string),
                  },
                  {
                    id: 'note',
                    header: t('finance.col.note'),
                    cell: (h) => {
                      const action = String(h.action ?? '')
                      const actionKey = `activity.action.${action}` as MessageKey
                      const actionLabel = t(actionKey)
                      return actionLabel !== actionKey
                        ? actionLabel
                        : h.description && h.description !== action
                          ? String(h.description)
                          : action
                    },
                  },
                ]}
              />
            </TabsContent>
          </>
        ) : null}
      </Tabs>

      {token ? (
        <SupplierPaymentModal
          open={paymentOpen}
          onOpenChange={setPaymentOpen}
          token={token}
          lockedSupplierId={id}
          lockedSupplierName={supplierName}
          onSaved={refreshTabs}
        />
      ) : null}

      {token && manage ? (
        <Modal
          open={docOpen}
          onOpenChange={(open) => {
            setDocOpen(open)
            if (!open) {
              setDocFile(null)
              setDocKind('INVOICE')
            }
          }}
        >
          <ModalContent size="md">
            <ModalHeader
              title={t('supplier.doc.upload')}
              icon={<FilePlus className="size-4 text-neutral-600" />}
              onClose={() => setDocOpen(false)}
            />
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                if (!token || !id || !docFile || docFile.kind !== 'file') return
                setDocBusy(true)
                try {
                  const file = docFile.file
                  const contentBase64 = await new Promise<string>((resolve, reject) => {
                    const reader = new FileReader()
                    reader.onload = () => {
                      const result = String(reader.result ?? '')
                      const comma = result.indexOf(',')
                      resolve(comma >= 0 ? result.slice(comma + 1) : result)
                    }
                    reader.onerror = () => reject(reader.error)
                    reader.readAsDataURL(file)
                  })
                  const uploaded = await uploadFinanceAttachment(token, {
                    fileName: file.name,
                    mimeType: file.type || 'application/pdf',
                    contentBase64,
                  })
                  await addFinanceSupplierDocument(token, id, {
                    kind: docKind,
                    attachmentId: uploaded.id,
                  })
                  setDocOpen(false)
                  setDocFile(null)
                  await refreshTabs()
                  setTab('documents')
                } finally {
                  setDocBusy(false)
                }
              }}
            >
              <ModalBody className="flex flex-col gap-4">
                <div>
                  <ModalFieldLabel>{t('finance.col.reference')}</ModalFieldLabel>
                  <Select value={docKind} onValueChange={setDocKind}>
                    <SelectTrigger className="mt-1 h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(['INVOICE', 'CONTRACT', 'PATENTE', 'OTHER'] as const).map((k) => (
                        <SelectItem key={k} value={k}>
                          {t(`supplier.doc.${k}` as MessageKey)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Dropzone
                  value={docFile}
                  onChange={setDocFile}
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  maxBytes={8 * 1024 * 1024}
                  title={t('supplier.doc.upload')}
                  hint={t('supplier.doc.hint')}
                />
              </ModalBody>
              <ModalFooter
                cancelLabel={t('common.cancel')}
                onCancel={() => setDocOpen(false)}
                confirmLabel={docBusy ? t('common.saving') : t('supplier.doc.upload')}
                confirmType="submit"
                confirmDisabled={docBusy || !docFile || docFile.kind !== 'file'}
                confirmLoading={docBusy}
              />
            </form>
          </ModalContent>
        </Modal>
      ) : null}
    </div>
  )
}