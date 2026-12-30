import { formatMoney } from '@afterlead/shared'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { MoreHorizontal, Plus } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { hasUiPermission } from '@/auth/access'
import { WmsStationSkeleton } from '@/components/skeletons/page-skeletons'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useI18n } from '@/lib/i18n'
import { isDefaultVariantTitle } from '@/lib/variant-display'
import { fetchInventorySettings } from '@/lib/inventory-api'
import {
  fetchKitCandidateCount,
  fetchKitCandidates,
  ignoreKitCandidates,
  fetchPacks,
  type KitCandidate,
  type PackRow,
} from '@/lib/packs-api'
import { fetchBoutiques } from '@/lib/sales-channels-api'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import { formatBadgeCount, IndexTable as DataTable, type DataTableColumn } from '@afterlead/ui'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import type { VariantSearchHit } from '@/lib/inventory-api'
import { KitEditorModal, type KitEditorMode } from '@/pages/products/KitEditorModal'

type KitsSubTab = 'defined' | 'todo'

/** Catalogue › Kits — define on existing variants or create manual POS kits. */
export function PacksPage() {
  const { token } = useAuth()
  const { t } = useI18n()
  const canSeeCosts = hasUiPermission('analytics.view_costs')
  const { warehouseId } = useWmsWarehouse()
  const [subTab, setSubTab] = useState<KitsSubTab>(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('kits') === 'todo'
      ? 'todo'
      : 'defined',
  )
  const [items, setItems] = useState<PackRow[]>([])
  const [candidates, setCandidates] = useState<KitCandidate[]>([])
  const [candidateTotal, setCandidateTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<KitEditorMode>('define')
  const [editing, setEditing] = useState<PackRow | null>(null)
  const [hostVariant, setHostVariant] = useState<VariantSearchHit | null>(null)
  const [busy, setBusy] = useState(false)
  const [boutiques, setBoutiques] = useState<Array<{ id: string; name: string }>>([])
  const [showFree, setShowFree] = useState(false)

  const reload = useCallback(async () => {
    if (!token) return
    setLoading(true)
    try {
      const [packs, b, cand, candCount, settings] = await Promise.all([
        fetchPacks(token, { warehouseId: warehouseId || undefined }),
        fetchBoutiques(token),
        fetchKitCandidates(token),
        fetchKitCandidateCount(token),
        fetchInventorySettings(token).catch(() => null),
      ])
      setItems(packs.items)
      setCandidates(cand.items)
      setCandidateTotal(candCount.total)
      setBoutiques(b.items.map((x) => ({ id: x.id, name: x.name })))
      setShowFree(Boolean(settings?.bundleComponentHasFreeColumn))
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

  function openDefine() {
    setEditing(null)
    setHostVariant(null)
    setMode('define')
    setOpen(true)
  }

  const openDefineForCandidate = useCallback((c: KitCandidate) => {
    setEditing(null)
    setMode('define')
    setHostVariant({
      id: c.variantId,
      title: c.variantTitle || '',
      sku: c.sku,
      imageUrl: c.imageUrl,
      available: null,
      product: { id: c.productId, title: c.title, imageUrl: c.imageUrl },
    })
    setOpen(true)
  }, [])

  const onIgnoreCandidate = useCallback(
    async (variantId: string) => {
      if (!token || busy) return
      setBusy(true)
      try {
        await ignoreKitCandidates(token, [variantId])
        await reload()
      } catch (e) {
        setError(e instanceof Error ? e.message : t('packs.todo.error'))
      } finally {
        setBusy(false)
      }
    },
    [token, busy, reload, t],
  )

  function openManual() {
    setEditing(null)
    setHostVariant(null)
    setMode('manual')
    setOpen(true)
  }

  function openEdit(row: PackRow) {
    setEditing(row)
    setHostVariant(null)
    setMode('edit')
    setOpen(true)
  }

  const columns = useMemo<Array<DataTableColumn<PackRow>>>(
    () => [
      {
        id: 'name',
        header: t('packs.col.name'),
        primary: true,
        sortValue: (r) => r.title,
        cell: (r) => (
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate">{r.title}</span>
            <span className="text-body-xs text-neutral-500">
              {t('packs.badgeCount', { count: r.componentCount ?? r.components.length })}
              {r.syncedFromShopify ? ` · ${t('packs.syncedFromShopify')}` : ''}
            </span>
          </span>
        ),
      },
      {
        id: 'brand',
        header: t('packs.col.brand'),
        sortValue: (r) => r.boutique?.name ?? '',
        cell: (r) => r.boutique?.name ?? '—',
      },
      {
        id: 'price',
        header: t('packs.col.price'),
        align: 'end',
        sortValue: (r) => r.price,
        cell: (r) => formatMoney(r.price),
      },
      {
        id: 'available',
        header: t('packs.col.available'),
        align: 'end',
        sortValue: (r) => r.available ?? 0,
        cell: (r) => {
          const n = r.available
          if (n == null) return '—'
          const tip = r.kitLimiting
            ? t('packs.kitsPossibleTip', {
                name: r.kitLimiting.title,
                available: r.kitLimiting.available,
                qty: r.kitLimiting.qty,
              })
            : null
          const body = <span className="tabular-nums">{n}</span>
          return tip ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="cursor-help">{body}</span>
              </TooltipTrigger>
              <TooltipContent>{tip}</TooltipContent>
            </Tooltip>
          ) : (
            body
          )
        },
      },
      {
        id: 'prepack',
        header: t('packs.col.prepack'),
        align: 'end',
        sortValue: (r) => r.prepackFree,
        cell: (r) => r.prepackFree,
      },
      ...(canSeeCosts
        ? [
            {
              id: 'margin',
              header: t('packs.col.margin'),
              align: 'end' as const,
              sortValue: (r: PackRow) => r.marginHint ?? Number.NEGATIVE_INFINITY,
              cell: (r: PackRow) =>
                r.marginHint == null ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="cursor-help text-neutral-400">—</span>
                    </TooltipTrigger>
                    <TooltipContent>
                      {t('packs.marginMissingCost', { name: r.marginMissingCost || '—' })}
                    </TooltipContent>
                  </Tooltip>
                ) : (
                  formatMoney(r.marginHint)
                ),
            },
          ]
        : []),
      {
        id: 'status',
        header: t('packs.col.status'),
        secondary: true,
        cell: (r) => (
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-body-xs',
              r.active ? 'bg-emerald-50 text-emerald-700' : 'bg-neutral-100 text-neutral-500',
            )}
          >
            {r.active ? t('packs.active') : t('packs.inactive')}
          </span>
        ),
      },
    ],
    [t, canSeeCosts],
  )

  const candidateColumns = useMemo<Array<DataTableColumn<KitCandidate>>>(
    () => [
      {
        id: 'product',
        header: t('packs.todo.col.product'),
        primary: true,
        sortValue: (r) => r.title,
        cell: (r) => (
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate font-medium">{r.title}</span>
            {r.variantTitle && !isDefaultVariantTitle(r.variantTitle) ? (
              <span className="truncate text-body-xs text-neutral-500">{r.variantTitle}</span>
            ) : null}
          </span>
        ),
      },
      {
        id: 'store',
        header: t('packs.todo.col.store'),
        sortValue: (r) => r.boutique?.name ?? '',
        cell: (r) => r.boutique?.name ?? '—',
      },
      {
        id: 'orders',
        header: t('packs.todo.col.orders'),
        align: 'end',
        sortValue: (r) => r.orderCount,
        cell: (r) => r.orderCount,
      },
      {
        id: 'reason',
        header: t('packs.todo.col.reason'),
        cell: (r) =>
          r.reason === 'shopify_pending' ? t('packs.todo.reason.shopify') : t('packs.todo.reason.title'),
      },
      {
        id: 'actions',
        header: '',
        cell: (r) => (
          <span className="flex flex-wrap justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
            <Button type="button" size="sm" onClick={() => openDefineForCandidate(r)}>
              {t('packs.todo.define')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => void onIgnoreCandidate(r.variantId)}
            >
              {t('packs.todo.ignore')}
            </Button>
          </span>
        ),
      },
    ],
    [t, busy, openDefineForCandidate, onIgnoreCandidate],
  )

  const emptyDefined = !loading && items.length === 0
  const showSkeleton = loading && !items.length

  return showSkeleton ? (
    <WmsStationSkeleton withHeader={false} />
  ) : (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-heading-lg tracking-tight text-neutral-900 dark:text-neutral-100">
            {t('packs.title')}
          </h2>
          <p className="mt-0.5 text-button text-neutral-500">{t('packs.subtitle')}</p>
        </div>
        {subTab === 'defined' ? (
          <div className="flex items-center gap-1.5">
            <Button type="button" size="sm" onClick={openDefine}>
              <Plus className="size-3.5" />
              {t('packs.create')}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" size="sm" variant="secondary" aria-label={t('uiChrome.kit.moreActions')}>
                  <MoreHorizontal className="size-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={openManual}>{t('packs.createManual')}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
      </div>

      <div className="flex gap-1 border-b border-neutral-200 dark:border-neutral-800">
        <button
          type="button"
          className={cn(
            'px-3 py-1.5 text-button',
            subTab === 'defined'
              ? 'border-b-2 border-neutral-900 font-medium text-neutral-900 dark:border-neutral-100 dark:text-neutral-100'
              : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200',
          )}
          onClick={() => setSubTab('defined')}
        >
          {t('packs.sub.defined')}
        </button>
        <button
          type="button"
          aria-label={
            candidateTotal > 0
              ? `${t('packs.sub.todo')} · ${new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(candidateTotal)}`
              : t('packs.sub.todo')
          }
          className={cn(
            'inline-flex items-center gap-1.5 px-3 py-1.5 text-button',
            subTab === 'todo'
              ? 'border-b-2 border-neutral-900 font-medium text-neutral-900 dark:border-neutral-100 dark:text-neutral-100'
              : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200',
          )}
          onClick={() => setSubTab('todo')}
        >
          <span aria-hidden>{t('packs.sub.todo')}</span>
          {(() => {
            const badge = formatBadgeCount(candidateTotal)
            if (!badge) return null
            const exact = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(
              candidateTotal,
            )
            return (
              <span
                title={exact}
                aria-hidden
                className="rounded-full bg-amber-100 px-1.5 py-0.5 text-body-xs font-medium text-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
              >
                {badge}
              </span>
            )
          })()}
        </button>
      </div>

      {error && !open ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-body-md text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      ) : null}

      {subTab === 'todo' ? (
        !loading && candidates.length === 0 ? (
          <p className="py-8 text-body-md text-neutral-500">{t('packs.todo.empty')}</p>
        ) : (
          <DataTable
            rows={candidates}
            columns={candidateColumns}
            rowKey={(r) => r.variantId}
            pageSize={100}
            loading={loading}
            emptyTitle={t('packs.todo.empty')}
            aria-label={t('packs.sub.todo')}
          />
        )
      ) : emptyDefined && candidateTotal === 0 ? (
        <div className="flex flex-1 flex-col items-start justify-center gap-3 py-10">
          <p className="max-w-md text-body-md text-neutral-600 dark:text-neutral-300">{t('packs.empty')}</p>
          <Button type="button" size="sm" onClick={openDefine}>
            <Plus className="size-3.5" />
            {t('packs.emptyCta')}
          </Button>
        </div>
      ) : emptyDefined && candidateTotal > 0 ? (
        <div className="flex flex-1 flex-col items-start justify-center gap-3 py-10">
          <p className="max-w-md text-body-md text-neutral-600 dark:text-neutral-300">{t('packs.empty')}</p>
          <Button type="button" size="sm" variant="secondary" onClick={() => setSubTab('todo')}>
            <span aria-hidden>{t('packs.sub.todo')}</span>
            {(() => {
              const badge = formatBadgeCount(candidateTotal)
              if (!badge) return null
              const exact = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(
                candidateTotal,
              )
              return (
                <span
                  title={exact}
                  aria-label={exact}
                  className="ms-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-body-xs text-amber-800"
                >
                  {badge}
                </span>
              )
            })()}
          </Button>
        </div>
      ) : (
        <DataTable
          rows={items}
          columns={columns}
          rowKey={(r) => r.id}
          onRowClick={openEdit}
          pageSize={100}
          loading={loading}
          emptyTitle={t('packs.empty')}
          aria-label={t('packs.title')}
        />
      )}

      <KitEditorModal
        open={open}
        onOpenChange={setOpen}
        mode={mode}
        editing={editing}
        hostVariant={hostVariant}
        boutiques={boutiques}
        showFree={showFree}
        onSaved={reload}
      />
    </div>
  )
}
