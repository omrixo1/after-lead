import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { Building2, ChevronRight, Plus, FileDown, Send, PackageCheck } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { StickyTableShell, useStickyTableChrome } from '@/components/layout/StickyTableShell'
import { GovernorateCombobox } from '@/components/address/GovernorateCombobox'
import { DelegationCombobox } from '@/components/address/DelegationCombobox'
import {
  APP_SEARCH_INPUT_PROPS,
  Button,
  FilterSelect,
  FilterSelectItem,
  SegmentedControl,
  initialsOf,
} from '@afterlead/ui'
import { normalizeSupplierMfInput } from '@/lib/supplier-mf'
import {
  checkFinanceSupplierMf,
  createFinancePurchase,
  createFinanceSupplier,
  fetchFinancePurchase,
  fetchFinancePurchases,
  fetchFinanceReceipts,
  fetchFinanceSuppliers,
  fetchFinanceSuppliersSummary,
  fetchPurchaseSuggestions,
  millimesToLabel,
  receiveFinancePurchase,
  sendFinancePurchase,
  type FinanceSupplierMfCheck,
  type FinanceSuppliersSummary,
} from '@/lib/finance-api'
import { formatAppDateShort } from '@/lib/date-format'
import {
  SUPPLIER_ACTIVITIES,
  SUPPLIER_ACTIVITY_OTHER,
  SUPPLIER_PAYMENT_TERMS,
  SUPPLIER_PAYMENT_TERM_CUSTOM,
} from '@/lib/supplier-constants'
import { stableLogoColor } from '@/lib/workspace-logo-color'
import { fetchWarehouses, type VariantSearchHit } from '@/lib/inventory-api'
import { SearchResults } from '@/components/ui/search-results'
import { useVariantSearch } from '@/lib/use-variant-search'
import { operationalWarehouses } from '@/lib/wms-warehouse'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useMyAccess } from '@/lib/use-my-access'
import { cn } from '@/lib/utils'
import { IndexTable as DataTable, DataTableIdentity, type DataTableColumn } from '@afterlead/ui'
import {
  FinanceEmpty,
  FinanceField,
  FinanceSection,
  FinanceSkeleton,
  financeInputClass,
} from '@/pages/finance/finance-ui'
import { Input } from '@/components/ui/input'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'

const STATUS_KEYS: Record<string, string> = {
  DRAFT: 'procurement.status.draft',
  SENT: 'procurement.status.sent',
  PARTIALLY_RECEIVED: 'procurement.status.partial',
  RECEIVED: 'procurement.status.received',
  CLOSED: 'procurement.status.closed',
  CANCELLED: 'procurement.status.cancelled',
}

export function useProcurementGate(token: string | null) {
  const { can } = useMyAccess(token)
  const { user } = useAuth()
  const ok =
    can('procurement.view') ||
    user?.membershipRole === 'OWNER' ||
    user?.membershipRole === 'TENANT_ADMIN'
  const manage =
    can('procurement.manage') ||
    user?.membershipRole === 'OWNER' ||
    user?.membershipRole === 'TENANT_ADMIN'
  return { ok, manage }
}

/** Combobox variante (même API que Réception de stock). */
function VariantCombobox({
  token,
  onPick,
}: {
  token: string
  onPick: (hit: VariantSearchHit) => void
}) {
  const { t } = useI18n()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)

  const search = useVariantSearch({
    token,
    query: q,
    stockable: true,
    enabled: open || q.trim().length > 0,
  })
  const hits = search.items
  const panelOpen = open && q.trim().length > 0

  return (
    <Popover open={panelOpen} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <input
          type="search"
          name="app-search"
          autoComplete="off"
          className={financeInputClass}
          placeholder={t('productsUi.procurement.searchPh')}
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
        />
      </PopoverAnchor>
      <PopoverContent
        className="w-[360px] p-1"
        align="start"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onInteractOutside={(event) => {
          if ((event.target as HTMLElement | null)?.closest('[data-slot="popover-anchor"]')) event.preventDefault()
        }}
      >
        <SearchResults
          query={q}
          isPending={search.isPending}
          isFetching={search.isFetching}
          isFetched={search.isFetched}
          itemCount={hits.length}
          isError={search.isError}
          onRetry={() => void search.refetch()}
          rowKind="product"
          listProps={{ className: 'max-h-56 overflow-auto' }}
        >
          {hits.map((h) => (
            <li key={h.id}>
              <button
                type="button"
                className="flex w-full flex-col rounded-md px-2 py-1.5 text-start text-body-md hover:bg-neutral-100 dark:hover:bg-neutral-800"
                onClick={() => {
                  onPick(h)
                  setQ('')
                  setOpen(false)
                }}
              >
                <span className="font-medium">{h.product.title}</span>
                <span className="text-neutral-500">
                  {[h.title, h.sku].filter(Boolean).join(' · ')}
                </span>
              </button>
            </li>
          ))}
        </SearchResults>
      </PopoverContent>
    </Popover>
  )
}

function supplierMoneyMillimes(v: unknown): number {
  if (v == null) return 0
  if (typeof v === 'number') return v
  return Number((v as { amountMillimes?: number }).amountMillimes) || 0
}

type SupplierListChip = 'all' | 'owed' | 'archived'

function SupplierAvatar({ name }: { name: string }) {
  const initials = initialsOf(name).slice(0, 2).toUpperCase()
  return (
    <span
      className="flex size-8 shrink-0 items-center justify-center rounded-lg text-body-sm text-white"
      style={{ backgroundColor: stableLogoColor(name) }}
      aria-hidden
    >
      {initials}
    </span>
  )
}

function supplierActivityLabel(t: (k: MessageKey) => string, a: string): string {
  const key = `supplier.activity.${a}` as MessageKey
  const translated = t(key)
  return translated === key ? a : translated
}

function supplierPaymentTermLabel(t: (k: MessageKey) => string, term: string): string {
  const key = `supplier.paymentTerm.${term}` as MessageKey
  const translated = t(key)
  return translated === key ? term : translated
}

