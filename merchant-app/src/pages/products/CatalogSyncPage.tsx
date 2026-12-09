import { Fragment, useEffect, useState } from 'react'
import { SearchResults } from '@/components/ui/search-results'
import { useVariantSearch } from '@/lib/use-variant-search'
import { Link2, Plus, RefreshCw } from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { notifyCatalogSynced } from '@/lib/catalog-events'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import { useI18n, type MessageKey } from '@/lib/i18n'
import {
  fetchCatalogSyncOverview,
  linkMapping,
  linkOrderLineGroup,
  searchVariants,
  syncCatalog,
  type CatalogSyncOverview,
  type CatalogSyncRow,
} from '@/lib/inventory-api'
import { fetchOrderSources } from '@/lib/orders-api'
import { fetchShipperUnmapped, linkShipperProduct } from '@/lib/shipper-api'
import { cn } from '@/lib/utils'
import { CreateProductDialog } from '@/pages/products/CreateProductDialog'
import {
  ProductsEmpty,
  ProductsKpis,
  ProductsPageHeader,
  ProductsToast,
} from '@/pages/products/products-new-ui'
import { px, useProductsToast } from '@/pages/products/products-shared'
import { FilterSelect, FilterSelectItem } from '@afterlead/ui'

const STATUS_KEY: Record<CatalogSyncRow['status'], MessageKey> = {
  linked: 'products.catalogSync.status.linked',
  unlinked: 'products.catalogSync.status.unlinked',
  failed: 'products.catalogSync.status.failed',
}

const STATUS_CLASS: Record<CatalogSyncRow['status'], string> = {
  linked: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  unlinked: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  failed: 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300',
}

type ShipperItem = { id: string; name: string | null; externalSku: string | null; externalVariantId: string }

