import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Download, Search, X } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { dt, dtFont } from '@/components/data-table'
import { SkeletonTable, FilterSelect, FilterSelectItem } from '@afterlead/ui'
import { formatOrderRef } from '@/lib/format-order-ref'
import { useI18n } from '@/lib/i18n'
import {
  fetchCategories,
  fetchTenantMovements,
  fetchWarehouses,
  type CategoryRow,
  type TenantMovementRow,
  type WarehouseRow,
} from '@/lib/inventory-api'
import { fulfillmentProviderName, isProviderManaged } from '@/lib/wms-warehouse'
import { localizeStoredReason } from '@/lib/movement-reasons'
import { movementTypeLabel } from '@/lib/stock-movement-types'
import { cn } from '@/lib/utils'
import { btnSecondary, filterSelect, searchField } from '@/pages/products/products-ui'
import { formatAppDateTime } from '@/lib/date-format'
import {
  StickyChromeFrame,
  StickyTableShell,
  useStickyTableChrome,
} from '@/components/layout/StickyTableShell'

const MOVE_FILTER_TYPES = [
  'RECEIVE',
  'ADJUST',
  'TRANSFER_OUT',
  'TRANSFER_IN',
  'RESERVE',
  'RELEASE',
  'SHIP',
  'RETURN_IN',
  'DAMAGED',
  'MOVE',
  'PUTAWAY',
  'PICK',
] as const