export function SuppliersPage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { token } = useAuth()
  const { ok, manage } = useProcurementGate(token)
  const govFilterId = 'supplier-list-gov-filter'
  const govCreateId = 'supplier-create-gov'
  const delCreateId = 'supplier-create-del'

  const [rows, setRows] = useState<Array<Record<string, unknown>>>([])
  const [summary, setSummary] = useState<FinanceSuppliersSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [activiteFilter, setActiviteFilter] = useState('')
  const [governorateFilter, setGovernorateFilter] = useState('')
  const [listChip, setListChip] = useState<SupplierListChip>('all')
  const [createOpen, setCreateOpen] = useState(false)
  const [createBusy, setCreateBusy] = useState(false)

  useEffect(() => {
    if (searchParams.get('new') !== '1' || !manage) return
    setCreateOpen(true)
    const next = new URLSearchParams(searchParams)
    next.delete('new')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams, manage])

  const [supplierType, setSupplierType] = useState<'SOCIETE' | 'PERSONNE'>('SOCIETE')
  const [raisonSociale, setRaisonSociale] = useState('')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [nomCommercial, setNomCommercial] = useState('')
  const [activite, setActivite] = useState('')
  const [activiteOther, setActiviteOther] = useState('')
  const [mf, setMf] = useState('')
  const [mfCheck, setMfCheck] = useState<FinanceSupplierMfCheck | null>(null)
  const [phone, setPhone] = useState('')
  const [contactName, setContactName] = useState('')
  const [paymentTermsPreset, setPaymentTermsPreset] = useState('')
  const [paymentTermsCustom, setPaymentTermsCustom] = useState('')
  const [governorate, setGovernorate] = useState('')
  const [delegation, setDelegation] = useState('')

  const owedOnly = listChip === 'owed'
  const listStatus = listChip === 'archived' ? 'ARCHIVED' : 'ACTIVE'

  const reload = useCallback(async () => {
    if (!token) return
    setLoading(true)
    try {
      const [data, sum] = await Promise.all([
        fetchFinanceSuppliers(token, {
          q: q.trim() || undefined,
          activite: activiteFilter || undefined,
          governorate: governorateFilter.trim() || undefined,
          owedOnly: owedOnly || undefined,
          status: listStatus,
        }),
        fetchFinanceSuppliersSummary(token),
      ])
      setRows(data as Array<Record<string, unknown>>)
      setSummary(sum)
    } finally {
      setLoading(false)
    }
  }, [token, q, activiteFilter, governorateFilter, owedOnly, listStatus])

  useEffect(() => {
    const id = window.setTimeout(() => {
      void reload()
    }, 250)
    return () => window.clearTimeout(id)
  }, [reload])

  useEffect(() => {
    if (!token || !mf.trim()) {
      setMfCheck(null)
      return
    }
    const id = window.setTimeout(() => {
      void checkFinanceSupplierMf(token, mf.trim()).then(setMfCheck).catch(() => setMfCheck(null))
    }, 350)
    return () => window.clearTimeout(id)
  }, [token, mf])

  const resetCreateForm = () => {
    setSupplierType('SOCIETE')
    setRaisonSociale('')
    setFirstName('')
    setLastName('')
    setNomCommercial('')
    setActivite('')
    setActiviteOther('')
    setMf('')
    setMfCheck(null)
    setPhone('')
    setContactName('')
    setPaymentTermsPreset('')
    setPaymentTermsCustom('')
    setGovernorate('')
    setDelegation('')
  }

  const resolvedActivite =
    activite === SUPPLIER_ACTIVITY_OTHER ? activiteOther.trim() : activite.trim()

  const resolvedPaymentTerms =
    paymentTermsPreset === SUPPLIER_PAYMENT_TERM_CUSTOM
      ? paymentTermsCustom.trim()
      : paymentTermsPreset.trim()

  const canSubmitCreate =
    supplierType === 'SOCIETE'
      ? raisonSociale.trim().length > 0
      : firstName.trim().length > 0 && lastName.trim().length > 0

  const mfBlocksCreate = Boolean(mfCheck?.conflict && !mfCheck.archived)
  const chrome = useStickyTableChrome()

  const supplierColumns = useMemo<Array<DataTableColumn<Record<string, unknown>>>>(
    () => [
      {
        id: 'supplier',
        header: t('supplier.col.supplier'),
        primary: true,
        hasSubtitle: true,
        sortValue: (s) => String(s.name),
        cell: (s) => {
          const name = String(s.name)
          const type = String(s.type ?? 'SOCIETE')
          return (
            <DataTableIdentity
              name={name}
              avatar={<SupplierAvatar name={name} />}
              subtitle={
                type === 'PERSONNE' ? (
                  t('supplier.personPhysique')
                ) : s.mf ? (
                  <span className="font-mono">MF {String(s.mf)}</span>
                ) : (
                  '—'
                )
              }
            />
          )
        },
      },
      {
        id: 'activite',
        header: t('supplier.col.activite'),
        sortValue: (s) => String(s.activite ?? ''),
        cell: (s) =>
          s.activite ? (
            <span className="inline-flex rounded-full bg-neutral-100 px-2 py-0.5 text-body-xs text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
              {supplierActivityLabel(t, String(s.activite))}
            </span>
          ) : (
            '—'
          ),
      },
      {
        id: 'phone',
        header: t('supplier.col.phone'),
        sortValue: (s) => String(s.phone ?? ''),
        cell: (s) => String(s.phone ?? '—'),
      },
      {
        id: 'governorate',
        header: t('supplier.col.governorate'),
        sortValue: (s) => String(s.governorate ?? ''),
        cell: (s) => String(s.governorate ?? '—'),
      },
      {
        id: 'purchased',
        header: t('supplier.col.purchased'),
        align: 'end',
        sortValue: (s) => supplierMoneyMillimes(s.purchased),
        cell: (s) => millimesToLabel(supplierMoneyMillimes(s.purchased)),
      },
      {
        id: 'owed',
        header: t('supplier.col.owed'),
        align: 'end',
        sortValue: (s) => supplierMoneyMillimes(s.owed),
        cell: (s) => {
          const owed = supplierMoneyMillimes(s.owed)
          return (
            <span
              className={cn(
                'font-medium',
                owed > 0 ? 'text-red-600 dark:text-red-400' : 'text-neutral-500',
              )}
            >
              {millimesToLabel(owed)}
            </span>
          )
        },
      },
      {
        id: 'lastPurchase',
        header: t('supplier.col.lastPurchase'),
        sortValue: (s) => String(s.lastPurchaseAt ?? ''),
        cell: (s) => (s.lastPurchaseAt ? formatAppDateShort(s.lastPurchaseAt as string) : '—'),
      },
      {
        id: 'chevron',
        header: '',
        secondary: false,
        cell: () => <ChevronRight className="size-4 text-neutral-400" aria-hidden />,
      },
    ],
    [t],
  )

  if (!ok) return <Navigate to="/app" replace />
  if (loading && rows.length === 0 && !summary) return <FinanceSkeleton />

  const chipClass = (active: boolean) =>
    cn(
      'rounded-full border px-2.5 py-1 text-body-sm transition-colors',
      active
        ? 'border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900'
        : 'border-neutral-200 bg-surface-2 text-neutral-600 hover:border-neutral-300 dark:border-neutral-700 dark:text-neutral-300',
    )

  return (
    <StickyTableShell className="min-h-0 flex-1" contentClassName="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {manage ? (
          <>
            <Button type="button" variant="secondary" size="sm" asChild>
              <Link to="/app/products/achats?tab=bons">
                <Plus className="size-3.5" />
                {t('supplier.newPoHeader')}
              </Link>
            </Button>
            <Button type="button" variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="size-3.5" />
              {t('supplier.new')}
            </Button>
          </>
        ) : null}
      </div>

      <section className="overflow-hidden rounded-xl border border-surface-border bg-surface-2 shadow-card">
        <div className="grid grid-cols-2 sm:grid-cols-4 [&>div]:border-e [&>div]:border-neutral-100 [&>div:nth-child(2n)]:border-e-0 sm:[&>div:nth-child(2n)]:border-e sm:[&>div:last-child]:border-e-0 dark:[&>div]:border-neutral-800">
          <div className="px-3.5 py-3">
            <p className="text-body-sm text-neutral-500 dark:text-neutral-400">{t('supplier.kpi.activeSuppliers')}</p>
            <p className="mt-1 text-chart-value tabular-nums text-neutral-900 dark:text-neutral-50">
              {summary?.activeCount ?? '—'}
            </p>
          </div>
          <div className="px-3.5 py-3">
            <p className="text-body-sm text-neutral-500 dark:text-neutral-400">{t('supplier.kpi.purchasedMonth')}</p>
            <p className="mt-1 text-chart-value tabular-nums text-neutral-900 dark:text-neutral-50">
              {summary ? millimesToLabel(summary.purchasedThisMonthMillimes) : '—'}
            </p>
          </div>
          <div className="px-3.5 py-3">
            <p className="text-body-sm text-neutral-500 dark:text-neutral-400">{t('supplier.kpi.totalOwed')}</p>
            <p
              className={cn(
                'mt-1 text-chart-value tabular-nums',
                (summary?.totalOwedMillimes ?? 0) > 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-neutral-900 dark:text-neutral-50',
              )}
            >
              {summary ? millimesToLabel(summary.totalOwedMillimes) : '—'}
            </p>
          </div>
          <div className="px-3.5 py-3">
            <p className="text-body-sm text-neutral-500 dark:text-neutral-400">{t('supplier.kpi.pendingReceipts')}</p>
            <p className="mt-1 text-chart-value tabular-nums text-neutral-900 dark:text-neutral-50">
              {summary?.pendingReceiptCount ?? '—'}
            </p>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-surface-border bg-surface-2 shadow-card">
        <div className="p-4">
        {rows.length === 0 ? (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-neutral-100 pb-3 dark:border-neutral-800">
              <Input
                {...APP_SEARCH_INPUT_PROPS}
                className="h-9 max-w-[300px] flex-1 text-body-md"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t('supplier.search')}
              />
              <button type="button" className={chipClass(listChip === 'all')} onClick={() => setListChip('all')}>
                {t('supplier.filter.chipAll')} {summary?.activeCount != null ? summary.activeCount : ''}
              </button>
              <button type="button" className={chipClass(listChip === 'owed')} onClick={() => setListChip('owed')}>
                {t('supplier.filter.chipOwed')} {summary?.owedCount != null ? summary.owedCount : ''}
              </button>
              <button
                type="button"
                className={chipClass(listChip === 'archived')}
                onClick={() => setListChip('archived')}
              >
                {t('supplier.filter.chipArchived')} {summary?.archivedCount != null ? summary.archivedCount : ''}
              </button>
              <div className="ms-auto flex flex-wrap items-center gap-2">
                <FilterSelect
                  value={activiteFilter}
                  onValueChange={setActiviteFilter}
                  aria-label={t('supplier.filter.activite')}
                  placeholder={t('supplier.filter.activite')}
                  className="w-[150px]"
                >
                  <FilterSelectItem value="">{t('supplier.filter.activite')}</FilterSelectItem>
                  {SUPPLIER_ACTIVITIES.map((a) => (
                    <FilterSelectItem key={a} value={a}>
                      {supplierActivityLabel(t, a)}
                    </FilterSelectItem>
                  ))}
                </FilterSelect>
                <div className="w-[160px]">
                  <GovernorateCombobox
                    id={govFilterId}
                    value={governorateFilter}
                    onChange={setGovernorateFilter}
                    placeholder={t('supplier.filter.governorate')}
                  />
                </div>
              </div>
            </div>
            <FinanceEmpty
              title={t('supplier.empty.list')}
              description={t('supplier.empty.listDesc')}
              action={
                manage ? (
                  <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
                    <Plus className="size-3.5" />
                    {t('supplier.new')}
                  </Button>
                ) : undefined
              }
            />
          </>
        ) : (
          <>
            <div
              ref={chrome.stickyChromeRef}
              className={cn(
                'sticky z-20 bg-surface-2 transition-[box-shadow,border-color] duration-150',
                chrome.stickyChromeStuck &&
                  'shadow-[0_1px_0_rgba(0,0,0,0.06)] dark:shadow-[0_1px_0_rgba(0,0,0,0.35)]',
              )}
              style={{ top: chrome.stickyTop }}
            >
              <div
                ref={chrome.toolbarRowRef}
                className="-mx-4 -mt-4 flex flex-wrap items-center gap-2 border-b border-neutral-100 px-4 py-3.5 dark:border-neutral-800"
              >
                <Input
                  {...APP_SEARCH_INPUT_PROPS}
                  className="h-9 max-w-[300px] flex-1 text-body-md"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={t('supplier.search')}
                />
                <button type="button" className={chipClass(listChip === 'all')} onClick={() => setListChip('all')}>
                  {t('supplier.filter.chipAll')} {summary?.activeCount != null ? summary.activeCount : ''}
                </button>
                <button type="button" className={chipClass(listChip === 'owed')} onClick={() => setListChip('owed')}>
                  {t('supplier.filter.chipOwed')} {summary?.owedCount != null ? summary.owedCount : ''}
                </button>
                <button
                  type="button"
                  className={chipClass(listChip === 'archived')}
                  onClick={() => setListChip('archived')}
                >
                  {t('supplier.filter.chipArchived')} {summary?.archivedCount != null ? summary.archivedCount : ''}
                </button>
                <div className="ms-auto flex flex-wrap items-center gap-2">
                  <FilterSelect
                    value={activiteFilter}
                    onValueChange={setActiviteFilter}
                    aria-label={t('supplier.filter.activite')}
                    placeholder={t('supplier.filter.activite')}
                    className="w-[150px]"
                  >
                    <FilterSelectItem value="">{t('supplier.filter.activite')}</FilterSelectItem>
                    {SUPPLIER_ACTIVITIES.map((a) => (
                      <FilterSelectItem key={a} value={a}>
                        {supplierActivityLabel(t, a)}
                      </FilterSelectItem>
                    ))}
                  </FilterSelect>
                  <div className="w-[160px]">
                    <GovernorateCombobox
                      id={govFilterId}
                      value={governorateFilter}
                      onChange={setGovernorateFilter}
                      placeholder={t('supplier.filter.governorate')}
                    />
                  </div>
                </div>
              </div>
            </div>
            <DataTable
              rows={rows}
              columns={supplierColumns}
              rowKey={(s) => String(s.id)}
              onRowClick={(s) => navigate(`/app/products/achats/fournisseurs/${String(s.id)}`)}
              aria-label={t('nav.tab.fournisseurs')}
              className="rounded-none border-0 shadow-none"
              pageSize={50}
            />
          </>
        )}
        </div>
      </section>

      <Modal
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open)
          if (!open) resetCreateForm()
        }}
      >
        <ModalContent size="md">
          <ModalHeader
            title={t('supplier.createTitle')}
            description={t('supplier.createDesc')}
            icon={<Building2 className="size-4 text-neutral-600" />}
            onClose={() => {
              setCreateOpen(false)
              resetCreateForm()
            }}
          />
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (!token || !canSubmitCreate || mfBlocksCreate) return
              setCreateBusy(true)
              try {
                const created = (await createFinanceSupplier(token, {
                  type: supplierType,
                  raisonSociale: supplierType === 'SOCIETE' ? raisonSociale.trim() : undefined,
                  firstName: supplierType === 'PERSONNE' ? firstName.trim() : undefined,
                  lastName: supplierType === 'PERSONNE' ? lastName.trim() : undefined,
                  nomCommercial: nomCommercial.trim() || undefined,
                  activite: resolvedActivite || undefined,
                  mf: mf.trim() || undefined,
                  phone: phone.trim() || undefined,
                  contactName: contactName.trim() || undefined,
                  paymentTerms: resolvedPaymentTerms || undefined,
                  governorate: governorate.trim() || undefined,
                  delegation: delegation.trim() || undefined,
                })) as { id: string }
                setCreateOpen(false)
                resetCreateForm()
                navigate(`/app/products/achats/fournisseurs/${created.id}`)
              } finally {
                setCreateBusy(false)
              }
            }}
          >
            <ModalBody className="flex flex-col gap-4">
              <div className="w-fit justify-self-start">
                <SegmentedControl
                  items={[
                    { id: 'SOCIETE', label: t('supplier.type.SOCIETE') },
                    { id: 'PERSONNE', label: t('supplier.type.PERSONNE') },
                  ]}
                  value={supplierType}
                  onChange={(id) => setSupplierType(id as 'SOCIETE' | 'PERSONNE')}
                />
              </div>
              {supplierType === 'SOCIETE' ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <ModalFieldLabel htmlFor="sup-rs">{t('supplier.raisonSociale')}</ModalFieldLabel>
                    <Input
                      id="sup-rs"
                      className="mt-1 h-9"
                      value={raisonSociale}
                      onChange={(e) => setRaisonSociale(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <ModalFieldLabel optional optionalLabel={t('supplier.nomCommercialOptional')}>
                      {t('supplier.nomCommercial')}
                    </ModalFieldLabel>
                    <Input
                      className="mt-1 h-9"
                      value={nomCommercial}
                      onChange={(e) => setNomCommercial(e.target.value)}
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <ModalFieldLabel htmlFor="sup-fn">{t('supplier.firstName')}</ModalFieldLabel>
                      <Input
                        id="sup-fn"
                        className="mt-1 h-9"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <ModalFieldLabel htmlFor="sup-ln">{t('supplier.lastName')}</ModalFieldLabel>
                      <Input
                        id="sup-ln"
                        className="mt-1 h-9"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <ModalFieldLabel optional optionalLabel={t('supplier.nomCommercialOptional')}>
                      {t('supplier.nomCommercial')}
                    </ModalFieldLabel>
                    <Input
                      className="mt-1 h-9"
                      value={nomCommercial}
                      onChange={(e) => setNomCommercial(e.target.value)}
                    />
                  </div>
                </>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <ModalFieldLabel>{t('supplier.activite')}</ModalFieldLabel>
                  <Select
                    value={activite || '__none__'}
                    onValueChange={(v) => setActivite(v === '__none__' ? '' : v)}
                  >
                    <SelectTrigger className="mt-1 h-9 w-full">
                      <SelectValue placeholder={t('supplier.choose')} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">{t('supplier.choose')}</SelectItem>
                      {SUPPLIER_ACTIVITIES.map((a) => (
                        <SelectItem key={a} value={a}>
                          {a === SUPPLIER_ACTIVITY_OTHER
                            ? t('supplier.activite.other')
                            : supplierActivityLabel(t, a)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {activite === SUPPLIER_ACTIVITY_OTHER ? (
                    <Input
                      className="mt-2 h-9"
                      value={activiteOther}
                      onChange={(e) => setActiviteOther(e.target.value)}
                      placeholder={t('supplier.activite.other')}
                    />
                  ) : null}
                </div>
                <div>
                  <ModalFieldLabel htmlFor="sup-mf" optional optionalLabel={t('supplier.nomCommercialOptional')}>
                    {t('supplier.mf')}
                  </ModalFieldLabel>
                  <Input
                    id="sup-mf"
                    className="mt-1 h-9 font-mono"
                    value={mf}
                    onChange={(e) => setMf(e.target.value)}
                    onBlur={() => setMf((prev) => normalizeSupplierMfInput(prev))}
                    placeholder={t('supplier.mfHint')}
                  />
                  {mfCheck?.conflict ? (
                    <p className="mt-1 text-body-sm text-amber-700 dark:text-amber-400">
                      {mfCheck.archived
                        ? t('supplier.mfConflictArchived', { name: mfCheck.name ?? '' })
                        : t('supplier.mfConflictActive', { name: mfCheck.name ?? '' })}
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <ModalFieldLabel htmlFor="sup-phone">{t('supplier.phone')}</ModalFieldLabel>
                  <Input
                    id="sup-phone"
                    className="mt-1 h-9"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <div>
                  <ModalFieldLabel optional optionalLabel={t('supplier.nomCommercialOptional')}>
                    {t('supplier.contactName')}
                  </ModalFieldLabel>
                  <Input
                    className="mt-1 h-9"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                  />
                </div>
                <div>
                  <ModalFieldLabel optional optionalLabel={t('supplier.nomCommercialOptional')}>
                    {t('supplier.conditions')}
                  </ModalFieldLabel>
                  <Select
                    value={paymentTermsPreset || '__none__'}
                    onValueChange={(v) => setPaymentTermsPreset(v === '__none__' ? '' : v)}
                  >
                    <SelectTrigger className="mt-1 h-9 w-full">
                      <SelectValue placeholder="—" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">—</SelectItem>
                      {SUPPLIER_PAYMENT_TERMS.map((term) => (
                        <SelectItem key={term} value={term}>
                          {supplierPaymentTermLabel(t, term)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {paymentTermsPreset === SUPPLIER_PAYMENT_TERM_CUSTOM ? (
                    <Input
                      className="mt-2 h-9"
                      value={paymentTermsCustom}
                      onChange={(e) => setPaymentTermsCustom(e.target.value)}
                      placeholder={t('supplier.paymentTerm.customPh')}
                    />
                  ) : null}
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <ModalFieldLabel htmlFor={govCreateId}>{t('supplier.filter.governorate')}</ModalFieldLabel>
                  <GovernorateCombobox
                    id={govCreateId}
                    value={governorate}
                    onChange={(v) => {
                      setGovernorate(v)
                      setDelegation('')
                    }}
                  />
                </div>
                <div>
                  <ModalFieldLabel htmlFor={delCreateId}>{t('supplier.filter.delegation')}</ModalFieldLabel>
                  <DelegationCombobox
                    id={delCreateId}
                    governorate={governorate}
                    value={delegation}
                    onChange={setDelegation}
                    disabled={!governorate}
                  />
                </div>
              </div>
            </ModalBody>
            <ModalFooter>
              <p className="me-auto hidden text-details text-neutral-500 sm:block">{t('supplier.createFooterHint')}</p>
              <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                disabled={createBusy || !canSubmitCreate || mfBlocksCreate}
                loading={createBusy}
              >
                {createBusy ? t('common.saving') : t('supplier.createAndOpen')}
              </Button>
            </ModalFooter>
          </form>
        </ModalContent>
      </Modal>
    </StickyTableShell>
  )
}

type PoLine = {
  variantId: string
  label: string
  qty: number
  unitCostMillimes: number
}

export function PurchaseOrdersPage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const { ok, manage } = useProcurementGate(token)
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([])
  const [suppliers, setSuppliers] = useState<Array<Record<string, unknown>>>([])
  const [warehouses, setWarehouses] = useState<Array<{ id: string; name: string }>>([])
  const [suggestions, setSuggestions] = useState<Array<Record<string, unknown>>>([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [supplierId, setSupplierId] = useState('')
  const [warehouseId, setWarehouseId] = useState('')
  const [expectedAt, setExpectedAt] = useState('')
  const [transport, setTransport] = useState('')
  const [customs, setCustoms] = useState('')
  const [other, setOther] = useState('')
  const [lines, setLines] = useState<PoLine[]>([])
  const [alloc, setAlloc] = useState<'BY_VALUE' | 'BY_QTY'>('BY_VALUE')

  const reload = useCallback(async () => {
    if (!token) return
    setLoading(true)
    try {
      const [pos, sups, wh, sug] = await Promise.all([
        fetchFinancePurchases(token),
        fetchFinanceSuppliers(token),
        fetchWarehouses(token),
        fetchPurchaseSuggestions(token).catch(() => []),
      ])
      setRows(pos as Array<Record<string, unknown>>)
      setSuppliers(sups as Array<Record<string, unknown>>)
      const receivable = operationalWarehouses(wh)
      setWarehouses(receivable.map((w) => ({ id: w.id, name: w.name })))
      setSuggestions(sug as Array<Record<string, unknown>>)
      if (!warehouseId && receivable[0]) setWarehouseId(receivable[0].id)
    } finally {
      setLoading(false)
    }
  }, [token, warehouseId])

  useEffect(() => {
    void reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const total = useMemo(() => {
    const linesTotal = lines.reduce((s, l) => s + l.qty * l.unitCostMillimes, 0)
    const extra =
      Math.round(Number(transport || 0) * 1000) +
      Math.round(Number(customs || 0) * 1000) +
      Math.round(Number(other || 0) * 1000)
    return linesTotal + extra
  }, [lines, transport, customs, other])

  const poListTitle = t('nav.products.purchaseOrders')

  const suggestionColumns = useMemo<Array<DataTableColumn<Record<string, unknown>>>>(
    () => [
      {
        id: 'product',
        header: t('procurement.po.product'),
        primary: true,
        cell: (s) =>
          `${String(s.productTitle)}${s.variantTitle ? ` — ${s.variantTitle}` : ''}`,
      },
      {
        id: 'available',
        header: t('procurement.po.available'),
        align: 'end',
        sortValue: (s) => Number(s.available),
        cell: (s) => Number(s.available),
      },
      {
        id: 'suggestedQty',
        header: t('procurement.po.suggestedQty'),
        align: 'end',
        sortValue: (s) => Number(s.suggestedQty),
        cell: (s) => Number(s.suggestedQty),
      },
      {
        id: 'supplier',
        header: t('finance.purchases.supplier'),
        cell: (s) => String(s.supplierName ?? '—'),
      },
      {
        id: 'actions',
        header: '',
        secondary: false,
        cell: (s) => (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={(e) => {
              e.stopPropagation()
              setCreating(true)
              if (s.supplierId) setSupplierId(String(s.supplierId))
              setLines((prev) => [
                ...prev.filter((l) => l.variantId !== String(s.variantId)),
                {
                  variantId: String(s.variantId),
                  label: `${s.productTitle}${s.variantTitle ? ` — ${s.variantTitle}` : ''}`,
                  qty: Number(s.suggestedQty) || 1,
                  unitCostMillimes: Number(s.unitCostMillimes) || 0,
                },
              ])
            }}
          >
            {t('procurement.po.addToPo')}
          </Button>
        ),
      },
    ],
    [t],
  )

  const purchaseColumns = useMemo<Array<DataTableColumn<Record<string, unknown>>>>(
    () => [
      {
        id: 'number',
        header: t('procurement.po.number'),
        primary: true,
        sortValue: (p) => String(p.number ?? ''),
        cell: (p) => String(p.number ?? '—'),
      },
      {
        id: 'supplier',
        header: t('finance.purchases.supplier'),
        sortValue: (p) => String((p.supplier as { name?: string } | undefined)?.name ?? ''),
        cell: (p) => String((p.supplier as { name?: string } | undefined)?.name ?? '—'),
      },
      {
        id: 'status',
        header: t('procurement.po.status'),
        sortValue: (p) => String(p.status ?? ''),
        cell: (p) => t((STATUS_KEYS[String(p.status)] ?? 'procurement.status.draft') as never),
      },
      {
        id: 'qty',
        header: t('procurement.po.qty'),
        align: 'end',
        cell: (p) => `${Number(p.qtyReceived)}/${Number(p.qtyOrdered)}`,
      },
      {
        id: 'total',
        header: t('procurement.po.total'),
        align: 'end',
        sortValue: (p) => Number((p.total as { amountMillimes?: number })?.amountMillimes) || 0,
        cell: (p) =>
          millimesToLabel(Number((p.total as { amountMillimes?: number })?.amountMillimes) || 0),
      },
      {
        id: 'actions',
        header: '',
        secondary: false,
        cell: (p) => (
          <div className="flex flex-wrap gap-1" onClick={(e) => e.stopPropagation()}>
            {p.status === 'DRAFT' && manage ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={async () => {
                  if (!token) return
                  await sendFinancePurchase(token, String(p.id))
                  await reload()
                }}
              >
                <Send className="size-3.5" />
              </Button>
            ) : null}
            <a
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-neutral-200 px-2 text-body-sm dark:border-neutral-700"
              href={`/api${financePurchasePdfHref(String(p.id))}`}
              target="_blank"
              rel="noreferrer"
              onClick={async (e) => {
                e.preventDefault()
                if (!token) return
                const res = await fetch(`/api/finance/purchases/${p.id}/pdf`, {
                  headers: { Authorization: `Bearer ${token}` },
                })
                const blob = await res.blob()
                const url = URL.createObjectURL(blob)
                window.open(url, '_blank')
              }}
            >
              <FileDown className="size-3.5" />
              PDF
            </a>
            <Link
              to="/app/products/approvisionnement/receptions"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-neutral-200 px-2 text-body-sm dark:border-neutral-700"
            >
              <PackageCheck className="size-3.5" />
            </Link>
          </div>
        ),
      },
    ],
    [t, manage, token, reload],
  )

  if (!ok) return <Navigate to="/app" replace />
  if (loading) return <FinanceSkeleton />

  return (
    <StickyTableShell className="min-h-0 flex-1" contentClassName="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-page-title tracking-tight">{poListTitle}</h1>
        </div>
        {manage ? (
          <Button type="button" onClick={() => setCreating((v) => !v)}>
            <Plus className="size-3.5" />
            {t('procurement.po.create')}
          </Button>
        ) : null}
      </div>

      {suggestions.length > 0 && manage ? (
        <FinanceSection title={t('procurement.po.suggestions')}>
          <DataTable
            rows={suggestions.slice(0, 12)}
            columns={suggestionColumns}
            rowKey={(s) => String(s.variantId)}
            aria-label={t('procurement.po.suggestions')}
            pageSize={12}
            className="border-0 shadow-none"
          />
        </FinanceSection>
      ) : null}

      {creating && manage ? (
        <FinanceSection title={t('procurement.po.create')}>
          <div className="grid gap-3 md:grid-cols-3">
            <FinanceField label={t('finance.purchases.supplier')}>
              <Select
                value={supplierId || '__none__'}
                onValueChange={(v) => setSupplierId(v === '__none__' ? '' : v)}
              >
                <SelectTrigger className="h-9 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">—</SelectItem>
                  {suppliers.map((s) => (
                    <SelectItem key={String(s.id)} value={String(s.id)}>
                      {String(s.name)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FinanceField>
            <FinanceField label={t('procurement.po.warehouse')}>
              <Select value={warehouseId || undefined} onValueChange={setWarehouseId}>
                <SelectTrigger className="h-9 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {warehouses.map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FinanceField>
            <FinanceField label={t('procurement.po.expectedAt')}>
              <input
                type="date"
                className={financeInputClass}
                value={expectedAt}
                onChange={(e) => setExpectedAt(e.target.value)}
              />
            </FinanceField>
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-4">
            <FinanceField label={t('procurement.po.transport')}>
              <input className={financeInputClass} type="number" step="0.001" value={transport} onChange={(e) => setTransport(e.target.value)} />
            </FinanceField>
            <FinanceField label={t('procurement.po.customs')}>
              <input className={financeInputClass} type="number" step="0.001" value={customs} onChange={(e) => setCustoms(e.target.value)} />
            </FinanceField>
            <FinanceField label={t('procurement.po.other')}>
              <input className={financeInputClass} type="number" step="0.001" value={other} onChange={(e) => setOther(e.target.value)} />
            </FinanceField>
            <FinanceField label={t('procurement.po.allocation')}>
              <Select value={alloc} onValueChange={(v) => setAlloc(v as 'BY_VALUE' | 'BY_QTY')}>
                <SelectTrigger className="h-9 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="BY_VALUE">{t('procurement.po.byValue')}</SelectItem>
                  <SelectItem value="BY_QTY">{t('procurement.po.byQty')}</SelectItem>
                </SelectContent>
              </Select>
            </FinanceField>
          </div>
          <div className="mt-3">
            <FinanceField label={t('procurement.po.addLine')}>
              {token ? (
                <VariantCombobox
                  token={token}
                  onPick={(h) => {
                    setLines((prev) => [
                      ...prev,
                      {
                        variantId: h.id,
                        label: `${h.product.title}${h.title ? ` — ${h.title}` : ''}`,
                        qty: 1,
                        unitCostMillimes: 0,
                      },
                    ])
                  }}
                />
              ) : null}
            </FinanceField>
          </div>
          {lines.length > 0 ? (
            <ul className="mt-3 divide-y divide-neutral-200 dark:divide-neutral-700">
              {lines.map((l, i) => (
                <li key={`${l.variantId}-${i}`} className="flex flex-wrap items-center gap-3 py-2">
                  <span className="min-w-0 flex-1 font-medium">{l.label}</span>
                  <input
                    className={cn(financeInputClass, 'w-20')}
                    type="number"
                    min={1}
                    value={l.qty}
                    onChange={(e) => {
                      const qty = Number(e.target.value) || 1
                      setLines((prev) => prev.map((x, j) => (j === i ? { ...x, qty } : x)))
                    }}
                  />
                  <input
                    className={cn(financeInputClass, 'w-28')}
                    type="number"
                    step="0.001"
                    value={(l.unitCostMillimes / 1000).toFixed(3)}
                    onChange={(e) => {
                      const unitCostMillimes = Math.round(Number(e.target.value) * 1000) || 0
                      setLines((prev) => prev.map((x, j) => (j === i ? { ...x, unitCostMillimes } : x)))
                    }}
                  />
                  <button
                    type="button"
                    className="text-button text-red-600"
                    onClick={() => setLines((prev) => prev.filter((_, j) => j !== i))}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-heading-lg tabular-nums">{millimesToLabel(total)}</p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={!supplierId || lines.length === 0}
                onClick={async () => {
                  if (!token) return
                  await createFinancePurchase(token, {
                    supplierId,
                    warehouseId: warehouseId || undefined,
                    expectedAt: expectedAt || undefined,
                    transportCostMillimes: Math.round(Number(transport || 0) * 1000),
                    customsCostMillimes: Math.round(Number(customs || 0) * 1000),
                    otherCostMillimes: Math.round(Number(other || 0) * 1000),
                    allocationMethod: alloc,
                    lines: lines.map((l) => ({
                      variantId: l.variantId,
                      qty: l.qty,
                      unitCostMillimes: l.unitCostMillimes,
                    })),
                  })
                  setCreating(false)
                  setLines([])
                  await reload()
                }}
              >
                {t('procurement.po.saveDraft')}
              </Button>
              <Button
                type="button"
                disabled={!supplierId || lines.length === 0}
                onClick={async () => {
                  if (!token) return
                  await createFinancePurchase(token, {
                    supplierId,
                    warehouseId: warehouseId || undefined,
                    expectedAt: expectedAt || undefined,
                    transportCostMillimes: Math.round(Number(transport || 0) * 1000),
                    customsCostMillimes: Math.round(Number(customs || 0) * 1000),
                    otherCostMillimes: Math.round(Number(other || 0) * 1000),
                    allocationMethod: alloc,
                    send: true,
                    lines: lines.map((l) => ({
                      variantId: l.variantId,
                      qty: l.qty,
                      unitCostMillimes: l.unitCostMillimes,
                    })),
                  })
                  setCreating(false)
                  setLines([])
                  await reload()
                }}
              >
                <Send className="size-3.5" />
                {t('procurement.po.saveSend')}
              </Button>
            </div>
          </div>
        </FinanceSection>
      ) : null}

      {rows.length === 0 ? (
        <FinanceSection title={poListTitle}>
          <FinanceEmpty title={t('procurement.po.empty')} />
        </FinanceSection>
      ) : (
        <DataTable
          rows={rows}
          columns={purchaseColumns}
          rowKey={(p) => String(p.id)}
          title={poListTitle}
          aria-label={poListTitle}
          pageSize={50}
        />
      )}
    </StickyTableShell>
  )
}

function financePurchasePdfHref(id: string) {
  return `/finance/purchases/${id}/pdf`
}

/** Réception › « Depuis un bon de commande » (the page header and gate live in `ReceptionReceivePanel`). */
export function ReceiptsPage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const { ok, manage } = useProcurementGate(token)
  const [receipts, setReceipts] = useState<Array<Record<string, unknown>>>([])
  const [openPos, setOpenPos] = useState<Array<Record<string, unknown>>>([])
  const [selectedPo, setSelectedPo] = useState('')
  const [poDetail, setPoDetail] = useState<Record<string, unknown> | null>(null)
  const [qtyByLine, setQtyByLine] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)

  const reload = useCallback(async () => {
    if (!token) return
    setLoading(true)
    try {
      const [recs, pos] = await Promise.all([
        fetchFinanceReceipts(token),
        fetchFinancePurchases(token),
      ])
      setReceipts(recs as Array<Record<string, unknown>>)
      setOpenPos(
        (pos as Array<Record<string, unknown>>).filter((p) =>
          ['SENT', 'PARTIALLY_RECEIVED'].includes(String(p.status)),
        ),
      )
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    if (!token || !selectedPo) {
      setPoDetail(null)
      return
    }
    void fetchFinancePurchase(token, selectedPo).then((d) => {
      const detail = d as Record<string, unknown>
      setPoDetail(detail)
      const init: Record<string, number> = {}
      for (const line of (detail.lines as Array<Record<string, unknown>>) ?? []) {
        const left = Math.max(0, Number(line.qty) - Number(line.qtyReceived))
        init[String(line.id)] = left
      }
      setQtyByLine(init)
    })
  }, [token, selectedPo])

  const receiptColumns = useMemo<Array<DataTableColumn<Record<string, unknown>>>>(
    () => [
      {
        id: 'date',
        header: t('procurement.receipts.date'),
        sortValue: (r) => String(r.receivedAt ?? ''),
        cell: (r) => String(r.receivedAt).slice(0, 10),
      },
      {
        id: 'number',
        header: t('procurement.po.number'),
        primary: true,
        sortValue: (r) => String(r.purchaseNumber ?? ''),
        cell: (r) => String(r.purchaseNumber ?? '—'),
      },
      {
        id: 'supplier',
        header: t('finance.purchases.supplier'),
        cell: (r) => String((r.supplier as { name?: string } | undefined)?.name ?? '—'),
      },
      {
        id: 'qty',
        header: t('procurement.po.qty'),
        align: 'end',
        sortValue: (r) => Number(r.qtyReceived),
        cell: (r) => Number(r.qtyReceived),
      },
      {
        id: 'discrepancies',
        header: t('procurement.receipts.discrepancies'),
        align: 'end',
        sortValue: (r) => Number(r.discrepancies),
        cell: (r) => Number(r.discrepancies),
      },
    ],
    [t],
  )

  if (!ok) return null
  if (loading) return <FinanceSkeleton />

  return (
    <div className="flex flex-col gap-4">
      {manage ? (
        <FinanceSection title={t('procurement.receipts.receive')}>
          {openPos.length === 0 ? (
            <p className="text-body-md text-neutral-500 dark:text-neutral-400">{t('reception.po.noOpen')}</p>
          ) : (
          <FinanceField label={t('nav.products.purchaseOrders')}>
            <Select
              value={selectedPo || '__none__'}
              onValueChange={(v) => setSelectedPo(v === '__none__' ? '' : v)}
            >
              <SelectTrigger className="h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">—</SelectItem>
                {openPos.map((p) => (
                  <SelectItem key={String(p.id)} value={String(p.id)}>
                    {String(p.number)} — {(p.supplier as { name?: string })?.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FinanceField>
          )}
          {poDetail ? (
            <div className="mt-3">
              <ul className="divide-y divide-neutral-200 dark:divide-neutral-700">
                {((poDetail.lines as Array<Record<string, unknown>>) ?? []).map((line) => {
                  const left = Math.max(0, Number(line.qty) - Number(line.qtyReceived))
                  return (
                    <li key={String(line.id)} className="flex flex-wrap items-center gap-3 py-2">
                      <span className="min-w-0 flex-1">
                        {String(line.productTitle ?? line.variantId)}
                        {line.variantTitle ? ` — ${line.variantTitle}` : ''}
                        <span className="ms-2 text-neutral-500">
                          ({Number(line.qtyReceived)}/{Number(line.qty)})
                        </span>
                      </span>
                      <input
                        className={cn(financeInputClass, 'w-24')}
                        type="number"
                        min={0}
                        max={left + 50}
                        value={qtyByLine[String(line.id)] ?? 0}
                        onChange={(e) =>
                          setQtyByLine((prev) => ({
                            ...prev,
                            [String(line.id)]: Number(e.target.value) || 0,
                          }))
                        }
                      />
                    </li>
                  )
                })}
              </ul>
              <Button
                type="button"
                className="mt-3"
                onClick={async () => {
                  if (!token || !selectedPo) return
                  const lines = Object.entries(qtyByLine)
                    .filter(([, q]) => q > 0)
                    .map(([purchaseLineId, qtyReceived]) => ({ purchaseLineId, qtyReceived }))
                  if (!lines.length) return
                  await receiveFinancePurchase(token, selectedPo, { lines })
                  setSelectedPo('')
                  await reload()
                }}
              >
                <PackageCheck className="size-3.5" />
                {t('procurement.receipts.confirm')}
              </Button>
            </div>
          ) : null}
        </FinanceSection>
      ) : null}

      <FinanceSection title={t('nav.products.receipts')}>
        {receipts.length === 0 ? (
          <FinanceEmpty title={t('procurement.receipts.empty')} />
        ) : (
          <DataTable
            rows={receipts}
            columns={receiptColumns}
            rowKey={(r) => String(r.id)}
            aria-label={t('nav.products.receipts')}
            className="border-0 shadow-none"
            pageSize={50}
          />
        )}
      </FinanceSection>
    </div>
  )
}