export function CatalogSyncPage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const canManage = canManageApps(user)
  const { toast, showSuccess, showError, dismiss } = useProductsToast()
  const [data, setData] = useState<CatalogSyncOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [connectionId, setConnectionId] = useState('')
  const [busy, setBusy] = useState(false)
  const [pickerFor, setPickerFor] = useState<string | null>(null)
  const [pickerQ, setPickerQ] = useState('')
  const [createFor, setCreateFor] = useState<CatalogSyncRow | null>(null)
  const [connections, setConnections] = useState<Array<{ id: string; name: string; provider: string }>>([])
  const [shipper, setShipper] = useState<ShipperItem[]>([])
  const [shipperQ, setShipperQ] = useState<Record<string, string>>({})
  const [shipperSearchId, setShipperSearchId] = useState<string | null>(null)

  const catalogLinkSearch = useVariantSearch({
    token,
    query: pickerFor ? pickerQ : '',
    minLength: 1,
    enabled: Boolean(pickerFor && pickerQ.trim()),
  })
  const shipperActiveQ = shipperSearchId ? (shipperQ[shipperSearchId] ?? '') : ''
  const shipperLinkSearch = useVariantSearch({
    token,
    query: shipperActiveQ,
    minLength: 1,
    enabled: Boolean(shipperSearchId && shipperActiveQ.trim()),
  })

  const load = async (opts?: { silent?: boolean }) => {
    if (!token) return
    if (!opts?.silent) setLoading(true)
    try {
      const res = await fetchCatalogSyncOverview(token, {
        connectionId: connectionId || undefined,
        status: status || undefined,
        q: q.trim() || undefined,
      })
      setData(res)
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setLoading(false)
    }
  }

  // Chargement initial + refetch débouncé sur les filtres (patron .then
  // avec drapeau d’annulation, pas d’appel setState synchrone).
  useEffect(() => {
    if (!token) return
    let cancelled = false
    const id = window.setTimeout(() => {
      fetchCatalogSyncOverview(token, {
        connectionId: connectionId || undefined,
        status: status || undefined,
        q: q.trim() || undefined,
      })
        .then((res) => {
          if (!cancelled) setData(res)
        })
        .catch((e: Error) => {
          if (!cancelled) showError(e.message)
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }, 250)
    return () => {
      cancelled = true
      window.clearTimeout(id)
    }
  }, [token, q, status, connectionId, showError])

  useEffect(() => {
    if (!token) return
    let cancelled = false
    fetchOrderSources(token)
      .then((res) => {
        if (cancelled) return
        setConnections(
          res.connections
            .filter((c) => c.provider === 'shopify' || c.provider === 'woocommerce')
            .map((c) => ({ id: c.id, name: c.name, provider: c.provider })),
        )
      })
      .catch(() => undefined)
    fetchShipperUnmapped(token)
      .then((res) => {
        if (!cancelled) setShipper(res.items)
      })
      .catch(() => {
        if (!cancelled) setShipper([])
      })
    return () => {
      cancelled = true
    }
  }, [token])

  async function linkRow(row: CatalogSyncRow, variantId: string) {
    if (!token) return
    try {
      if (row.mappingId) {
        await linkMapping(token, row.mappingId, variantId)
      } else {
        await linkOrderLineGroup(token, {
          variantId,
          connectionId: row.connectionId,
          externalVariantId: row.externalVariantId,
          sku: row.sku,
          title: row.title,
        })
      }
      showSuccess(t('products.catalogSync.linkDone'))
      setPickerFor(null)
      setPickerQ('')
      await load({ silent: true })
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    }
  }

  async function resync(connection: string) {
    if (!token) return
    setBusy(true)
    try {
      await syncCatalog(token, connection)
      notifyCatalogSynced()
      showSuccess(t('products.catalogSync.resyncOk'))
      await load({ silent: true })
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  async function resyncAll() {
    if (!token || connections.length === 0) return
    setBusy(true)
    try {
      for (const c of connections) {
        await syncCatalog(token, c.id)
      }
      notifyCatalogSynced()
      showSuccess(t('products.catalogSync.resyncOk'))
      await load({ silent: true })
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  async function onProductCreated(row: CatalogSyncRow) {
    if (!token) return
    try {
      const hits = await searchVariants(token, row.sku || row.title)
      const hit = hits.find((h) => h.sku && row.sku && h.sku === row.sku) ?? hits[0]
      if (hit) {
        if (row.mappingId) {
          await linkMapping(token, row.mappingId, hit.id)
        } else {
          await linkOrderLineGroup(token, {
            variantId: hit.id,
            connectionId: row.connectionId,
            externalVariantId: row.externalVariantId,
            sku: row.sku,
            title: row.title,
          })
        }
      }
      showSuccess(t('products.catalogSync.createdLinked'))
      setCreateFor(null)
      await load({ silent: true })
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    }
  }

  const kpis = data?.kpi ?? { total: 0, linked: 0, unlinked: 0, failed: 0 }

  return (
    <div className={px.page}>
      <ProductsPageHeader
        title={t('products.catalogSync.title')}
        description={t('products.catalogSync.subtitle')}
        action={
          canManage ? (
            <Button type="button" size="sm" disabled={busy || connections.length === 0} onClick={() => void resyncAll()} loading={busy}>
              <RefreshCw className="size-3.5" />
              {t('products.catalogSync.action.resyncAll')}
            </Button>
          ) : null
        }
      />

      <ProductsKpis
        items={[
          { key: 'total', label: t('products.catalogSync.kpi.total'), value: kpis.total },
          { key: 'linked', label: t('products.catalogSync.kpi.linked'), value: kpis.linked, tone: 'green' },
          { key: 'unlinked', label: t('products.catalogSync.kpi.unlinked'), value: kpis.unlinked, tone: 'amber' },
          { key: 'failed', label: t('products.catalogSync.kpi.failed'), value: kpis.failed, tone: 'red' },
        ]}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          type="search"
          name="app-search"
          autoComplete="off"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('products.catalogSync.search')}
          className={cn(px.input, 'max-w-xs')}
          aria-label={t('products.catalogSync.search')}
        />
        <FilterSelect
          value={connectionId}
          onValueChange={(next) => setConnectionId(next)}
          className={px.select}
          aria-label={t('products.catalogSync.allChannels')}
        >
          <FilterSelectItem value="">{t('products.catalogSync.allChannels')}</FilterSelectItem>
          {connections.map((c) => (
            <FilterSelectItem key={c.id} value={c.id}>
              {c.name}
            </FilterSelectItem>
          ))}
        </FilterSelect>
        <FilterSelect
          value={status}
          onValueChange={(next) => setStatus(next)}
          className={px.select}
          aria-label={t('products.catalogSync.allStatus')}
        >
          <FilterSelectItem value="">{t('products.catalogSync.allStatus')}</FilterSelectItem>
          <FilterSelectItem value="linked">{t('products.catalogSync.status.linked')}</FilterSelectItem>
          <FilterSelectItem value="unlinked">{t('products.catalogSync.status.unlinked')}</FilterSelectItem>
          <FilterSelectItem value="failed">{t('products.catalogSync.status.failed')}</FilterSelectItem>
        </FilterSelect>
      </div>

      {loading && !data ? (
        <ProductsEmpty message={t('common.loading')} />
      ) : (data?.rows.length ?? 0) === 0 ? (
        <ProductsEmpty message={t('products.catalogSync.empty')} />
      ) : (
        <div className={cn(px.card, 'min-h-0 flex-1 overflow-auto')}>
          <table className="w-full border-collapse">
            <thead className="sticky top-0 bg-surface-2">
              <tr>
                <th className={px.th}>{t('products.catalogSync.col.product')}</th>
                <th className={px.th}>{t('products.catalogSync.col.channel')}</th>
                <th className={px.th}>{t('products.catalogSync.col.status')}</th>
                <th className={px.th}>{t('products.catalogSync.col.inventory')}</th>
                <th className={px.th} aria-label="" />
              </tr>
            </thead>
            <tbody>
              {(data?.rows ?? []).map((row) => (
                <Fragment key={row.key}>
                  <tr className={px.row}>
                    <td className={px.td}>
                      <span className="flex items-center gap-2.5">
                        {row.imageUrl ? (
                          <img src={row.imageUrl} alt="" className="size-9 shrink-0 rounded-md object-cover" loading="lazy" />
                        ) : (
                          <span className="size-9 shrink-0 rounded-md bg-neutral-100 dark:bg-neutral-800" />
                        )}
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5">
                            <span className="block truncate font-medium">{row.title}</span>
                            {row.linkedIsBundle ? (
                              <span className="shrink-0 rounded-md bg-violet-50 px-1.5 py-0.5 text-body-xs uppercase tracking-wide text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
                                {t('unmapped.packBadge')}
                              </span>
                            ) : null}
                          </span>
                          <span className="block truncate text-body-sm text-neutral-500 dark:text-neutral-400">
                            {row.sku ?? '—'}
                            {row.ordersCount > 0
                              ? ` · ${t('products.catalogSync.orders', { count: row.ordersCount })}`
                              : ''}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td className={px.td}>
                      <span className="flex items-center gap-2">
                        {row.provider ? (
                          <span className={cn('flex size-6 items-center justify-center rounded-md p-0.5', appLogoBg(row.provider))}>
                            <img src={appLogoSrc(row.provider)} alt="" className="size-full object-contain" />
                          </span>
                        ) : null}
                        <span className="truncate">{row.connectionName ?? '—'}</span>
                      </span>
                    </td>
                    <td className={px.td}>
                      <span className={cn('rounded-full px-2 py-0.5 text-body-xs', STATUS_CLASS[row.status])}>
                        {t(STATUS_KEY[row.status])}
                      </span>
                      {row.reason ? (
                        <span className="mt-1 block max-w-56 text-body-sm text-red-600 dark:text-red-300">{row.reason}</span>
                      ) : null}
                    </td>
                    <td className={px.td}>
                      <span className="block tabular-nums">
                        {t('products.catalogSync.units', { count: row.inventoryAvailable ?? 0 })}
                      </span>
                      <span className="block text-body-sm text-neutral-500 dark:text-neutral-400">
                        {t('products.catalogSync.variants', { linked: row.linkedCount, total: row.variantsCount })}
                      </span>
                    </td>
                    <td className={px.td}>
                      {canManage ? (
                        <span className="flex flex-wrap items-center gap-1.5">
                          {row.status !== 'linked' ? (
                            <>
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                  setPickerFor(pickerFor === row.key ? null : row.key)
                                  setPickerQ(row.sku ?? '')
                                }}
                              >
                                <Link2 className="size-3.5" />
                                {t('products.catalogSync.action.link')}
                              </Button>
                              <Button type="button" variant="secondary" size="sm" onClick={() => setCreateFor(row)}>
                                <Plus className="size-3.5" />
                                {t('products.catalogSync.action.create')}
                              </Button>
                            </>
                          ) : null}
                          {row.connectionId ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={busy}
                              onClick={() => void resync(row.connectionId!)}
                            >
                              <RefreshCw className="size-3.5" />
                              {t('products.catalogSync.action.resync')}
                            </Button>
                          ) : null}
                        </span>
                      ) : (
                        <span className="text-body-sm text-neutral-500 dark:text-neutral-400">
                          {t('products.catalogSync.readonly')}
                        </span>
                      )}
                    </td>
                  </tr>
                  {pickerFor === row.key && canManage ? (
                    <tr className={px.row}>
                      <td colSpan={5} className={cn(px.td, 'bg-neutral-50 dark:bg-neutral-800/40')}>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-body-sm text-neutral-600 dark:text-neutral-300">
                            {t('products.catalogSync.linkTitle')}
                          </span>
                          <input
                            type="search"
                            name="app-search"
                            autoComplete="off"
                            value={pickerQ}
                            onChange={(e) => setPickerQ(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void catalogLinkSearch.refetch()
                            }}
                            placeholder={t('products.catalogSync.linkSearch')}
                            className={cn(px.input, 'max-w-xs')}
                            aria-label={t('products.catalogSync.linkSearch')}
                          />
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => void catalogLinkSearch.refetch()}
                          >
                            {t('products.catalogSync.searchAction')}
                          </Button>
                          {pickerQ.trim() ? (
                            <div className="min-w-[min(100%,280px)] flex-1 basis-full">
                              <SearchResults
                                query={pickerQ}
                                isPending={catalogLinkSearch.isPending}
                                isFetching={catalogLinkSearch.isFetching}
                                isFetched={catalogLinkSearch.isFetched}
                                itemCount={catalogLinkSearch.items.length}
                                isError={catalogLinkSearch.isError}
                                onRetry={() => void catalogLinkSearch.refetch()}
                                rowKind="product"
                              >
                                {catalogLinkSearch.items.slice(0, 5).map((hit) => (
                                  <li key={hit.id}>
                                    <Button type="button" size="sm" onClick={() => void linkRow(row, hit.id)}>
                                      {hit.sku || hit.product.title}
                                      {hit.isBundle ? ` · ${t('unmapped.packBadge')}` : ''}
                                    </Button>
                                  </li>
                                ))}
                              </SearchResults>
                            </div>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {shipper.length ? (
        <div className={cn(px.card, 'mt-4 shrink-0 px-4 py-3.5')}>
          <h2 className="mb-2 text-body-md text-neutral-900 dark:text-neutral-50">
            {t('products.catalogSync.shipperTitle')} ({shipper.length})
          </h2>
          <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {shipper.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-2 py-2.5 text-body-md">
                <span className="min-w-44 font-medium text-neutral-900 dark:text-neutral-50">
                  {item.name || item.externalSku || item.externalVariantId}
                </span>
                {canManage ? (
                  <>
                    <input
                      type="search"
                      name="app-search"
                      autoComplete="off"
                      value={shipperQ[item.id] ?? ''}
                      onFocus={() => setShipperSearchId(item.id)}
                      onChange={(e) => {
                        setShipperSearchId(item.id)
                        setShipperQ((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void shipperLinkSearch.refetch()
                      }}
                      placeholder={t('products.catalogSync.searchVariant')}
                      className={cn(px.input, 'max-w-52')}
                      aria-label={t('products.catalogSync.searchVariant')}
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void shipperLinkSearch.refetch()}
                    >
                      {t('products.catalogSync.searchAction')}
                    </Button>
                    {shipperSearchId === item.id && (shipperQ[item.id] ?? '').trim() ? (
                      <div className="min-w-[min(100%,240px)] flex-1 basis-full">
                        <SearchResults
                          query={shipperQ[item.id] ?? ''}
                          isPending={shipperLinkSearch.isPending}
                          isFetching={shipperLinkSearch.isFetching}
                          isFetched={shipperLinkSearch.isFetched}
                          itemCount={shipperLinkSearch.items.length}
                          isError={shipperLinkSearch.isError}
                          onRetry={() => void shipperLinkSearch.refetch()}
                          rowKind="product"
                        >
                          {shipperLinkSearch.items.slice(0, 3).map((hit) => (
                            <li key={hit.id}>
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => {
                                  if (!token) return
                                  void linkShipperProduct(token, item.id, hit.id)
                                    .then(() => {
                                      setShipper((prev) => prev.filter((s) => s.id !== item.id))
                                      showSuccess(t('products.catalogSync.linkDone'))
                                    })
                                    .catch((e: Error) => showError(e.message))
                                }}
                              >
                                {hit.sku || hit.product.title}
                              </Button>
                            </li>
                          ))}
                        </SearchResults>
                      </div>
                    ) : null}
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <CreateProductDialog
        open={createFor !== null}
        onOpenChange={(open) => {
          if (!open) setCreateFor(null)
        }}
        token={token}
        initial={createFor ? { title: createFor.title, sku: createFor.sku ?? undefined } : undefined}
        onCreated={() => {
          if (createFor) void onProductCreated(createFor)
        }}
        onError={showError}
      />

      <ProductsToast toast={toast} onDismiss={dismiss} />
    </div>
  )
}
