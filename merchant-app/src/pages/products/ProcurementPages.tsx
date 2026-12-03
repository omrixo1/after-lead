import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Plus, FileDown, Send, PackageCheck } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@afterlead/ui'
import {
  createFinancePurchase,
  createFinanceSupplier,
  fetchFinancePurchase,
  fetchFinancePurchases,
  fetchFinanceReceipts,
  fetchFinanceSuppliers,
  fetchPurchaseSuggestions,
  millimesToLabel,
  receiveFinancePurchase,
  sendFinancePurchase,
} from '@/lib/finance-api'
import { formatAppDateTime } from '@/lib/date-format'
import {
  SUPPLIER_ACTIVITIES,
  SUPPLIER_ACTIVITY_OTHER,
} from '@/lib/supplier-constants'
import { fetchWarehouses, searchVariants, type VariantSearchHit } from '@/lib/inventory-api'
import { operationalWarehouses } from '@/lib/wms-warehouse'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useMyAccess } from '@/lib/use-my-access'
import { cn } from '@/lib/utils'
import {
  FinanceEmpty,
  FinanceField,
  FinanceSection,
  FinanceSkeleton,
  FinanceTable,
  financeInputClass,
} from '@/pages/finance/finance-ui'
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
  const [hits, setHits] = useState<VariantSearchHit[]>([])
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!q.trim()) {
      setHits([])
      return
    }
    const id = window.setTimeout(() => {
      void searchVariants(token, q.trim(), undefined, { stockable: true }).then(setHits)
    }, 200)
    return () => window.clearTimeout(id)
  }, [q, token])

  return (
    <Popover open={open && hits.length > 0} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <input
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
        <ul className="max-h-56 overflow-auto">
          {hits.map((h) => (
            <li key={h.id}>
              <button
                type="button"
                className="flex w-full flex-col rounded-md px-2 py-1.5 text-start text-[13px] hover:bg-neutral-100 dark:hover:bg-neutral-800"
                onClick={() => {
                  onPick(h)
                  setQ('')
                  setHits([])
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
        </ul>
      </PopoverContent>
    </Popover>
  )
}

function supplierMoneyMillimes(v: unknown): number {
  if (v == null) return 0
  if (typeof v === 'number') return v
  return Number((v as { amountMillimes?: number }).amountMillimes) || 0
}

export function SuppliersPage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { token } = useAuth()
  const { ok, manage } = useProcurementGate(token)
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [activiteFilter, setActiviteFilter] = useState('')
  const [governorateFilter, setGovernorateFilter] = useState('')
  const [owedOnly, setOwedOnly] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [createBusy, setCreateBusy] = useState(false)

  const [supplierType, setSupplierType] = useState<'SOCIETE' | 'PERSONNE'>('SOCIETE')
  const [raisonSociale, setRaisonSociale] = useState('')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [nomCommercial, setNomCommercial] = useState('')
  const [activite, setActivite] = useState('')
  const [activiteOther, setActiviteOther] = useState('')
  const [mf, setMf] = useState('')
  const [phone, setPhone] = useState('')
  const [contactName, setContactName] = useState('')

  const reload = useCallback(async () => {
    if (!token) return
    setLoading(true)
    try {
      const data = await fetchFinanceSuppliers(token, {
        q: q.trim() || undefined,
        activite: activiteFilter || undefined,
        governorate: governorateFilter.trim() || undefined,
        owedOnly: owedOnly || undefined,
      })
      setRows(data as Array<Record<string, unknown>>)
    } finally {
      setLoading(false)
    }
  }, [token, q, activiteFilter, governorateFilter, owedOnly])

  useEffect(() => {
    const id = window.setTimeout(() => {
      void reload()
    }, 250)
    return () => window.clearTimeout(id)
  }, [reload])

  const resetCreateForm = () => {
    setSupplierType('SOCIETE')
    setRaisonSociale('')
    setFirstName('')
    setLastName('')
    setNomCommercial('')
    setActivite('')
    setActiviteOther('')
    setMf('')
    setPhone('')
    setContactName('')
  }

  const activityLabel = (a: string): string => {
    const key = `supplier.activity.${a}` as MessageKey
    const translated = t(key)
    return translated === key ? a : translated
  }

  const resolvedActivite =
    activite === SUPPLIER_ACTIVITY_OTHER ? activiteOther.trim() : activite.trim()

  const canSubmitCreate =
    supplierType === 'SOCIETE'
      ? raisonSociale.trim().length > 0
      : firstName.trim().length > 0 && lastName.trim().length > 0

  if (!ok) return <Navigate to="/app" replace />
  if (loading && rows.length === 0) return <FinanceSkeleton />

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[18px] font-semibold tracking-tight">{t('nav.products.suppliers')}</h1>
        {manage ? (
          <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="size-3.5" />
            {t('supplier.new')}
          </Button>
        ) : null}
      </div>

      <FinanceSection title={t('nav.products.suppliers')}>
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <FinanceField label={t('supplier.search')} className="min-w-[200px] flex-1">
            <input
              className={financeInputClass}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('supplier.search')}
            />
          </FinanceField>
          <FinanceField label={t('supplier.filter.activite')}>
            <select
              className={financeInputClass}
              value={activiteFilter}
              onChange={(e) => setActiviteFilter(e.target.value)}
            >
              <option value="">{t('supplier.filter.all')}</option>
              {SUPPLIER_ACTIVITIES.map((a) => (
                <option key={a} value={a}>
                  {activityLabel(a)}
                </option>
              ))}
            </select>
          </FinanceField>
          <FinanceField label={t('supplier.filter.governorate')}>
            <input
              className={financeInputClass}
              value={governorateFilter}
              onChange={(e) => setGovernorateFilter(e.target.value)}
            />
          </FinanceField>
          <label className="flex items-center gap-2 pb-2 text-[13px]">
            <input
              type="checkbox"
              checked={owedOnly}
              onChange={(e) => setOwedOnly(e.target.checked)}
            />
            {t('supplier.filter.owed')}
          </label>
        </div>

        {rows.length === 0 ? (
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
        ) : (
          <FinanceTable
            headers={[
              t('supplier.col.name'),
              t('supplier.col.type'),
              t('supplier.col.activite'),
              t('supplier.col.phone'),
              t('supplier.col.governorate'),
              t('supplier.col.purchased'),
              t('supplier.col.owed'),
              t('supplier.col.lastPurchase'),
            ]}
          >
            {rows.map((s) => {
              const owed = supplierMoneyMillimes(s.owed)
              return (
                <tr
                  key={String(s.id)}
                  className="cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800/40"
                  onClick={() => navigate(`/app/products/achats/fournisseurs/${String(s.id)}`)}
                >
                  <td className="py-3 pe-3 font-medium">{String(s.name)}</td>
                  <td className="py-3 pe-3">
                    {t(`supplier.type.${String(s.type ?? 'SOCIETE')}` as MessageKey)}
                  </td>
                  <td className="py-3 pe-3">{String(s.activite ?? '—')}</td>
                  <td className="py-3 pe-3">{String(s.phone ?? '—')}</td>
                  <td className="py-3 pe-3">{String(s.governorate ?? '—')}</td>
                  <td className="py-3 pe-3 tabular-nums">
                    {millimesToLabel(supplierMoneyMillimes(s.purchased))}
                  </td>
                  <td
                    className={cn(
                      'py-3 pe-3 tabular-nums font-medium',
                      owed > 0 && 'text-red-600 dark:text-red-400',
                    )}
                  >
                    {millimesToLabel(owed)}
                  </td>
                  <td className="py-3 tabular-nums text-neutral-600">
                    {s.lastPurchaseAt ? formatAppDateTime(s.lastPurchaseAt as string) : '—'}
                  </td>
                </tr>
              )
            })}
          </FinanceTable>
        )}
      </FinanceSection>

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
            onClose={() => {
              setCreateOpen(false)
              resetCreateForm()
            }}
          />
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (!token || !canSubmitCreate) return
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
              <div>
                <ModalFieldLabel>{t('supplier.type')}</ModalFieldLabel>
                <select
                  className={cn(financeInputClass, 'mt-1')}
                  value={supplierType}
                  onChange={(e) => setSupplierType(e.target.value as 'SOCIETE' | 'PERSONNE')}
                >
                  <option value="SOCIETE">{t('supplier.type.SOCIETE')}</option>
                  <option value="PERSONNE">{t('supplier.type.PERSONNE')}</option>
                </select>
              </div>
              {supplierType === 'SOCIETE' ? (
                <div>
                  <ModalFieldLabel htmlFor="sup-rs">{t('supplier.raisonSociale')}</ModalFieldLabel>
                  <input
                    id="sup-rs"
                    className={cn(financeInputClass, 'mt-1')}
                    value={raisonSociale}
                    onChange={(e) => setRaisonSociale(e.target.value)}
                    required
                  />
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <ModalFieldLabel htmlFor="sup-fn">{t('supplier.firstName')}</ModalFieldLabel>
                    <input
                      id="sup-fn"
                      className={cn(financeInputClass, 'mt-1')}
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <ModalFieldLabel htmlFor="sup-ln">{t('supplier.lastName')}</ModalFieldLabel>
                    <input
                      id="sup-ln"
                      className={cn(financeInputClass, 'mt-1')}
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      required
                    />
                  </div>
                </div>
              )}
              <div>
                <ModalFieldLabel optional optionalLabel={t('supplier.nomCommercialOptional')}>
                  {t('supplier.nomCommercial')}
                </ModalFieldLabel>
                <input
                  className={cn(financeInputClass, 'mt-1')}
                  value={nomCommercial}
                  onChange={(e) => setNomCommercial(e.target.value)}
                />
              </div>
              <div>
                <ModalFieldLabel>{t('supplier.activite')}</ModalFieldLabel>
                <select
                  className={cn(financeInputClass, 'mt-1')}
                  value={activite}
                  onChange={(e) => setActivite(e.target.value)}
                >
                  <option value="">{t('supplier.filter.all')}</option>
                  {SUPPLIER_ACTIVITIES.map((a) => (
                    <option key={a} value={a}>
                      {a === SUPPLIER_ACTIVITY_OTHER ? t('supplier.activite.other') : activityLabel(a)}
                    </option>
                  ))}
                </select>
                {activite === SUPPLIER_ACTIVITY_OTHER ? (
                  <input
                    className={cn(financeInputClass, 'mt-2')}
                    value={activiteOther}
                    onChange={(e) => setActiviteOther(e.target.value)}
                    placeholder={t('supplier.activite.other')}
                  />
                ) : null}
              </div>
              <div>
                <ModalFieldLabel htmlFor="sup-mf">{t('supplier.mf')}</ModalFieldLabel>
                <input
                  id="sup-mf"
                  className={cn(financeInputClass, 'mt-1')}
                  value={mf}
                  onChange={(e) => setMf(e.target.value)}
                  placeholder={t('supplier.mfHint')}
                />
              </div>
              <div>
                <ModalFieldLabel htmlFor="sup-phone">{t('supplier.phone')}</ModalFieldLabel>
                <input
                  id="sup-phone"
                  className={cn(financeInputClass, 'mt-1')}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div>
                <ModalFieldLabel htmlFor="sup-contact">{t('supplier.contactName')}</ModalFieldLabel>
                <input
                  id="sup-contact"
                  className={cn(financeInputClass, 'mt-1')}
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                />
              </div>
            </ModalBody>
            <ModalFooter
              cancelLabel={t('common.cancel')}
              onCancel={() => setCreateOpen(false)}
              confirmLabel={createBusy ? t('common.saving') : t('supplier.createSubmit')}
              confirmType="submit"
              confirmDisabled={createBusy || !canSubmitCreate}
              confirmLoading={createBusy}
            />
          </form>
        </ModalContent>
      </Modal>
    </div>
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

  if (!ok) return <Navigate to="/app" replace />
  if (loading) return <FinanceSkeleton />

  return (
    <div className="flex flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">
            {t('nav.products.purchaseOrders')}
          </h1>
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
          <FinanceTable
            headers={[
              t('procurement.po.product'),
              t('procurement.po.available'),
              t('procurement.po.suggestedQty'),
              t('finance.purchases.supplier'),
              '',
            ]}
          >
            {suggestions.slice(0, 12).map((s) => (
              <tr key={String(s.variantId)}>
                <td className="py-2 pe-3">
                  {String(s.productTitle)} {s.variantTitle ? `— ${s.variantTitle}` : ''}
                </td>
                <td className="py-2 pe-3 tabular-nums">{Number(s.available)}</td>
                <td className="py-2 pe-3 tabular-nums">{Number(s.suggestedQty)}</td>
                <td className="py-2 pe-3">{String(s.supplierName ?? '—')}</td>
                <td className="py-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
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
                </td>
              </tr>
            ))}
          </FinanceTable>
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
                    className="text-[12px] text-red-600"
                    onClick={() => setLines((prev) => prev.filter((_, j) => j !== i))}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[15px] font-semibold tabular-nums">{millimesToLabel(total)}</p>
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

      <FinanceSection title={t('nav.products.purchaseOrders')}>
        {rows.length === 0 ? (
          <FinanceEmpty title={t('procurement.po.empty')} />
        ) : (
          <FinanceTable
            headers={[
              t('procurement.po.number'),
              t('finance.purchases.supplier'),
              t('procurement.po.status'),
              t('procurement.po.qty'),
              t('procurement.po.total'),
              '',
            ]}
          >
            {rows.map((p) => (
              <tr key={String(p.id)}>
                <td className="py-3 pe-3 font-medium">{String(p.number ?? '—')}</td>
                <td className="py-3 pe-3">
                  {String((p.supplier as { name?: string } | undefined)?.name ?? '—')}
                </td>
                <td className="py-3 pe-3">
                  {t((STATUS_KEYS[String(p.status)] ?? 'procurement.status.draft') as never)}
                </td>
                <td className="py-3 pe-3 tabular-nums">
                  {Number(p.qtyReceived)}/{Number(p.qtyOrdered)}
                </td>
                <td className="py-3 pe-3 tabular-nums">
                  {millimesToLabel(Number((p.total as { amountMillimes?: number })?.amountMillimes) || 0)}
                </td>
                <td className="py-3">
                  <div className="flex flex-wrap gap-1">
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
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-neutral-200 px-2 text-[12px] dark:border-neutral-700"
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
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-neutral-200 px-2 text-[12px] dark:border-neutral-700"
                    >
                      <PackageCheck className="size-3.5" />
                    </Link>
                  </div>
                </td>
              </tr>
            ))}
          </FinanceTable>
        )}
      </FinanceSection>
    </div>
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

  if (!ok) return null
  if (loading) return <FinanceSkeleton />

  return (
    <div className="flex flex-col gap-4">
      {manage ? (
        <FinanceSection title={t('procurement.receipts.receive')}>
          {openPos.length === 0 ? (
            <p className="text-[13px] text-neutral-500 dark:text-neutral-400">{t('reception.po.noOpen')}</p>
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
          <FinanceTable
            headers={[
              t('procurement.receipts.date'),
              t('procurement.po.number'),
              t('finance.purchases.supplier'),
              t('procurement.po.qty'),
              t('procurement.receipts.discrepancies'),
            ]}
          >
            {receipts.map((r) => (
              <tr key={String(r.id)}>
                <td className="py-3 pe-3 tabular-nums">
                  {String(r.receivedAt).slice(0, 10)}
                </td>
                <td className="py-3 pe-3 font-medium">{String(r.purchaseNumber ?? '—')}</td>
                <td className="py-3 pe-3">
                  {String((r.supplier as { name?: string } | undefined)?.name ?? '—')}
                </td>
                <td className="py-3 pe-3 tabular-nums">{Number(r.qtyReceived)}</td>
                <td className="py-3 tabular-nums">{Number(r.discrepancies)}</td>
              </tr>
            ))}
          </FinanceTable>
        )}
      </FinanceSection>
    </div>
  )
}
