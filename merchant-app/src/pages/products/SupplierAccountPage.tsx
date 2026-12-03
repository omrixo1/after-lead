import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { MessageCircle, Phone } from 'lucide-react'
import { KpiCard } from '@afterlead/ui'
import { Skeleton } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  archiveFinanceSupplier,
  fetchFinanceSupplier,
  fetchSupplierTab,
  millimesToLabel,
  revealFinanceSupplierRib,
  updateFinanceSupplier,
} from '@/lib/finance-api'
import { formatAppDateTime } from '@/lib/date-format'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import {
  FINANCE_KPI_GRID,
  FinanceEmpty,
  FinanceField,
  FinanceMoneyKpi,
  FinanceSection,
  FinanceSkeleton,
  FinanceTable,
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

function SupplierPaginatedTab({
  token,
  supplierId,
  tab,
  headers,
  children,
}: {
  token: string
  supplierId: string
  tab: SupplierTab
  headers: string[]
  children: (items: Array<Record<string, unknown>>) => ReactNode
}) {
  const { t } = useI18n()
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [items, setItems] = useState<Array<Record<string, unknown>>>([])
  const [loading, setLoading] = useState(true)
  const pageSize = 20
  const pageCount = Math.max(1, Math.ceil(total / pageSize))

  useEffect(() => {
    setLoading(true)
    void fetchSupplierTab(token, supplierId, tab, page, pageSize).then((raw) => {
      const data = raw as { total?: number; items?: Array<Record<string, unknown>> }
      setTotal(data.total ?? 0)
      setItems(data.items ?? [])
      setLoading(false)
    })
  }, [token, supplierId, tab, page])

  return (
    <div className="flex flex-col gap-3">
      {loading ? (
        <Skeleton className="h-40 w-full rounded-xl" />
      ) : items.length === 0 ? (
        <FinanceEmpty title={t('finance.empty.suppliers')} description={t('finance.empty.suppliersDesc')} />
      ) : (
        <>
          <FinanceTable headers={headers}>{children(items)}</FinanceTable>
          {total > pageSize ? (
            <div className="flex items-center justify-between gap-2 text-[13px]">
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
  const { token, user } = useAuth()
  const { ok, manage } = useProcurementGate(token ?? null)
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null)
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [ribFull, setRibFull] = useState<string | null>(null)
  const [revealBusy, setRevealBusy] = useState(false)
  const [tab, setTab] = useState('overview')

  const [editPaymentTerms, setEditPaymentTerms] = useState('')
  const [editPreferredPayment, setEditPreferredPayment] = useState('')
  const [editNote, setEditNote] = useState('')
  const [editAddress, setEditAddress] = useState('')
  const [editContactName, setEditContactName] = useState('')
  const [editPhone, setEditPhone] = useState('')

  const canRevealRib =
    user?.membershipRole === 'OWNER' || user?.membershipRole === 'TENANT_ADMIN'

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

  useEffect(() => {
    void reload()
  }, [reload])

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

  return (
    <div className="flex flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            to="/app/products/achats?tab=fournisseurs"
            className="text-[12px] font-medium text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
          >
            ← {t('nav.tab.fournisseurs')}
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-semibold tracking-tight">{String(detail.name)}</h1>
            <span className="rounded-full border border-neutral-200 px-2 py-0.5 text-[11px] font-medium dark:border-neutral-700">
              {t(`supplier.type.${supplierType}` as MessageKey)}
            </span>
            {detail.activite ? (
              <span className="text-[13px] text-neutral-500">{String(detail.activite)}</span>
            ) : null}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-neutral-600 dark:text-neutral-400">
            {detail.mf ? (
              <span>
                {t('supplier.mf')}: {String(detail.mf)}
              </span>
            ) : null}
            {phone ? <span>{t('supplier.phone')}: {phone}</span> : null}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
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
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" size="sm" asChild>
            <Link to="/app/products/achats?tab=bons">{t('supplier.action.newPo')}</Link>
          </Button>
          <Button type="button" variant="secondary" size="sm" asChild>
            <Link to="/app/finance?tab=fournisseurs-a-payer">{t('supplier.action.payment')}</Link>
          </Button>
          {manage ? (
            <>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setEditing((e) => !e)
                }}
              >
                {t('supplier.action.edit')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={async () => {
                  if (!token) return
                  await archiveFinanceSupplier(token, id)
                  navigate('/app/products/achats?tab=fournisseurs')
                }}
              >
                {t('supplier.action.archive')}
              </Button>
            </>
          ) : null}
        </div>
      </div>

      <div className={FINANCE_KPI_GRID}>
        <FinanceMoneyKpi label={t('supplier.kpi.purchased')} millimes={kpis.purchased} />
        <FinanceMoneyKpi label={t('supplier.kpi.paid')} millimes={kpis.paid} tone="positive" />
        <FinanceMoneyKpi
          label={t('supplier.kpi.owed')}
          millimes={kpis.owed}
          tone={kpis.owed > 0 ? 'negative' : 'neutral'}
        />
        <KpiCard
          className="h-full"
          label={t('supplier.kpi.lastPurchase')}
          value={0}
          format={() => (kpis.lastPurchaseAt ? formatAppDateTime(kpis.lastPurchaseAt) : '—')}
        />
        <KpiCard
          className="h-full"
          label={t('supplier.kpi.lead')}
          value={0}
          format={() =>
            kpis.avgLeadDays != null
              ? t('supplier.kpi.leadDays', { n: String(kpis.avgLeadDays) })
              : '—'
          }
        />
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="h-auto flex-wrap justify-start gap-1 bg-transparent p-0">
          <TabsTrigger value="overview" className="text-[13px]">
            {t('supplier.tab.overview')}
          </TabsTrigger>
          {TAB_UI.map((x) => (
            <TabsTrigger key={x.id} value={x.id} className="text-[13px]">
              {t(x.labelKey)}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="overview" className="mt-4">
          <FinanceSection title={t('supplier.tab.overview')}>
            <div className="grid gap-4 md:grid-cols-2">
              <dl className="space-y-2 text-[13px]">
                <div>
                  <dt className="text-neutral-500">{t('supplier.type')}</dt>
                  <dd>{t(`supplier.type.${supplierType}` as MessageKey)}</dd>
                </div>
                {detail.raisonSociale ? (
                  <div>
                    <dt className="text-neutral-500">{t('supplier.raisonSociale')}</dt>
                    <dd>{String(detail.raisonSociale)}</dd>
                  </div>
                ) : null}
                {detail.firstName || detail.lastName ? (
                  <div>
                    <dt className="text-neutral-500">{t('supplier.firstName')} / {t('supplier.lastName')}</dt>
                    <dd>
                      {[detail.firstName, detail.lastName].filter(Boolean).join(' ')}
                    </dd>
                  </div>
                ) : null}
                {detail.nomCommercial ? (
                  <div>
                    <dt className="text-neutral-500">{t('supplier.nomCommercial')}</dt>
                    <dd>{String(detail.nomCommercial)}</dd>
                  </div>
                ) : null}
                {detail.governorate ? (
                  <div>
                    <dt className="text-neutral-500">{t('supplier.filter.governorate')}</dt>
                    <dd>{String(detail.governorate)}</dd>
                  </div>
                ) : null}
              </dl>
              <dl className="space-y-2 text-[13px]">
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
                  <>
                    <div>
                      <dt className="text-neutral-500">{t('supplier.paymentTerms')}</dt>
                      <dd>{String(detail.paymentTerms ?? '—')}</dd>
                    </div>
                    <div>
                      <dt className="text-neutral-500">{t('supplier.preferredPayment')}</dt>
                      <dd>{String(detail.preferredPaymentMethod ?? '—')}</dd>
                    </div>
                    <div>
                      <dt className="text-neutral-500">{t('supplier.rib')}</dt>
                      <dd className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[12px]">{ribDisplay}</span>
                        {canRevealRib && !ribFull && detail.rib == null ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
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
                            {t('supplier.ribReveal')}
                          </Button>
                        ) : null}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-neutral-500">{t('supplier.contactName')}</dt>
                      <dd>{String(detail.contactName ?? '—')}</dd>
                    </div>
                    <div>
                      <dt className="text-neutral-500">{t('supplier.address')}</dt>
                      <dd>{String(detail.address ?? '—')}</dd>
                    </div>
                    <div>
                      <dt className="text-neutral-500">{t('supplier.note')}</dt>
                      <dd>{String(detail.note ?? '—')}</dd>
                    </div>
                  </>
                )}
              </dl>
            </div>
          </FinanceSection>
        </TabsContent>

        {token ? (
          <>
            <TabsContent value="purchases" className="mt-4">
              <SupplierPaginatedTab
                token={token}
                supplierId={id}
                tab="purchases"
                headers={[
                  t('finance.col.reference'),
                  t('finance.col.date'),
                  t('finance.col.status'),
                  t('finance.col.amount'),
                ]}
              >
                {(items) =>
                  items.map((p) => (
                    <tr key={String(p.id)}>
                      <td className="py-3 pe-3 font-medium">{String(p.number ?? p.id)}</td>
                      <td className="py-3 pe-3 tabular-nums">{formatAppDateTime(p.date as string)}</td>
                      <td className="py-3 pe-3">
                        {PURCHASE_STATUS_KEYS[String(p.status)]
                          ? t(PURCHASE_STATUS_KEYS[String(p.status)])
                          : String(p.status)}
                      </td>
                      <td className="py-3 tabular-nums">{millimesToLabel(moneyMillimes(p.received))}</td>
                    </tr>
                  ))
                }
              </SupplierPaginatedTab>
            </TabsContent>

            <TabsContent value="receipts" className="mt-4">
              <SupplierPaginatedTab
                token={token}
                supplierId={id}
                tab="receipts"
                headers={[t('finance.col.date'), t('finance.col.reference'), t('finance.col.note')]}
              >
                {(items) =>
                  items.map((r) => (
                    <tr key={String(r.id)}>
                      <td className="py-3 pe-3 tabular-nums">{formatAppDateTime(r.receivedAt as string)}</td>
                      <td className="py-3 pe-3">{String(r.purchaseNumber ?? r.purchaseId)}</td>
                      <td className="py-3">{String(r.note ?? '—')}</td>
                    </tr>
                  ))
                }
              </SupplierPaginatedTab>
            </TabsContent>

            <TabsContent value="payments" className="mt-4">
              <SupplierPaginatedTab
                token={token}
                supplierId={id}
                tab="payments"
                headers={[t('finance.col.date'), t('finance.col.amount'), t('finance.col.reference'), t('finance.col.note')]}
              >
                {(items) =>
                  items.map((p) => (
                    <tr key={String(p.id)}>
                      <td className="py-3 pe-3 tabular-nums">{formatAppDateTime(p.date as string)}</td>
                      <td className="py-3 pe-3 tabular-nums font-medium">{millimesToLabel(moneyMillimes(p.amount))}</td>
                      <td className="py-3 pe-3">{String(p.reference ?? '—')}</td>
                      <td className="py-3">{String(p.note ?? '—')}</td>
                    </tr>
                  ))
                }
              </SupplierPaginatedTab>
            </TabsContent>

            <TabsContent value="products" className="mt-4">
              <SupplierPaginatedTab
                token={token}
                supplierId={id}
                tab="products"
                headers={[t('supplier.col.name'), t('products.create.sku'), t('finance.col.amount')]}
              >
                {(items) =>
                  items.map((p) => (
                    <tr key={String(p.variantId)}>
                      <td className="py-3 pe-3 font-medium">{String(p.label)}</td>
                      <td className="py-3 pe-3 text-neutral-500">{String(p.sku ?? '—')}</td>
                      <td className="py-3 tabular-nums">
                        {millimesToLabel(moneyMillimes(p.lastUnitCost ?? p.lastUnitCostMillimes))}
                      </td>
                    </tr>
                  ))
                }
              </SupplierPaginatedTab>
            </TabsContent>

            <TabsContent value="expenses" className="mt-4">
              <SupplierPaginatedTab
                token={token}
                supplierId={id}
                tab="expenses"
                headers={[t('finance.col.date'), t('finance.col.category'), t('finance.col.amount'), t('finance.col.note')]}
              >
                {(items) =>
                  items.map((e) => (
                    <tr key={String(e.id)}>
                      <td className="py-3 pe-3 tabular-nums">{formatAppDateTime(e.date as string)}</td>
                      <td className="py-3 pe-3">{String(e.category ?? '—')}</td>
                      <td className="py-3 pe-3 tabular-nums">{millimesToLabel(moneyMillimes(e.amount))}</td>
                      <td className="py-3">{String(e.note ?? '—')}</td>
                    </tr>
                  ))
                }
              </SupplierPaginatedTab>
            </TabsContent>

            <TabsContent value="documents" className="mt-4">
              <SupplierPaginatedTab
                token={token}
                supplierId={id}
                tab="documents"
                headers={[t('finance.col.date'), t('finance.col.reference'), t('finance.col.note')]}
              >
                {(items) =>
                  items.map((d) => (
                    <tr key={String(d.id)}>
                      <td className="py-3 pe-3 tabular-nums">{formatAppDateTime(d.createdAt as string)}</td>
                      <td className="py-3 pe-3">
                        {t(`supplier.doc.${String(d.kind)}` as MessageKey)}
                        {d.fileName ? ` · ${String(d.fileName)}` : ''}
                      </td>
                      <td className="py-3">{String(d.note ?? '—')}</td>
                    </tr>
                  ))
                }
              </SupplierPaginatedTab>
            </TabsContent>

            <TabsContent value="history" className="mt-4">
              <SupplierPaginatedTab
                token={token}
                supplierId={id}
                tab="history"
                headers={[t('finance.col.date'), t('finance.col.note')]}
              >
                {(items) =>
                  items.map((h) => {
                    const action = String(h.action ?? '')
                    const actionKey = `activity.action.${action}` as MessageKey
                    const actionLabel = t(actionKey)
                    return (
                      <tr key={String(h.id)}>
                        <td className="py-3 pe-3 tabular-nums">{formatAppDateTime(h.occurredAt as string)}</td>
                        <td className="py-3">{String(h.description ?? actionLabel ?? action)}</td>
                      </tr>
                    )
                  })
                }
              </SupplierPaginatedTab>
            </TabsContent>
          </>
        ) : null}
      </Tabs>
    </div>
  )
}