export function MovementsPage() {
  const { token } = useAuth()
  const { t } = useI18n()
  const [searchParams] = useSearchParams()
  const [items, setItems] = useState<TenantMovementRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [type, setType] = useState('')
  const [qDraft, setQDraft] = useState('')
  const [q, setQ] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [warehouseId, setWarehouseId] = useState('')
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([])
  const [categories, setCategories] = useState<CategoryRow[]>([])
  const [categoryId, setCategoryId] = useState('')
  const [variantId, setVariantId] = useState(() => searchParams.get('variantId') ?? '')
  const pageSize = 50

  const reload = useCallback(async () => {
    if (!token) return
    setLoading(true)
    setError(null)
    try {
      const [res, whs] = await Promise.all([
        fetchTenantMovements(token, {
          type: type || undefined,
          q: q || undefined,
          from: from || undefined,
          to: to || undefined,
          warehouseId: warehouseId || undefined,
          categoryId: categoryId || undefined,
          variantId: variantId || undefined,
          page,
          pageSize,
        }),
        fetchWarehouses(token).catch(() => [] as WarehouseRow[]),
      ])
      setItems(res.items)
      setTotal(res.total)
      setWarehouses(whs.filter((w) => !w.archivedAt))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setLoading(false)
    }
  }, [token, type, q, from, to, warehouseId, categoryId, variantId, page, t])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    if (!token) return
    let cancelled = false
    fetchCategories(token)
      .then((rows) => {
        if (!cancelled) setCategories(rows.filter((c) => !c.archivedAt))
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [token])

  const variantLabel = variantId
    ? (() => {
        const first = items.find((r) => r.variantId === variantId)
        if (!first) return variantId
        return first.variantTitle && first.variantTitle !== first.productTitle
          ? `${first.productTitle} — ${first.variantTitle}`
          : first.productTitle
      })()
    : ''

  useEffect(() => {
    const t = window.setTimeout(() => {
      setPage(1)
      setQ(qDraft.trim())
    }, 250)
    return () => window.clearTimeout(t)
  }, [qDraft])

  function exportCsv() {
    const header = [
      'date',
      'product',
      'variant',
      'sku',
      'type',
      'qty',
      'stockAfter',
      'reason',
      'user',
      'order',
    ]
    const lines = [
      header.join(','),
      ...items.map((r) =>
        [
          r.createdAt,
          JSON.stringify(r.productTitle),
          JSON.stringify(r.variantTitle),
          JSON.stringify(r.sku ?? ''),
          movementTypeLabel(t, r.type),
          r.qty,
          r.stockAfter ?? '',
          JSON.stringify(localizeStoredReason(r, t)),
          JSON.stringify(r.actorName ?? ''),
          JSON.stringify(r.orderRef ?? ''),
        ].join(','),
      ),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${t('products.movements.csvFile')}-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const chrome = useStickyTableChrome()

  return (
    <StickyTableShell
      className={cn('relative min-h-0 flex-1 bg-surface-1 antialiased', dt.primary)}
      contentClassName="gap-0 px-4 py-3"
      style={dtFont}
    >
      <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className={cn('text-page-title', dt.primary)}>
            {t('nav.products.movements')}
          </h1>
        </div>
        <button type="button" className={btnSecondary} onClick={() => exportCsv()} disabled={!items.length}>
          <Download className="size-3.5" />
          {t('products.movements.exportCsv')}
        </button>
      </div>

      {error ? <p className="mb-2 text-button text-red-600">{error}</p> : null}

      <div className="min-w-0 overflow-visible rounded-xl border border-surface-border bg-surface-2 shadow-card">
        {loading ? (
          <div className="p-3">
            <SkeletonTable
              rows={8}
              columnWidths={['120px', '1fr', '1fr', '1fr', '80px', '100px', '100px', '100px', '120px']}
              cellKinds={['medium', 'long', 'medium', 'medium', 'badge', 'medium', 'medium', 'medium', 'medium']}
            />
          </div>
        ) : (
          <>
            <StickyChromeFrame
              chrome={chrome}
              toolbar={
                <div
                  ref={chrome.toolbarRowRef}
                  className="flex flex-wrap items-center gap-2 border-b border-neutral-200 bg-card px-3 py-2.5 dark:border-white/[0.08]"
                >
                  <div className="relative min-w-[200px] flex-1">
                    <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-neutral-400" />
                    <input
                      type="search"
                      name="app-search"
                      autoComplete="off"
                      className={cn(searchField, 'ps-8')}
                      placeholder={t('products.movements.searchPlaceholder')}
                      value={qDraft}
                      onChange={(e) => setQDraft(e.target.value)}
                    />
                  </div>
                  <FilterSelect
                    className={filterSelect}
                    value={type}
                    onValueChange={(next) => {
                      setType(next)
                      setPage(1)
                    }}
                  >
                    <FilterSelectItem value="">{t('stock.movementType.all')}</FilterSelectItem>
                    {MOVE_FILTER_TYPES.map((id) => (
                      <FilterSelectItem key={id} value={id}>
                        {movementTypeLabel(t, id)}
                      </FilterSelectItem>
                    ))}
                  </FilterSelect>
                  <FilterSelect
                    className={filterSelect}
                    value={warehouseId}
                    aria-label={t('products.movements.filter.location')}
                    onValueChange={(next) => {
                      setWarehouseId(next)
                      setPage(1)
                    }}
                  >
                    <FilterSelectItem value="">{t('products.movements.allWarehouses')}</FilterSelectItem>
                    {warehouses.map((w) => (
                      <FilterSelectItem key={w.id} value={w.id}>
                        {w.name}
                        {isProviderManaged(w) && w.fulfillmentProvider
                          ? ` · ${t('warehouses.managedBy', { provider: fulfillmentProviderName(w.fulfillmentProvider) })}`
                          : ''}
                      </FilterSelectItem>
                    ))}
                  </FilterSelect>
                  <FilterSelect
                    className={filterSelect}
                    value={categoryId}
                    aria-label={t('products.movements.filter.category')}
                    onValueChange={(next) => {
                      setCategoryId(next)
                      setPage(1)
                    }}
                  >
                    <FilterSelectItem value="">{t('products.movements.filter.allCategories')}</FilterSelectItem>
                    {categories.map((c) => (
                      <FilterSelectItem key={c.id} value={c.id}>
                        {c.name}
                      </FilterSelectItem>
                    ))}
                  </FilterSelect>
                  {variantId ? (
                    <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-neutral-900 bg-neutral-900 ps-3 pe-1.5 text-body-sm text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900">
                      {t('products.movements.variantChip', { label: variantLabel })}
                      <button
                        type="button"
                        aria-label={t('common.close')}
                        className="inline-flex size-5 items-center justify-center rounded-full hover:bg-white/20 dark:hover:bg-black/10"
                        onClick={() => {
                          setVariantId('')
                          setPage(1)
                        }}
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ) : null}
                  <input
                    type="date"
                    className={filterSelect}
                    value={from}
                    onChange={(e) => {
                      setFrom(e.target.value)
                      setPage(1)
                    }}
                  />
                  <input
                    type="date"
                    className={filterSelect}
                    value={to}
                    onChange={(e) => {
                      setTo(e.target.value)
                      setPage(1)
                    }}
                  />
                </div>
              }
            >
              <div className="overflow-x-auto overflow-y-clip">
                <table className="w-full text-start text-[12.5px]">
                  <thead data-dt-column-header className="bg-[#fafafa] dark:bg-[#2a2a2a]">
                    <tr className="text-body-xs uppercase tracking-[0.04em] text-neutral-500">
                      <th className="px-3.5 py-2.5 font-medium">{t('products.movements.col.date')}</th>
                      <th className="px-3 py-2.5 font-medium">{t('products.movements.col.product')}</th>
                      <th className="px-3 py-2.5 font-medium">{t('products.movements.col.warehouse')}</th>
                      <th className="px-3 py-2.5 font-medium">{t('products.movements.col.type')}</th>
                      <th className="px-3 py-2.5 text-end font-medium">{t('products.movements.col.qty')}</th>
                      <th className="px-3 py-2.5 text-end font-medium">{t('products.movements.col.stockAfter')}</th>
                      <th className="px-3 py-2.5 font-medium">{t('products.movements.col.reason')}</th>
                      <th className="px-3 py-2.5 font-medium">{t('products.movements.col.user')}</th>
                      <th className="px-3.5 py-2.5 font-medium">{t('products.movements.col.order')}</th>
                    </tr>
                  </thead>
                </table>
              </div>
            </StickyChromeFrame>
            <div className="overflow-x-auto">
              <table className="w-full text-start text-[12.5px]">
                <tbody>
              {items.map((r) => (
                <tr
                  key={r.id}
                  className="border-t border-neutral-100 dark:border-white/[0.06]"
                >
                  <td className={cn('whitespace-nowrap px-3.5 py-2.5 tabular-nums', dt.nums, dt.secondary)}>
                    {formatAppDateTime(r.createdAt)}
                  </td>
                  <td className="px-3 py-2.5">
                    <Link
                      to={`/app/products/${r.productId}`}
                      className="font-medium hover:underline"
                    >
                      {r.productTitle}
                    </Link>
                    {(() => {
                      const sub =
                        r.variantTitle && !/^default(\s*title)?$/i.test(r.variantTitle.trim())
                          ? r.variantTitle
                          : null
                      const bits = [sub, r.sku].filter(Boolean)
                      return bits.length ? (
                        <p className={cn('text-body-xs', dt.secondary)}>{bits.join(' · ')}</p>
                      ) : null
                    })()}
                  </td>
                  <td className={cn('px-3 py-2.5 text-body-sm', dt.secondary)}>
                    {r.warehouseName ?? '—'}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-body-xs dark:bg-white/10">
                      {movementTypeLabel(t, r.type)}
                    </span>
                  </td>
                  <td
                    className={cn(
                      'px-3 py-2.5 text-end tabular-nums font-semibold',
                      dt.nums,
                      r.qty > 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : r.qty < 0
                          ? 'text-red-600 dark:text-red-400'
                          : '',
                    )}
                  >
                    {r.qty > 0 ? `+${r.qty}` : r.qty}
                  </td>
                  <td className={cn('px-3 py-2.5 text-end tabular-nums', dt.nums)}>
                    {r.stockAfter ?? '—'}
                  </td>
                  <td className={cn('max-w-[160px] truncate px-3 py-2.5', dt.secondary)}>
                    {localizeStoredReason(r, t) || '—'}
                  </td>
                  <td className={cn('px-3 py-2.5', dt.secondary)}>{r.actorName ?? '—'}</td>
                  <td className="px-3.5 py-2.5">
                    {r.orderId ? (
                      <Link
                        to={`/app/orders?order=${r.orderId}`}
                        className="font-medium text-[var(--brand-orange)] hover:underline"
                      >
                        {formatOrderRef(r.orderRef, r.orderId)}
                      </Link>
                    ) : (
                      <span className={dt.secondary}>—</span>
                    )}
                  </td>
                </tr>
              ))}
              {!items.length ? (
                <tr>
                  <td colSpan={8} className={cn('px-3 py-10 text-center text-body-md', dt.secondary)}>
                    {t('products.movements.empty')}
                  </td>
                </tr>
              ) : null}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <div className="mt-2 flex shrink-0 items-center justify-between gap-2 text-body-sm">
        <span className={dt.secondary}>{t('products.movements.page', { page, count: pageCount })}</span>
        <div className="flex gap-2">
          <button
            type="button"
            className={btnSecondary}
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            {t('common.previous')}
          </button>
          <button
            type="button"
            className={btnSecondary}
            disabled={page >= pageCount}
            onClick={() => setPage((p) => p + 1)}
          >
            {t('common.next')}
          </button>
        </div>
      </div>
    </StickyTableShell>
  )
}
