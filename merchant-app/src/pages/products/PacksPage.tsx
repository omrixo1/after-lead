import { formatMoney } from '@afterlead/shared'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Package, Plus } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { WmsStationSkeleton } from '@/components/skeletons/page-skeletons'
import { Button } from '@/components/ui/button'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useI18n } from '@/lib/i18n'
import { SearchResults } from '@/components/ui/search-results'
import { useVariantSearch } from '@/lib/use-variant-search'
import {
  createPack,
  fetchPacks,
  updatePack,
  type PackComponent,
  type PackRow,
} from '@/lib/packs-api'
import { fetchBoutiques } from '@/lib/sales-channels-api'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import { cn } from '@/lib/utils'

type DraftComponent = PackComponent & { componentVariantId: string }

/** Catalogue › Packs — create/edit commercial kits linked to prepack templates. */
export function PacksPage() {
  const { token } = useAuth()
  const { t } = useI18n()
  const { warehouseId } = useWmsWarehouse()
  const [items, setItems] = useState<PackRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<PackRow | null>(null)
  const [busy, setBusy] = useState(false)
  const [boutiques, setBoutiques] = useState<Array<{ id: string; name: string }>>([])

  const [title, setTitle] = useState('')
  const [boutiqueId, setBoutiqueId] = useState('')
  const [sku, setSku] = useState('')
  const [barcode, setBarcode] = useState('')
  const [price, setPrice] = useState('0')
  const [compareAt, setCompareAt] = useState('')
  const [active, setActive] = useState(true)
  const [components, setComponents] = useState<DraftComponent[]>([])
  const [search, setSearch] = useState('')

  const packSearch = useVariantSearch({
    token,
    query: search,
    stockable: true,
    minLength: 2,
    enabled: open && search.trim().length >= 2,
  })
  const hits = useMemo(
    () =>
      packSearch.items
        .filter((h) => !components.some((c) => c.componentVariantId === h.id))
        .slice(0, 8),
    [packSearch.items, components],
  )
  const searchPanelOpen = search.trim().length >= 2

  const reload = useCallback(async () => {
    if (!token) return
    setLoading(true)
    try {
      const [packs, b] = await Promise.all([
        fetchPacks(token, { warehouseId: warehouseId || undefined }),
        fetchBoutiques(token),
      ])
      setItems(packs.items)
      setBoutiques(b.items.map((x) => ({ id: x.id, name: x.name })))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('packs.error'))
    } finally {
      setLoading(false)
    }
  }, [token, warehouseId, t])

  useEffect(() => {
    void reload()
  }, [reload])

  function openCreate() {
    setEditing(null)
    setTitle('')
    setBoutiqueId(boutiques[0]?.id ?? '')
    setSku('')
    setBarcode('')
    setPrice('0')
    setCompareAt('')
    setActive(true)
    setComponents([])
    setSearch('')
    setOpen(true)
  }

  function openEdit(row: PackRow) {
    setEditing(row)
    setTitle(row.title)
    setBoutiqueId(row.boutique?.id ?? boutiques[0]?.id ?? '')
    setSku(row.sku ?? '')
    setBarcode(row.barcode ?? '')
    setPrice(String(row.price))
    setCompareAt(row.compareAtPrice != null ? String(row.compareAtPrice) : '')
    setActive(row.active)
    setComponents(
      row.components.map((c) => ({
        ...c,
        componentVariantId: c.variantId,
      })),
    )
    setSearch('')
    setOpen(true)
  }

  async function onSave() {
    if (!token || busy) return
    if (!boutiqueId) {
      setError(t('packs.needBrand'))
      return
    }
    if (!components.length) {
      setError(t('packs.needComponents'))
      return
    }
    setBusy(true)
    try {
      const body = {
        title: title.trim(),
        boutiqueId,
        sku: sku.trim() || null,
        barcode: barcode.trim() || null,
        price: Number(price) || 0,
        compareAtPrice: compareAt.trim() ? Number(compareAt) : null,
        components: components.map((c) => ({
          componentVariantId: c.componentVariantId,
          qty: c.qty,
        })),
        active,
      }
      if (editing) await updatePack(token, editing.id, body)
      else await createPack(token, body)
      setOpen(false)
      await reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('packs.error'))
    } finally {
      setBusy(false)
    }
  }

  if (loading && !items.length) return <WmsStationSkeleton withHeader={false} />

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-heading-lg tracking-tight text-neutral-900 dark:text-neutral-100">
            {t('packs.title')}
          </h2>
          <p className="mt-0.5 text-button text-neutral-500">{t('packs.subtitle')}</p>
        </div>
        <Button type="button" size="sm" onClick={openCreate}>
          <Plus className="size-3.5" />
          {t('packs.create')}
        </Button>
      </div>

      {error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-body-md text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      ) : null}

      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-neutral-200 px-4 py-12 text-center text-body-md text-neutral-500 dark:border-neutral-800">
          {t('packs.empty')}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
          <table className="w-full min-w-[780px] text-left text-body-md">
            <thead>
              <tr className="border-b border-neutral-100 text-body-xs uppercase tracking-wide text-neutral-400 dark:border-neutral-800">
                <th className="px-3 py-2 font-medium">{t('packs.col.name')}</th>
                <th className="px-3 py-2 font-medium">{t('packs.col.brand')}</th>
                <th className="px-3 py-2 font-medium">{t('packs.col.price')}</th>
                <th className="px-3 py-2 font-medium">{t('packs.col.available')}</th>
                <th className="px-3 py-2 font-medium">{t('packs.col.prepack')}</th>
                <th className="px-3 py-2 font-medium">{t('packs.col.margin')}</th>
                <th className="px-3 py-2 font-medium">{t('packs.col.status')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <tr
                  key={row.id}
                  className="cursor-pointer border-b border-neutral-50 last:border-0 hover:bg-neutral-50/80 dark:border-neutral-900 dark:hover:bg-white/[0.03]"
                  onClick={() => openEdit(row)}
                >
                  <td className="px-3 py-2.5">
                    <span className="font-medium text-neutral-900 dark:text-neutral-100">{row.title}</span>
                  </td>
                  <td className="px-3 py-2.5 text-neutral-600 dark:text-neutral-300">
                    {row.boutique?.name ?? '—'}
                  </td>
                  <td className="px-3 py-2.5 tabular-nums">{formatMoney(row.price)}</td>
                  <td className="px-3 py-2.5 tabular-nums">{row.available ?? '—'}</td>
                  <td className="px-3 py-2.5 tabular-nums">{row.prepackFree}</td>
                  <td className="px-3 py-2.5 tabular-nums">{formatMoney(row.marginHint)}</td>
                  <td className="px-3 py-2.5">
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-body-xs',
                        row.active
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-neutral-100 text-neutral-500',
                      )}
                    >
                      {row.active ? t('packs.active') : t('packs.inactive')}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={open} onOpenChange={setOpen}>
        <ModalContent size="md">
          <ModalHeader
            icon={<Package className="size-4" strokeWidth={2} />}
            title={editing ? t('packs.edit') : t('packs.create')}
            description={t('packs.formDesc')}
            onClose={() => setOpen(false)}
          />
          <ModalBody>
            <div>
              <ModalFieldLabel htmlFor="pack-title">{t('packs.field.title')}</ModalFieldLabel>
              <input
                id="pack-title"
                className="h-9 w-full rounded-lg border border-neutral-200 bg-white px-2 dark:border-neutral-700 dark:bg-neutral-900"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div>
              <ModalFieldLabel>{t('packs.field.brand')}</ModalFieldLabel>
              <Select value={boutiqueId || undefined} onValueChange={setBoutiqueId}>
                <SelectTrigger className="h-9 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {boutiques.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <ModalFieldLabel htmlFor="pack-sku">{t('packs.field.sku')}</ModalFieldLabel>
                <input
                  id="pack-sku"
                  className="h-9 w-full rounded-lg border border-neutral-200 bg-white px-2 dark:border-neutral-700 dark:bg-neutral-900"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                />
              </div>
              <div>
                <ModalFieldLabel htmlFor="pack-barcode">{t('packs.field.barcode')}</ModalFieldLabel>
                <input
                  id="pack-barcode"
                  className="h-9 w-full rounded-lg border border-neutral-200 bg-white px-2 dark:border-neutral-700 dark:bg-neutral-900"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <ModalFieldLabel htmlFor="pack-price">{t('packs.field.price')}</ModalFieldLabel>
                <input
                  id="pack-price"
                  type="number"
                  step="0.001"
                  className="h-9 w-full rounded-lg border border-neutral-200 bg-white px-2 dark:border-neutral-700 dark:bg-neutral-900"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </div>
              <div>
                <ModalFieldLabel htmlFor="pack-compare">{t('packs.field.compareAt')}</ModalFieldLabel>
                <input
                  id="pack-compare"
                  type="number"
                  step="0.001"
                  className="h-9 w-full rounded-lg border border-neutral-200 bg-white px-2 dark:border-neutral-700 dark:bg-neutral-900"
                  value={compareAt}
                  onChange={(e) => setCompareAt(e.target.value)}
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-label">
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
              {t('packs.active')}
            </label>

            <div className="grid gap-2">
              <ModalFieldLabel>{t('packs.field.components')}</ModalFieldLabel>
              <ul className="grid gap-1.5">
                {components.map((c) => (
                  <li
                    key={c.componentVariantId}
                    className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 px-2.5 py-1.5 dark:border-neutral-800"
                  >
                    <span className="min-w-0 truncate text-heading-md">
                      {c.title || c.sku || c.componentVariantId.slice(-6)}
                    </span>
                    <input
                      type="number"
                      min={1}
                      aria-label={t('packs.field.componentQty', { name: c.title || c.sku || '' })}
                      className="h-8 w-16 rounded-md border border-neutral-200 bg-white px-1.5 text-center dark:border-neutral-700 dark:bg-neutral-900"
                      value={c.qty}
                      onChange={(e) => {
                        const qty = Math.max(1, Math.floor(Number(e.target.value) || 1))
                        setComponents((prev) =>
                          prev.map((x) =>
                            x.componentVariantId === c.componentVariantId ? { ...x, qty } : x,
                          ),
                        )
                      }}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={t('common.remove')}
                      onClick={() =>
                        setComponents((prev) =>
                          prev.filter((x) => x.componentVariantId !== c.componentVariantId),
                        )
                      }
                    >
                      ×
                    </Button>
                  </li>
                ))}
              </ul>
              <div className="relative">
                <input
                  type="search"
                  name="app-search"
                  autoComplete="off"
                  className="h-9 w-full rounded-lg border border-neutral-200 bg-white px-2 text-body-md dark:border-neutral-700 dark:bg-neutral-900"
                  placeholder={t('packs.searchProduct')}
                  aria-label={t('packs.searchProduct')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {searchPanelOpen ? (
                  <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-md dark:border-neutral-700 dark:bg-neutral-900">
                    <SearchResults
                      query={search}
                      isPending={packSearch.isPending}
                      isFetching={packSearch.isFetching}
                      isFetched={packSearch.isFetched}
                      itemCount={hits.length}
                      isError={packSearch.isError}
                      onRetry={() => void packSearch.refetch()}
                      rowKind="product"
                      listProps={{ className: 'max-h-48 overflow-auto' }}
                    >
                      {hits.map((h) => (
                        <li key={h.id}>
                          <button
                            type="button"
                            className="flex w-full px-3 py-2 text-left text-button hover:bg-neutral-50 dark:hover:bg-white/[0.04]"
                            onClick={() => {
                              setComponents((prev) => [
                                ...prev,
                                {
                                  componentVariantId: h.id,
                                  variantId: h.id,
                                  qty: 1,
                                  title: h.product.title + (h.title ? ` — ${h.title}` : ''),
                                  sku: h.sku,
                                },
                              ])
                              setSearch('')
                            }}
                          >
                            {h.product.title}
                            {h.title ? ` — ${h.title}` : ''}
                          </button>
                        </li>
                      ))}
                    </SearchResults>
                  </div>
                ) : null}
              </div>
            </div>
          </ModalBody>
          <ModalFooter
            cancelLabel={t('packs.cancel')}
            onCancel={() => setOpen(false)}
            confirmLabel={editing ? t('packs.save') : t('packs.create')}
            confirmDisabled={busy || !title.trim()}
            confirmLoading={busy}
            onConfirm={() => void onSave()}
          />
        </ModalContent>
      </Modal>
    </div>
  )
}
