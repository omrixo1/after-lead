import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ExternalLink, Package } from 'lucide-react'
import { Checkbox, Skeleton, SkeletonTable, FilterSelect, FilterSelectItem } from '@afterlead/ui'

import { Button } from '@/components/ui/button'
import { SearchResults } from '@/components/ui/search-results'
import { useVariantSearch } from '@/lib/use-variant-search'
import { OffersCard } from '@/pages/products/OffersCard'
import { BrandSalesCard } from '@/pages/products/BrandSalesCard'
import { QuantityOfferMergeDialog, type OrphanOffer } from '@/pages/products/QuantityOfferMergeDialog'
import { QuantityOffersDialog } from '@/pages/products/QuantityOffersDialog'
import { SuggestedProductsField, type SuggestedProduct } from '@/pages/products/SuggestedProductsField'

import type { WarehouseStockBreakdown } from '@/lib/inventory-api'

import { ApiError } from '@/lib/api'
import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { localizeStoredReason } from '@/lib/movement-reasons'
import { isDefaultVariantTitle } from '@/lib/variant-display'
import { integrationLabel } from '@/lib/sales-channels-api'
import { movementTypeLabel } from '@/lib/stock-movement-types'
import { IndexTable as DataTable, type DataTableColumn } from '@afterlead/ui'
import { dt, dtFont } from '@/components/data-table'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { formatMoneyAmount } from '@afterlead/shared'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  fetchCategories,
  fetchInventorySettings,
  fetchMovements,
  fetchOfferCandidateCount,
  fetchProductDetail,
  fetchWmsVariantBarcodes,
  patchProduct,
  patchVariant,
  setBundleComponents,
  setReorderPoint,
  upsertWmsBarcode,
  type BrandSaleRow,
  type CategoryRow,
  type InventoryMovementRow,
  type InventorySettings,
} from '@/lib/inventory-api'
import { formatOrderRef } from '@/lib/format-order-ref'
import { normalizeShopifyShop, shopifyShopPrefix } from '@/lib/shopify-shop'
import { cn } from '@/lib/utils'
import { bagUnitsOf, expeditionUnitsOf } from '@/lib/stock-figures'
import { PhysicalQty } from '@/components/stock/PhysicalQty'
import { currentAppDateLocale, formatAppDateTime } from '@/lib/date-format'

type VariantRow = {
  id: string
  title: string
  sku: string | null
  barcode?: string | null
  price: unknown
  costPrice: unknown
  isBundle: boolean
  /** « Offre ×N » of a base variant: no stock of its own, availability derived from the base. */
  isQuantityOffer?: boolean
  offer?: { baseVariantId: string; qty: number; baseProductId?: string; baseProductTitle?: string } | null
  /** Offer saved without merging: units still on the offer itself (never counted, never sellable). */
  ownStock?: { onHand: number; sellable: number }
  kitComponentCount?: number
  kitLimiting?: { variantId: string; title: string; available: number; qty: number } | null
  onHand?: number
  reserved?: number
  available?: number | null
  reorderPoint?: number
  byWarehouse?: WarehouseStockBreakdown[]
  levels?: Array<{
    onHand: number
    reserved: number
    reorderPoint: number
    warehouseId?: string
    warehouse?: { id: string; name: string } | null
  }>
  mappings?: Array<{
    externalProductId?: string | null
    externalVariantId: string
    connection?: {
      id?: string
      name?: string
      provider?: string
      externalAccountId?: string
      lastSyncAt?: string | null
    }
  }>
  bundleComponents?: Array<{
    qty: number
    componentVariantId: string
    free?: boolean
    componentVariant?: { id: string; title: string; sku: string | null }
  }>
}

type ChannelLink = {
  externalProductId: string
  connection?: {
    id: string
    name: string
    provider: string
    externalAccountId?: string
    lastSyncAt?: string | null
  }
}

type OrdersSection = {
  openReservations: Array<{
    orderId: string
    externalNumber: string | null
    status: string
    customerName: string
    variantId: string
    qty: number
    createdAt?: string
  }>
  recent: Array<{
    orderId: string
    externalNumber: string | null
    status: string
    customerName: string
    qty: number
    createdAt?: string
  }>
  reservedMismatch: Array<{ variantId: string; levelReserved: number; sumOpen: number }>
}

const NO_SUGGESTED: SuggestedProduct[] = []
const MOVE_FILTER_TYPES = ['RECEIVE', 'ADJUST', 'RESERVE', 'RELEASE', 'SHIP', 'RETURN_IN', 'DAMAGED'] as const

const ORDER_STATUS_TONE: Record<string, string> = {
  PENDING: 'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200',
  CONFIRMED: 'bg-blue-100 text-blue-900 dark:bg-blue-950/50 dark:text-blue-200',
  AWAITING_STOCK: 'bg-violet-100 text-violet-900 dark:bg-violet-950/50 dark:text-violet-200',
  PACKING: 'bg-indigo-100 text-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-200',
  READY_TO_SHIP: 'bg-indigo-100 text-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-200',
  POSTPONED: 'bg-orange-100 text-orange-900 dark:bg-orange-950/50 dark:text-orange-200',
  SHIPPED: 'bg-sky-100 text-sky-900 dark:bg-sky-950/50 dark:text-sky-200',
  OUT_FOR_DELIVERY: 'bg-cyan-100 text-cyan-900 dark:bg-cyan-950/50 dark:text-cyan-200',
  DELIVERY_FAILED: 'bg-red-100 text-red-900 dark:bg-red-950/50 dark:text-red-200',
  DELIVERED: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200',
  PAID: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200',
  CANCELLED: 'bg-red-100 text-red-900 dark:bg-red-950/50 dark:text-red-200',
  RETURN_IN_TRANSIT: 'bg-rose-100 text-rose-900 dark:bg-rose-950/50 dark:text-rose-200',
  RETURNED: 'bg-stone-100 text-stone-800 dark:bg-stone-900/50 dark:text-stone-200',
  UNREACHABLE: 'bg-stone-100 text-stone-800 dark:bg-stone-900/50 dark:text-stone-200',
}

function StatusPill({ status }: { status: string }) {
  const { t } = useI18n()
  const tone = ORDER_STATUS_TONE[status] ?? 'bg-neutral-100 text-neutral-700 dark:bg-white/10 dark:text-neutral-300'
  const label = (t(`workflow.status.${status}` as MessageKey) as string | undefined) ?? status
  return (
    <span className={cn('inline-flex rounded-md px-1.5 py-0.5 text-body-xs', tone)}>
      {label}
    </span>
  )
}

function availTone(available: number, reorderPoint: number) {
  if (available <= 0) return 'text-red-600 dark:text-red-400'
  if (available <= reorderPoint) return 'text-amber-600 dark:text-amber-400'
  return 'text-emerald-600 dark:text-emerald-400'
}

function availCardTone(available: number, reorderPoint: number) {
  if (available <= 0) return 'border-red-200 bg-red-50 dark:border-red-900/40 dark:bg-red-950/30'
  if (available <= reorderPoint) return 'border-amber-200 bg-amber-50 dark:border-amber-900/40 dark:bg-amber-950/30'
  return 'border-emerald-200 bg-emerald-50 dark:border-emerald-900/40 dark:bg-emerald-950/30'
}

function shopifyAdminProductUrl(shopDomain: string | undefined, externalProductId: string | undefined) {
  if (!shopDomain || !externalProductId) return null
  const shop = normalizeShopifyShop(shopDomain)
  const handle = shopifyShopPrefix(shop)
  if (!handle || handle === shop) return `https://${shop}/admin/products/${externalProductId}`
  return `https://admin.shopify.com/store/${handle}/products/${externalProductId}`
}

function isDefaultTitle(title: string) {
  return isDefaultVariantTitle(title)
}

export function ProductDetailSheet({
  productId,
  open,
  onOpenChange,
  onUpdated,
  initialTab,
}: {
  productId: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onUpdated?: () => void
  /** Tab to open on (« Définir les packs » links to `offres`). */
  initialTab?: 'stock' | 'offres' | 'commandes' | 'historique' | 'details'
}) {
  const { token, user } = useAuth()
  const { t } = useI18n()
  const canManage = canManageApps(user)
  const id = productId
  const [tab, setTab] = useState<string>(initialTab ?? 'stock')
  const [offersOpen, setOffersOpen] = useState(false)
  // The "these are quantity offers" link only shows when the sync detected offer candidates on this product.
  const [hasOfferCandidates, setHasOfferCandidates] = useState(false)
  const [mergeOpen, setMergeOpen] = useState(false)
  const [data, setData] = useState<Record<string, unknown> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null)
  const [movements, setMovements] = useState<InventoryMovementRow[]>([])
  const [moveFilter, setMoveFilter] = useState('')
  const [busy, setBusy] = useState(false)
  const [bundleApply, setBundleApply] = useState<{
    variantId: string
    components: Array<{ componentVariantId: string; qty: number }>
    count: number
  } | null>(null)
  const [loading, setLoading] = useState(false)
  const [invSettings, setInvSettings] = useState<InventorySettings | null>(null)
  const [detailDraft, setDetailDraft] = useState({ title: '', description: '' })
  const [categories, setCategories] = useState<CategoryRow[]>([])
  const [aliases, setAliases] = useState<Array<{ id: string; value: string; kind: string }>>([])
  const [aliasDraft, setAliasDraft] = useState('')

  const channelLocked = invSettings?.stockSourceMode === 'CHANNEL'
  const channelName = invSettings?.masterConnection?.name ?? t('productsUi.inv.theStore')
  const channelProvider = invSettings?.masterConnection?.provider
  const channelProviderLabel =
    channelProvider === 'woocommerce' ? 'WooCommerce' : channelProvider === 'shopify' ? 'Shopify' : channelProvider
  const channelLockMsg = channelLocked
    ? t('productsUi.detail.lockMsg', {
        source: channelProviderLabel ? `${channelName} (${channelProviderLabel})` : channelName,
      })
    : null

  useEffect(() => {
    setHasOfferCandidates(false)
    if (!open || !token || !id || !canManage) return
    let cancelled = false
    void fetchOfferCandidateCount(token)
      .then((res) => {
        if (!cancelled) setHasOfferCandidates(res.productIds.includes(id))
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [open, token, id, canManage])

  async function reload() {
    if (!token || !id) return
    const res = await fetchProductDetail(token, id)
    setData(res)
    setDetailDraft({
      title: String(res.title ?? ''),
      description: String(res.description ?? ''),
    })
    const variants = ((res.variants as VariantRow[]) ?? []).filter((v) => !v.isQuantityOffer)
    setSelectedVariantId((prev) => {
      if (prev && variants.some((v) => v.id === prev)) return prev
      return variants[0]?.id ?? null
    })
  }

  useEffect(() => {
    if (!open || !token || !id) {
      if (!open) {
        setData(null)
        setError(null)
        setSelectedVariantId(null)
        setMovements([])
        setTab('stock')
      }
      return
    }
    if (initialTab) setTab(initialTab)
    setLoading(true)
    setError(null)
    void reload()
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false))
    void fetchInventorySettings(token)
      .then(setInvSettings)
      .catch(() => undefined)
    void fetchCategories(token)
      .then((rows) => setCategories(rows.filter((c) => !c.archivedAt)))
      .catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, token, id])

  useEffect(() => {
    if (!open || !token || !selectedVariantId || tab !== 'historique') return
    void fetchMovements(token, selectedVariantId, moveFilter || undefined)
      .then(setMovements)
      .catch(() => setMovements([]))
  }, [open, token, selectedVariantId, moveFilter, tab])

  useEffect(() => {
    if (!open || !token || !selectedVariantId || tab !== 'stock') return
    void fetchWmsVariantBarcodes(token, selectedVariantId)
      .then((r) => setAliases(r.aliases))
      .catch(() => setAliases([]))
  }, [open, token, selectedVariantId, tab])

  // Real variants (own stock) and quantity offers (no stock) are two separate lists.
  const allVariants = (data?.variants as VariantRow[]) ?? []
  const variants = allVariants.filter((v) => !v.isQuantityOffer)
  const offerVariants = allVariants.filter((v) => v.isQuantityOffer)
  const channelLinks = (data?.channelLinks as ChannelLink[]) ?? []
  const ordersSection = data?.ordersSection as OrdersSection | undefined
  const singleDefaultVariant =
    variants.length === 1 && isDefaultTitle(variants[0]?.title ?? '')
  const kitVariant = variants.find((v) => v.isBundle && !v.isQuantityOffer)
  const productIsKit = Boolean(kitVariant)

  const totals = useMemo(() => {
    let onHand = 0
    let reserved = 0
    let available = 0
    let inBags = 0
    let inExpedition = 0
    let value = 0
    let usedCost = false
    let usedPrice = false
    let maxReorder = 0
    const byWh = new Map<string, WarehouseStockBreakdown>()
    for (const v of variants) {
      // Offers have no stock of their own: they never count in the product totals.
      if (v.isQuantityOffer) continue
      const oh = v.onHand ?? v.levels?.reduce((s, l) => s + l.onHand, 0) ?? 0
      const rs = v.reserved ?? v.levels?.reduce((s, l) => s + l.reserved, 0) ?? 0
      onHand += oh
      reserved += channelLocked ? 0 : rs
      available += channelLocked ? oh : (v.available ?? oh - rs)
      inBags += bagUnitsOf(v.byWarehouse)
      inExpedition += expeditionUnitsOf(v.byWarehouse)
      const cost = v.costPrice != null ? Number(v.costPrice) : NaN
      // Valeur stock = Σ qty × coût uniquement (jamais le prix de vente).
      if (Number.isFinite(cost) && cost > 0) {
        usedCost = true
        value += cost * oh
      } else if (oh > 0) {
        usedPrice = true // reused as « coût manquant »
      }
      maxReorder = Math.max(
        maxReorder,
        v.reorderPoint ?? v.levels?.reduce((m, l) => Math.max(m, l.reorderPoint), 0) ?? 0,
      )
      for (const w of v.byWarehouse ?? []) {
        const prev = byWh.get(w.warehouseId)
        byWh.set(w.warehouseId, {
          warehouseId: w.warehouseId,
          warehouseName: w.warehouseName,
          onHand: (prev?.onHand ?? 0) + w.onHand,
          reserved: (prev?.reserved ?? 0) + w.reserved,
          available: (prev?.available ?? 0) + w.available,
          reorderPoint: Math.max(prev?.reorderPoint ?? 0, w.reorderPoint),
        })
      }
    }
    return {
      onHand,
      reserved,
      available,
      inBags,
      inExpedition,
      value,
      maxReorder,
      valueBasis: usedCost && !usedPrice
        ? ('cost' as const)
        : usedPrice
          ? ('missing' as const)
          : usedCost
            ? ('cost' as const)
            : ('none' as const),
      byWarehouse: [...byWh.values()],
    }
  }, [variants, channelLocked])

  // Offers converted without merging still hold units: orphaned until merged into their base.
  const orphanOffers = useMemo<OrphanOffer[]>(
    () =>
      allVariants.flatMap((v) => {
        const base = v.offer ? allVariants.find((b) => b.id === v.offer!.baseVariantId) : undefined
        if (!v.isQuantityOffer || !v.offer || !base || (v.ownStock?.onHand ?? 0) <= 0) return []
        return [
          {
            variantId: v.id,
            title: v.title,
            baseVariantId: base.id,
            baseTitle: base.title,
            qty: v.offer.qty,
            units: v.ownStock?.sellable ?? 0,
          },
        ]
      }),
    [allVariants],
  )
  const orphanUnits = allVariants.reduce((sum, v) => sum + (v.isQuantityOffer ? (v.ownStock?.onHand ?? 0) : 0), 0)
  const mergeableOrphans = orphanOffers.filter((o) => o.units > 0)

  const shopifyLink = useMemo(() => {
    const link = channelLinks.find((c) => c.connection?.provider === 'shopify')
    if (link) {
      return shopifyAdminProductUrl(link.connection?.externalAccountId, link.externalProductId)
    }
    for (const v of allVariants) {
      for (const m of v.mappings ?? []) {
        if (m.connection?.provider === 'shopify' && m.externalProductId) {
          return shopifyAdminProductUrl(m.connection.externalAccountId, m.externalProductId)
        }
      }
    }
    return null
  }, [channelLinks, allVariants])

  const channels = useMemo(() => {
    const map = new Map<string, { name: string; provider: string }>()
    for (const c of channelLinks) {
      if (c.connection) map.set(c.connection.id, c.connection)
    }
    for (const v of allVariants) {
      for (const m of v.mappings ?? []) {
        if (m.connection?.id) map.set(m.connection.id, m.connection as { name: string; provider: string })
      }
    }
    return [...map.values()]
  }, [channelLinks, allVariants])

  function patchLocalLevel(
    variantId: string,
    patch: Partial<{ onHand: number; reserved: number; reorderPoint: number }>,
  ) {
    setData((prev) => {
      if (!prev) return prev
      const nextVariants = ((prev.variants as VariantRow[]) ?? []).map((v) => {
        if (v.id !== variantId) return v
        const level = v.levels?.[0] ?? { onHand: 0, reserved: 0, reorderPoint: 0 }
        return {
          ...v,
          levels: [{ ...level, ...patch }],
        }
      })
      return { ...prev, variants: nextVariants }
    })
  }

  const multiVariant = variants.length > 1
  const brandSales = (Array.isArray(data?.brandSales) ? data.brandSales : []) as BrandSaleRow[]

  const variantStockColumns = useMemo<Array<DataTableColumn<VariantRow>>>(
    () => [
      {
        id: 'variant',
        header: t('productsUi.compare.col.variant'),
        primary: true,
        cell: (v) => {
          const label =
            singleDefaultVariant || isDefaultTitle(v.title) ? t('productsUi.col.product') : v.title
          return (
            <span className="max-w-44 truncate" title={label}>
              {label}
              {v.isBundle && (v.bundleComponents?.length ?? 0) > 0 ? (
                <span className="ms-1 text-body-xs text-neutral-500">
                  {t('packs.badgeCount', { count: v.bundleComponents!.length })}
                </span>
              ) : v.isBundle ? (
                <span className="ms-1 text-body-xs text-neutral-500">{t('packs.badgeUnconfigured')}</span>
              ) : null}
            </span>
          )
        },
      },
      {
        id: 'sku',
        header: 'SKU',
        cell: (v) => (
          <span onClick={(e) => e.stopPropagation()}>
            <InlineText
              value={v.sku ?? ''}
              placeholder={t('productsUi.detail.addSku')}
              disabled={!canManage}
              mono
              onSave={async (sku) => {
                if (!token) return
                await patchVariant(token, v.id, { sku: sku || null })
                setData((prev) => {
                  if (!prev) return prev
                  return {
                    ...prev,
                    variants: ((prev.variants as VariantRow[]) ?? []).map((x) =>
                      x.id === v.id ? { ...x, sku: sku || null } : x,
                    ),
                  }
                })
                onUpdated?.()
              }}
            />
          </span>
        ),
      },
      {
        id: 'barcode',
        header: t('productsUi.detail.col.barcode'),
        secondary: true,
        cell: (v) => (
          <span onClick={(e) => e.stopPropagation()}>
            <InlineText
              value={v.barcode ?? ''}
              placeholder={t('productsUi.detail.barcodePh')}
              disabled={!canManage}
              mono
              onSave={async (barcode) => {
                if (!token) return
                if (barcode.trim()) {
                  await upsertWmsBarcode(token, v.id, { value: barcode.trim(), kind: 'EAN' })
                }
                setData((prev) => {
                  if (!prev) return prev
                  return {
                    ...prev,
                    variants: ((prev.variants as VariantRow[]) ?? []).map((x) =>
                      x.id === v.id ? { ...x, barcode: barcode || null } : x,
                    ),
                  }
                })
                onUpdated?.()
              }}
            />
          </span>
        ),
      },
      {
        id: 'price',
        header: t('productsUi.detail.col.price'),
        align: 'end',
        secondary: true,
        cell: (v) => formatMoneyAmount(Number(v.price ?? 0)),
      },
      {
        id: 'cost',
        header: t('productsUi.detail.col.cost'),
        align: 'end',
        secondary: true,
        cell: (v) => (
          <span onClick={(e) => e.stopPropagation()}>
            <InlineNumber
              value={v.costPrice != null ? Number(v.costPrice) : null}
              placeholder="—"
              disabled={!canManage}
              onSave={async (n) => {
                if (!token) return
                await patchVariant(token, v.id, { costPrice: n })
                setData((prev) => {
                  if (!prev) return prev
                  return {
                    ...prev,
                    variants: ((prev.variants as VariantRow[]) ?? []).map((x) =>
                      x.id === v.id ? { ...x, costPrice: n } : x,
                    ),
                  }
                })
                onUpdated?.()
              }}
            />
          </span>
        ),
      },
      {
        id: 'physical',
        header: t('productsUi.detail.physical'),
        align: 'end',
        secondary: true,
        cell: (v) => {
          const onHand = v.onHand ?? v.levels?.reduce((s, l) => s + l.onHand, 0) ?? 0
          return (
            <PhysicalQty
              value={onHand}
              inBags={bagUnitsOf(v.byWarehouse)}
              inExpedition={expeditionUnitsOf(v.byWarehouse)}
            />
          )
        },
      },
      {
        id: 'reserved',
        header: t('productsUi.detail.reserved'),
        align: 'end',
        secondary: true,
        cell: (v) => {
          const reservedRaw = v.reserved ?? v.levels?.reduce((s, l) => s + l.reserved, 0) ?? 0
          return channelLocked ? 0 : reservedRaw
        },
      },
      {
        id: 'available',
        header: t('productsUi.detail.available'),
        align: 'end',
        secondary: true,
        cell: (v) => {
          const onHand = v.onHand ?? v.levels?.reduce((s, l) => s + l.onHand, 0) ?? 0
          const reservedRaw = v.reserved ?? v.levels?.reduce((s, l) => s + l.reserved, 0) ?? 0
          const reserved = channelLocked ? 0 : reservedRaw
          const available = channelLocked ? onHand : (v.available ?? onHand - reserved)
          const reorder =
            v.reorderPoint ?? v.levels?.reduce((m, l) => Math.max(m, l.reorderPoint), 0) ?? 0
          const isKit = Boolean(v.isBundle && !v.isQuantityOffer)
          const tip = channelLocked
            ? t('productsUi.detail.managedByStore')
            : isKit && v.kitLimiting
              ? t('packs.kitsPossibleTip', {
                  name: v.kitLimiting.title,
                  available: v.kitLimiting.available,
                  qty: v.kitLimiting.qty,
                })
              : warehouseBreakdownTitle(v.byWarehouse) || t('productsUi.detail.available')
          return (
            <TooltipProvider delayDuration={300}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span
                    className={cn(
                      'cursor-help font-medium tabular-nums',
                      availTone(available, reorder),
                      dt.nums,
                    )}
                    title={tip}
                  >
                    {isKit ? t('packs.kitsPossible', { count: available }) : available}
                  </span>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs">{tip}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )
        },
      },
      {
        id: 'reorder',
        header: t('productsUi.inv.col.reorder'),
        align: 'end',
        secondary: true,
        cell: (v) => {
          const reorder =
            v.reorderPoint ?? v.levels?.reduce((m, l) => Math.max(m, l.reorderPoint), 0) ?? 0
          return (
            <span onClick={(e) => e.stopPropagation()}>
              <InlineNumber
                value={reorder}
                disabled={!canManage || channelLocked}
                integer
                onSave={async (n) => {
                  if (!token || n == null) return
                  await setReorderPoint(token, v.id, Math.max(0, Math.floor(n)))
                  patchLocalLevel(v.id, { reorderPoint: Math.max(0, Math.floor(n)) })
                  onUpdated?.()
                }}
              />
            </span>
          )
        },
      },
    ],
  [
    t,
    token,
    canManage,
    channelLocked,
    singleDefaultVariant,
    onUpdated,
    patchLocalLevel,
  ],
)

  const offerBlockColumns = useMemo<Array<DataTableColumn<VariantRow>>>(
    () => [
      {
        id: 'offer',
        header: t('qoffers.block.col.offer'),
        primary: true,
        cell: (v) => (
          <>
            {v.title}
            {v.offer ? (
              <span className="ms-1 rounded-md bg-neutral-100 px-1.5 py-0.5 text-body-xs text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
                {t('qoffers.badge', { n: v.offer.qty })}
              </span>
            ) : null}
          </>
        ),
      },
      { id: 'sku', header: 'SKU', cell: (v) => <span className={cn('font-mono text-body-sm', dt.secondary)}>{v.sku ?? '—'}</span> },
      {
        id: 'price',
        header: t('productsUi.detail.col.price'),
        align: 'end',
        cell: (v) => formatMoneyAmount(Number(v.price ?? 0)),
      },
      {
        id: 'base',
        header: t('qoffers.block.col.base'),
        secondary: true,
        cell: (v) => (
          <span className={cn('text-body-sm', dt.secondary)}>
            {v.offer
              ? t('qoffers.offerOf', { n: v.offer.qty, product: v.offer.baseProductTitle ?? '' })
              : '—'}
          </span>
        ),
      },
    ],
    [t],
  )

  function warehouseBreakdownTitle(rows?: WarehouseStockBreakdown[]) {
    if (!rows?.length) return undefined
    return rows.map((w) => `${w.warehouseName}: ${w.available}`).join(' · ')
  }

  const status = String(data?.status ?? 'ACTIVE')
  const imageUrl = (data?.imageUrl as string | null) ?? null

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="flex w-full flex-col gap-0 overflow-hidden bg-surface-2 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[780px] sm:max-w-[780px] dark:text-neutral-100"
        style={dtFont}
      >
        <ModalHeader
          className="sticky top-0 z-10 shrink-0 border-b border-neutral-100 bg-surface-2 pb-4 pt-5 dark:border-white/[0.08]"
          title={
            <span className="sr-only">
              {data ? String(data.title ?? '') : t('productsUi.col.product')}
            </span>
          }
          description={<span className="sr-only">{t('productsUi.detail.srDesc')}</span>}
          onClose={() => onOpenChange(false)}
        >
          {data ? (
            <div className="flex items-start gap-4">
              <div className="flex size-[72px] shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-neutral-100 ring-1 ring-black/[0.04] dark:bg-white/10 dark:ring-white/10">
                {imageUrl ? (
                  <img src={imageUrl} alt="" className="size-full object-cover" />
                ) : (
                  <Package className="size-7 text-neutral-400" />
                )}
              </div>
              <div className="min-w-0 flex-1 pt-0.5">
                <div className={cn('text-chart-value tracking-tight', dt.primary)}>
                  {String(data.title ?? '')}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span
                    className={cn(
                      'rounded-md px-2 py-0.5 text-body-xs',
                      status === 'ACTIVE'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                        : 'bg-neutral-200 text-neutral-700 dark:bg-white/10 dark:text-neutral-300',
                    )}
                  >
                    {status === 'ACTIVE' ? t('productsUi.status.active') : t('productsUi.status.archived')}
                  </span>
                  {channels.map((c) => (
                    <span
                      key={`${c.provider}-${c.name}`}
                      className="rounded-md bg-neutral-100 px-2 py-0.5 text-body-xs text-neutral-600 dark:bg-white/10 dark:text-neutral-300"
                      title={c.name}
                    >
                      {c.provider === 'shopify' ? 'Shopify' : c.name}
                    </span>
                  ))}
                  {shopifyLink ? (
                    <a
                      href={shopifyLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-body-sm text-neutral-600 underline-offset-2 hover:bg-neutral-100 hover:underline dark:text-neutral-300 dark:hover:bg-white/10"
                    >
                      {t('productsUi.detail.viewOnShopify')}
                      <ExternalLink className="size-3" />
                    </a>
                  ) : null}
                </div>
              </div>
            </div>
          ) : (
            <div className={cn('text-heading-lg', dt.primary)}>
              {loading ? t('productsUi.detail.loading') : t('productsUi.col.product')}
            </div>
          )}
        </ModalHeader>

        <Tabs
          value={tab}
          onValueChange={setTab}
          className="flex min-h-0 flex-1 flex-col gap-0"
        >
          <div className="shrink-0 border-b border-neutral-200 px-5 dark:border-white/10">
            <TabsList
              variant="line"
              className="h-8 w-full justify-start gap-0 rounded-none bg-transparent p-0"
              indicatorClassName="group-data-horizontal/tabs:bottom-0 bg-[var(--brand-orange)]"
            >
              {(
                [
                  ['stock', t('productsUi.detail.tab.stock')],
                  ['offres', t('productsUi.detail.tab.offers')],
                  ['commandes', t('productsUi.detail.tab.orders')],
                  ['historique', t('productsUi.detail.tab.history')],
                  ['details', t('productsUi.detail.tab.details')],
                ] as const
              ).map(([value, label]) => (
                <TabsTrigger
                  key={value}
                  value={value}
                  className={cn(
                    'h-8 flex-none rounded-none border-0 bg-transparent px-3 text-[12.5px] font-medium',
                    'text-neutral-500 shadow-none hover:text-neutral-900',
                    'dark:text-neutral-400 dark:hover:text-neutral-100',
                    ['data-active:bg-transparent', 'data-active:text-neutral-900', 'data-active:shadow-none'],
                    'dark:data-active:bg-transparent dark:data-active:text-neutral-100',
                  )}
                >
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {error ? <p className="mb-3 text-body-md text-red-600">{error}</p> : null}
            {loading && !data ? (
              <div className="space-y-3" aria-busy>
                <Skeleton className="h-16 w-full rounded-xl" />
                <Skeleton className="h-4 w-2/3" />
                <SkeletonTable rows={4} columns={3} />
              </div>
            ) : null}

            {data ? (
              <>
                {token && id ? (
                  <QuantityOffersDialog
                    open={offersOpen}
                    onClose={() => setOffersOpen(false)}
                    token={token}
                    productId={id}
                    onApplied={async () => {
                      await reload()
                      onUpdated?.()
                    }}
                  />
                ) : null}
                {token && id && mergeableOrphans.length > 0 ? (
                  <QuantityOfferMergeDialog
                    open={mergeOpen}
                    onClose={() => setMergeOpen(false)}
                    token={token}
                    productId={id}
                    offers={mergeableOrphans}
                    onApplied={async () => {
                      await reload()
                      onUpdated?.()
                    }}
                  />
                ) : null}
                <TabsContent value="stock" className="mt-0 space-y-5 outline-none">
                  {channelLocked ? (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-body-md text-amber-950 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100">
                      <p className="font-medium">{channelLockMsg}</p>
                      {shopifyLink ? (
                        <a
                          href={shopifyLink}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1.5 inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline"
                        >
                          {t('productsUi.detail.openInShopify')} <ExternalLink className="size-3" />
                        </a>
                      ) : null}
                    </div>
                  ) : null}

                  <TooltipProvider delayDuration={300}>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
                      <div
                        className={cn(
                          'rounded-2xl border px-4 py-4 sm:col-span-2',
                          availCardTone(totals.available, totals.maxReorder),
                        )}
                      >
                        <div className={cn('text-body-sm tracking-wide', dt.secondary)}>
                          {productIsKit ? t('packs.badge') : t('productsUi.detail.available')}
                        </div>
                        <div className="mt-1">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <div
                                className={cn(
                                  productIsKit
                                    ? 'text-heading-lg tracking-tight'
                                    : 'text-display-lg tracking-tight tabular-nums',
                                  availTone(totals.available, totals.maxReorder),
                                  dt.nums,
                                  'cursor-help',
                                )}
                                title={
                                  productIsKit && kitVariant?.kitLimiting
                                    ? t('packs.kitsPossibleTip', {
                                        name: kitVariant.kitLimiting.title,
                                        available: kitVariant.kitLimiting.available,
                                        qty: kitVariant.kitLimiting.qty,
                                      })
                                    : warehouseBreakdownTitle(totals.byWarehouse)
                                }
                              >
                                {productIsKit
                                  ? t('packs.kitsPossible', { count: totals.available })
                                  : totals.available}
                              </div>
                            </TooltipTrigger>
                            <TooltipContent className="max-w-xs">
                              {channelLocked
                                ? t('productsUi.detail.managedByStore')
                                : productIsKit && kitVariant?.kitLimiting
                                  ? t('packs.kitsPossibleTip', {
                                      name: kitVariant.kitLimiting.title,
                                      available: kitVariant.kitLimiting.available,
                                      qty: kitVariant.kitLimiting.qty,
                                    })
                                  : warehouseBreakdownTitle(totals.byWarehouse) ||
                                    t('productsUi.detail.allWarehouses')}
                              {!productIsKit ? (
                              <p className="mt-1 text-body-xs opacity-80">
                                {t('productsUi.detail.editFromInventory')}
                              </p>
                              ) : null}
                            </TooltipContent>
                          </Tooltip>
                          <Link
                            to="/app/products/inventory"
                            className={cn(
                              'mt-2 inline-flex text-body-sm underline-offset-2 hover:underline',
                              dt.secondary,
                            )}
                          >
                            {t('productsUi.detail.manageInInventory')}
                          </Link>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-3 sm:col-span-3 sm:grid-cols-3">
                        <div className={cn('rounded-2xl border px-3.5 py-4', dt.surface, dt.headerLine)}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <div className={cn('cursor-help text-body-sm', dt.secondary)}>
                                {t('productsUi.detail.reserved')}
                              </div>
                            </TooltipTrigger>
                            <TooltipContent>
                              {t('productsUi.detail.reservedHelp')}
                            </TooltipContent>
                          </Tooltip>
                          <div
                            className={cn(
                              'mt-1.5 text-display-sm tabular-nums',
                              dt.primary,
                              dt.nums,
                            )}
                          >
                            {totals.reserved}
                          </div>
                        </div>
                        <div className={cn('rounded-2xl border px-3.5 py-4', dt.surface, dt.headerLine)}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <div className={cn('cursor-help text-body-sm', dt.secondary)}>
                                {t('productsUi.detail.physical')}
                              </div>
                            </TooltipTrigger>
                            <TooltipContent>{t('productsUi.detail.physicalHelp')}</TooltipContent>
                          </Tooltip>
                          <div
                            className={cn(
                              'mt-1.5 text-display-sm tabular-nums',
                              dt.primary,
                              dt.nums,
                            )}
                          >
                            <PhysicalQty value={totals.onHand} inBags={totals.inBags} inExpedition={totals.inExpedition} />
                          </div>
                        </div>
                        <div className={cn('rounded-2xl border px-3.5 py-4', dt.surface, dt.headerLine)}>
                          <div className={cn('text-body-sm', dt.secondary)}>{t('productsUi.detail.value')}</div>
                          <div
                            className={cn(
                              'mt-1.5 text-display-sm tabular-nums',
                              dt.primary,
                              dt.nums,
                            )}
                          >
                            {totals.valueBasis === 'cost'
                              ? `${totals.value.toLocaleString(currentAppDateLocale(), {
                                  minimumFractionDigits: 0,
                                  maximumFractionDigits: 3,
                                })}`
                              : '—'}
                          </div>
                          <p className={cn('mt-1.5 text-body-xs', dt.secondary)}>
                            {totals.valueBasis === 'cost'
                              ? t('productsUi.detail.valueBasis')
                              : totals.valueBasis === 'missing'
                                ? t('productsUi.detail.fillCosts')
                                : t('productsUi.detail.missingCost')}
                          </p>
                        </div>
                      </div>
                    </div>
                  </TooltipProvider>

                  <div className="flex items-start justify-between gap-3 rounded-2xl border border-neutral-200 px-4 py-3.5 dark:border-white/10">
                    <div className="min-w-0 pe-2">
                      <div className={cn('text-body-md', dt.primary)}>{t('productsUi.detail.active')}</div>
                      <p className={cn('mt-1 text-body-sm', dt.secondary)}>
                        {t('productsUi.detail.activeHelp')}
                      </p>
                    </div>
                    <Switch
                      checked={status === 'ACTIVE'}
                      disabled={!canManage || busy || !id}
                      onCheckedChange={(v) => {
                        if (!token || !id) return
                        const next = v ? 'ACTIVE' : 'ARCHIVED'
                        setBusy(true)
                        setData((prev) => (prev ? { ...prev, status: next } : prev))
                        void patchProduct(token, id, { status: next })
                          .then(() => onUpdated?.())
                          .catch((err: Error) => {
                            setError(err.message)
                            setData((prev) =>
                              prev ? { ...prev, status: v ? 'ARCHIVED' : 'ACTIVE' } : prev,
                            )
                          })
                          .finally(() => setBusy(false))
                      }}
                      aria-label={t('productsUi.detail.active')}
                    />
                  </div>

                  {token ? (
                    <BrandSalesCard
                      token={token}
                      canManage={Boolean(canManage)}
                      rows={brandSales}
                      multiVariant={multiVariant}
                      onChanged={() => {
                        void reload().then(() => onUpdated?.())
                      }}
                    />
                  ) : null}

                  <div>
                    <div className="mb-2 flex items-baseline justify-between gap-2">
                      <h3 className={cn('text-body-md', dt.primary)}>
                        {multiVariant ? t('productsUi.detail.variants', { count: variants.length }) : t('productsUi.detail.stockDetail')}
                      </h3>
                      <div className="flex items-center gap-3">
                        <Link
                          to="/app/products/inventory"
                          className={cn('text-body-xs underline-offset-2 hover:underline', dt.secondary)}
                        >
                          {t('productsUi.detail.adjustInInventory')}
                        </Link>
                      </div>
                    </div>
                  <DataTable
                    className={cn('overflow-x-auto rounded-2xl', dt.surface, dt.headerLine)}
                    rows={variants}
                    columns={variantStockColumns}
                    rowKey={(v) => v.id}
                    onRowClick={(v) => setSelectedVariantId(v.id)}
                    pageSize={50}
                    aria-label={
                      multiVariant
                        ? t('productsUi.detail.variants', { count: variants.length })
                        : t('productsUi.detail.stockDetail')
                    }
                  />
                  {selectedVariantId && canManage ? (
                    <div className="mt-4 rounded-xl border border-neutral-200 p-3 dark:border-white/10">
                      <p className="text-body-sm text-neutral-700 dark:text-neutral-200">
                        {t('productsUi.detail.aliases')}
                      </p>
                      <ul className="mt-2 space-y-1 text-body-sm font-mono text-neutral-600 dark:text-neutral-300">
                        {aliases.map((a) => (
                          <li key={a.id}>
                            {a.value}{' '}
                            <span className="text-neutral-400">({a.kind})</span>
                          </li>
                        ))}
                        {aliases.length === 0 ? (
                          <li className="font-sans text-neutral-400">{t('productsUi.detail.noAlias')}</li>
                        ) : null}
                      </ul>
                      <div className="mt-2 flex gap-2">
                        <input
                          className="h-8 flex-1 rounded-md border px-2 font-mono text-body-sm"
                          placeholder={t('productsUi.detail.newAlias')}
                          value={aliasDraft}
                          onChange={(e) => setAliasDraft(e.target.value)}
                        />
                        <button
                          type="button"
                          className="rounded-md border px-2 text-button"
                          disabled={!aliasDraft.trim() || !token}
                          onClick={() => {
                            if (!token || !selectedVariantId || !aliasDraft.trim()) return
                            void upsertWmsBarcode(token, selectedVariantId, {
                              value: aliasDraft.trim(),
                              kind: 'ALIAS',
                            })
                              .then(() => fetchWmsVariantBarcodes(token, selectedVariantId))
                              .then((r) => {
                                setAliases(r.aliases)
                                setAliasDraft('')
                              })
                              .catch((e) =>
                                setError(e instanceof Error ? e.message : t('productsUi.detail.aliasRejected')),
                              )
                          }}
                        >
                          {t('productsUi.detail.add')}
                        </button>
                      </div>
                    </div>
                  ) : null}
                  </div>
                </TabsContent>

                <TabsContent value="offres" className="mt-0 space-y-4 outline-none">
                  <OffersCard
                    productId={id}
                    variants={variants.filter((v) => !v.isBundle).map((v) => ({ id: v.id, title: v.title }))}
                    singleDefault={singleDefaultVariant}
                    canManage={canManage}
                    surfaceClassName={cn(dt.surface, dt.headerLine)}
                  />
                  {orphanUnits > 0 ? (
                    <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-body-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                      <p className="flex min-w-0 flex-1 items-start gap-2">
                        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                        <span>
                          <span className="block font-medium">
                            {t('qoffers.orphan.title', {
                              title: offerVariants
                                .filter((v) => (v.ownStock?.onHand ?? 0) > 0)
                                .map((v) => v.title)
                                .join(', '),
                              units: orphanUnits,
                            })}
                          </span>
                          {t('qoffers.orphan.body', {
                            base: [...new Set(orphanOffers.map((o) => o.baseTitle))].join(', '),
                          })}
                        </span>
                      </p>
                      {canManage && token && id && mergeableOrphans.length > 0 ? (
                        <Button type="button" size="sm" onClick={() => setMergeOpen(true)}>
                          {t('qoffers.orphan.merge')}
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                  {offerVariants.length > 0 || hasOfferCandidates ? (
                  <>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className={cn('text-heading-md', dt.primary)}>
                      {t('qoffers.block.title', { count: offerVariants.length })}
                    </h3>
                    {canManage &&
                    token &&
                    id &&
                    (hasOfferCandidates || offerVariants.length > 0) &&
                    variants.filter((x) => !x.isBundle).length > 0 ? (
                      <Button type="button" size="sm" variant="outline" onClick={() => setOffersOpen(true)}>
                        {offerVariants.length > 0 ? t('qoffers.block.edit') : t('qoffers.open')}
                      </Button>
                    ) : null}
                  </div>
                  <p className={cn('text-body-sm', dt.secondary)}>{t('qoffers.derivedTip')}</p>
                  {offerVariants.length > 0 ? (
                  <DataTable
                    className={cn('overflow-x-auto rounded-2xl', dt.surface, dt.headerLine)}
                    rows={offerVariants}
                    columns={offerBlockColumns}
                    rowKey={(v) => v.id}
                    pageSize={50}
                    aria-label={t('qoffers.block.title', { count: offerVariants.length })}
                  />
                  ) : null}
                  </>
                  ) : null}
                  {variants.every((v) => v.isBundle) ? (
                    <p className={cn('rounded-2xl border border-dashed px-4 py-6 text-center text-body-md', dt.secondary, dt.headerLine)}>
                      {t('productsUi.detail.offersEmpty')}
                    </p>
                  ) : null}
                </TabsContent>

                <TabsContent value="commandes" className="mt-0 space-y-5 outline-none">
                  {ordersSection?.reservedMismatch.length ? (
                    <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-body-md text-red-800 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-200">
                      {t('productsUi.detail.reservationMismatch')}
                    </p>
                  ) : (
                    <p className={cn('text-body-sm', dt.secondary)}>{t('productsUi.detail.reservationsOk')}</p>
                  )}

                  <div>
                    <h3 className={cn('text-body-md', dt.primary)}>
                      {t('productsUi.detail.reservedBy', { count: ordersSection?.openReservations.length ?? 0 })}
                    </h3>
                    <ul className="mt-2 space-y-1.5">
                      {(ordersSection?.openReservations ?? []).map((o) => (
                        <li key={`${o.orderId}-${o.variantId}`}>
                          <Link
                            to={`/app/orders?order=${encodeURIComponent(o.orderId)}&q=${encodeURIComponent(o.externalNumber ?? o.orderId)}`}
                            className="flex items-center justify-between gap-2 rounded-lg px-2 py-2 hover:bg-neutral-50 dark:hover:bg-white/[0.04]"
                          >
                            <span className="min-w-0">
                              <span className="font-medium">
                                {formatOrderRef(o.externalNumber, o.orderId)}
                              </span>
                              <span className={cn('ms-2', dt.secondary)}>{o.customerName}</span>
                              <span className="ms-2">
                                <StatusPill status={o.status} />
                              </span>
                            </span>
                            <span className={cn('shrink-0 tabular-nums text-body-sm', dt.nums, dt.secondary)}>
                              ×{o.qty}
                              {o.createdAt
                                ? ` · ${new Date(o.createdAt).toLocaleDateString(currentAppDateLocale())}`
                                : ''}
                            </span>
                          </Link>
                        </li>
                      ))}
                      {!ordersSection?.openReservations.length ? (
                        <li className={cn('px-2 py-3 text-body-md', dt.secondary)}>
                          {t('productsUi.detail.noOpenReservation')}
                        </li>
                      ) : null}
                    </ul>
                  </div>

                  <div>
                    <h3 className={cn('text-body-md', dt.primary)}>{t('productsUi.detail.recent')}</h3>
                    <ul className="mt-2 space-y-1.5">
                      {(ordersSection?.recent ?? []).map((o, i) => (
                        <li key={`${o.orderId}-r${i}`}>
                          <Link
                            to={`/app/orders?order=${encodeURIComponent(o.orderId)}&q=${encodeURIComponent(o.externalNumber ?? o.orderId)}`}
                            className="flex items-center justify-between gap-2 rounded-lg px-2 py-2 hover:bg-neutral-50 dark:hover:bg-white/[0.04]"
                          >
                            <span className="min-w-0 truncate">
                              <span className="font-medium">
                                {formatOrderRef(o.externalNumber, o.orderId)}
                              </span>
                              <span className={cn('ms-2', dt.secondary)}>{o.customerName}</span>
                              <span className="ms-2">
                                <StatusPill status={o.status} />
                              </span>
                            </span>
                            <span className={cn('shrink-0 tabular-nums text-body-sm', dt.nums, dt.secondary)}>
                              ×{o.qty}
                            </span>
                          </Link>
                        </li>
                      ))}
                      {!ordersSection?.recent.length ? (
                        <li className={cn('px-2 py-3 text-body-md', dt.secondary)}>
                          {t('productsUi.detail.noRecentOrders')}
                        </li>
                      ) : null}
                    </ul>
                  </div>
                </TabsContent>

                <TabsContent value="historique" className="mt-0 space-y-3 outline-none">
                  <div className="flex flex-wrap items-center gap-2">
                    <FilterSelect
                      className="h-9 rounded-lg border border-neutral-200 bg-white px-2.5 text-body-md dark:border-white/10 dark:bg-white/[0.04]"
                      value={moveFilter}
                      onValueChange={(next) => setMoveFilter(next)}
                    >
                      <FilterSelectItem value="">{t('stock.movementType.all')}</FilterSelectItem>
                      {MOVE_FILTER_TYPES.map((type) => (
                        <FilterSelectItem key={type} value={type}>
                          {movementTypeLabel(t, type)}
                        </FilterSelectItem>
                      ))}
                    </FilterSelect>
                    {variants.length > 1 ? (
                      <FilterSelect
                        className="h-9 max-w-[200px] rounded-lg border border-neutral-200 bg-white px-2.5 text-body-md dark:border-white/10 dark:bg-white/[0.04]"
                        value={selectedVariantId ?? ''}
                        onValueChange={(next) => setSelectedVariantId(next)}
                      >
                        {variants.map((v) => (
                          <FilterSelectItem key={v.id} value={v.id}>
                            {singleDefaultVariant || isDefaultTitle(v.title) ? t('productsUi.col.product') : v.title}
                          </FilterSelectItem>
                        ))}
                      </FilterSelect>
                    ) : null}
                  </div>
                  <ul className="space-y-0">
                    {movements.map((m) => (
                      <li
                        key={m.id}
                        className="flex gap-3 border-b border-neutral-100 py-3 last:border-0 dark:border-white/[0.06]"
                      >
                        <div className="w-[4px] shrink-0 rounded-full bg-neutral-200 dark:bg-white/15" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-label">{movementTypeLabel(t, m.type)}</span>
                            <span
                              className={cn(
                                ['tabular-nums', 'text-body-md', 'font-semibold'],
                                m.qty >= 0 ? 'text-emerald-600' : 'text-red-600',
                                dt.nums,
                              )}
                            >
                              {m.qty > 0 ? '+' : ''}
                              {m.qty}
                            </span>
                            {m.stockAfter != null ? (
                              <span className={cn('text-body-sm', dt.secondary)}>
                                {t('productsUi.detail.stockAfter', { count: m.stockAfter })}
                              </span>
                            ) : null}
                          </div>
                          <div className={cn('mt-0.5 flex flex-wrap gap-x-2 text-body-sm', dt.secondary)}>
                            <span>{formatAppDateTime(m.createdAt)}</span>
                            {m.reason ? <span>· {localizeStoredReason(m, t)}</span> : null}
                            {m.actorName ? <span>· {m.actorName}</span> : null}
                            {m.orderRef ? (
                              <Link
                                to={`/app/orders?order=${encodeURIComponent(m.orderId ?? '')}`}
                                className="font-medium underline-offset-2 hover:underline"
                              >
                                · {m.orderRef}
                              </Link>
                            ) : null}
                          </div>
                        </div>
                      </li>
                    ))}
                    {!movements.length ? (
                      <li className={cn('rounded-xl border border-dashed px-4 py-10 text-center text-body-md', dt.secondary, dt.headerLine)}>
                        {t('productsUi.detail.noMovements')}
                      </li>
                    ) : null}
                  </ul>
                </TabsContent>

                <TabsContent value="details" className="mt-0 space-y-4 outline-none">
                  <div className="space-y-3">
                    <label className="block">
                      <span className={cn('text-label-sm font-medium', dt.secondary)}>{t('productsUi.detail.title')}</span>
                      <input
                        className="mt-1 h-9 w-full rounded-lg border border-neutral-200 px-3 text-body-md outline-none focus:border-neutral-300 dark:border-white/10 dark:bg-white/[0.04]"
                        value={detailDraft.title}
                        disabled={!canManage}
                        onChange={(e) => setDetailDraft((d) => ({ ...d, title: e.target.value }))}
                        onBlur={() => {
                          if (!token || !id || !canManage) return
                          const title = detailDraft.title.trim()
                          if (!title || title === String(data.title ?? '')) return
                          void patchProduct(token, id, { title })
                            .then(() => {
                              setData((prev) => (prev ? { ...prev, title } : prev))
                              onUpdated?.()
                            })
                            .catch((err: Error) => setError(err.message))
                        }}
                      />
                    </label>
                    <label className="block">
                      <span className={cn('text-label-sm font-medium', dt.secondary)}>{t('productsUi.detail.description')}</span>
                      <textarea
                        className="mt-1 min-h-[88px] w-full rounded-lg border border-neutral-200 px-3 py-2 text-body-md outline-none focus:border-neutral-300 dark:border-white/10 dark:bg-white/[0.04]"
                        value={detailDraft.description}
                        disabled={!canManage}
                        onChange={(e) =>
                          setDetailDraft((d) => ({ ...d, description: e.target.value }))
                        }
                        onBlur={() => {
                          if (!token || !id || !canManage) return
                          const description = detailDraft.description
                          if (description === String(data.description ?? '')) return
                          void patchProduct(token, id, { description })
                            .then(() => {
                              setData((prev) => (prev ? { ...prev, description } : prev))
                              onUpdated?.()
                            })
                            .catch((err: Error) => setError(err.message))
                        }}
                      />
                    </label>
                    <div>
                      <span className={cn('mb-1.5 block text-body-sm', dt.secondary)}>{t('productsUi.detail.category')}</span>
                      <Select
                        value={String((data?.categoryId as string | null) ?? '') || '__none__'}
                        disabled={!canManage}
                        onValueChange={(next) => {
                          if (!token || !id || !canManage) return
                          const categoryId = next === '__none__' ? null : next
                          void patchProduct(token, id, { categoryId })
                            .then(() => {
                              setData((prev) => (prev ? { ...prev, categoryId } : prev))
                              onUpdated?.()
                            })
                            .catch((err: Error) => setError(err.message))
                        }}
                      >
                        <SelectTrigger className="h-9 w-full">
                          <SelectValue placeholder={t('productsUi.detail.noCategory')} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">{t('productsUi.detail.noCategory')}</SelectItem>
                          {categories.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <span className={cn('mb-1.5 block text-body-sm', dt.secondary)}>
                        {t('productsUi.detail.sellWithoutStock')}
                      </span>
                      <Select
                        value={
                          data?.sellWithoutStockOverride === 'YES' || data?.sellWithoutStockOverride === 'NO'
                            ? String(data.sellWithoutStockOverride)
                            : 'INHERIT'
                        }
                        disabled={!canManage}
                        onValueChange={(next) => {
                          if (!token || !id || !canManage) return
                          const sellWithoutStockOverride =
                            next === 'YES' || next === 'NO' ? next : 'INHERIT'
                          void patchProduct(token, id, { sellWithoutStockOverride })
                            .then(() => {
                              setData((prev) => (prev ? { ...prev, sellWithoutStockOverride } : prev))
                              onUpdated?.()
                            })
                            .catch((err: Error) => setError(err.message))
                        }}
                      >
                        <SelectTrigger className="h-9 w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="INHERIT">{t('productsUi.detail.sellWithoutStock.inherit')}</SelectItem>
                          <SelectItem value="YES">{t('productsUi.detail.sellWithoutStock.yes')}</SelectItem>
                          <SelectItem value="NO">{t('productsUi.detail.sellWithoutStock.no')}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    {token && id ? (
                      <SuggestedProductsField
                        token={token}
                        productId={id}
                        canManage={canManage}
                        initial={(data.suggestedProducts as SuggestedProduct[] | undefined) ?? NO_SUGGESTED}
                        t={t}
                        onChanged={() => onUpdated?.()}
                        onError={(message) => setError(message)}
                      />
                    ) : null}
                    {imageUrl ? (
                      <div>
                        <span className={cn('text-body-sm', dt.secondary)}>{t('productsUi.detail.image')}</span>
                        <img
                          src={imageUrl}
                          alt=""
                          className="mt-1 h-28 w-28 rounded-xl object-cover"
                        />
                      </div>
                    ) : null}
                  </div>

                  {variants[0] ? (
                    <BundleEditor
                      canManage={canManage}
                      variant={
                        variants.find((v) => v.id === selectedVariantId) ?? variants[0]
                      }
                      busy={busy}
                      onSave={async (variantId, components) => {
                        if (!token) return
                        setBusy(true)
                        try {
                          await setBundleComponents(token, variantId, components)
                          await reload()
                        } catch (e) {
                          if (e instanceof ApiError && e.status === 409) {
                            const body = e.body as { openOrderCount?: number } | undefined
                            setBundleApply({
                              variantId,
                              components,
                              count: body?.openOrderCount ?? 1,
                            })
                            return
                          }
                          throw e
                        } finally {
                          setBusy(false)
                        }
                      }}
                    />
                  ) : null}

                  <div className={cn('rounded-xl border p-3', dt.surface, dt.headerLine)}>
                    <h3 className="text-body-md">{t('productsUi.detail.channelMappings')}</h3>
                    <ul className="mt-2 space-y-2 text-body-sm">
                      {allVariants.flatMap((v) =>
                        (v.mappings ?? []).map((m) => (
                          <li
                            key={`${v.id}-${m.externalVariantId}`}
                            className="rounded-lg bg-neutral-50 px-2.5 py-2 dark:bg-white/[0.04]"
                          >
                            <div className="font-medium">
                              {m.connection?.name ?? t('productsUi.detail.channelFallback')}
                              {m.connection?.provider === 'shopify' ? ` · ${integrationLabel('shopify', t)}` : ''}
                            </div>
                            <div className={dt.secondary}>
                              {t('productsUi.detail.mappingIds', {
                                product: m.externalProductId ?? '—',
                                variant: m.externalVariantId,
                              })}
                            </div>
                            {m.connection?.lastSyncAt ? (
                              <div className={dt.secondary}>
                                {t('productsUi.detail.lastSync', {
                                  date: formatAppDateTime(m.connection.lastSyncAt),
                                })}
                              </div>
                            ) : null}
                          </li>
                        )),
                      )}
                      {!allVariants.some((v) => (v.mappings?.length ?? 0) > 0) &&
                      !channelLinks.length ? (
                        <li className={dt.secondary}>{t('productsUi.detail.noMapping')}</li>
                      ) : null}
                      {channelLinks.map((c) => (
                        <li
                          key={`${c.connection?.id}-${c.externalProductId}`}
                          className="rounded-lg bg-neutral-50 px-2.5 py-2 dark:bg-white/[0.04]"
                        >
                          <div className="font-medium">
                            {t('productsUi.detail.channelProduct', {
                              channel: c.connection?.name ?? t('productsUi.detail.channelFallback'),
                              product: c.externalProductId,
                            })}
                          </div>
                          {c.connection?.lastSyncAt ? (
                            <div className={dt.secondary}>
                              {t('productsUi.detail.lastSync', {
                                date: formatAppDateTime(c.connection.lastSyncAt),
                              })}
                            </div>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                </TabsContent>
              </>
            ) : null}
          </div>
        </Tabs>
      </SheetContent>
      <Modal open={bundleApply != null} onOpenChange={(next) => !next && setBundleApply(null)}>
        <ModalContent>
          <ModalHeader title={t('packs.applyOpenTitle')} />
          <ModalBody>
            <p className="text-body-sm">{t('packs.applyOpenBody', { count: bundleApply?.count ?? 0 })}</p>
          </ModalBody>
          <ModalFooter
            cancelLabel={t('packs.applyOpenNo')}
            confirmLabel={t('packs.applyOpenYes')}
            onCancel={() => {
              const pending = bundleApply
              setBundleApply(null)
              if (!pending || !token) return
              setBusy(true)
              void setBundleComponents(token, pending.variantId, pending.components, false)
                .then(() => reload())
                .finally(() => setBusy(false))
            }}
            onConfirm={() => {
              const pending = bundleApply
              setBundleApply(null)
              if (!pending || !token) return
              setBusy(true)
              void setBundleComponents(token, pending.variantId, pending.components, true)
                .then(() => reload())
                .finally(() => setBusy(false))
            }}
          />
        </ModalContent>
      </Modal>
    </Sheet>
  )
}

function InlineText({
  value,
  placeholder,
  disabled,
  mono,
  onSave,
}: {
  value: string
  placeholder?: string
  disabled?: boolean
  mono?: boolean
  onSave: (v: string) => Promise<void>
}) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  if (disabled) {
    return (
      <span className={cn('text-body-sm', mono && 'font-mono', !value && dt.secondary)}>
        {value || placeholder || '—'}
      </span>
    )
  }
  return (
    <input
      className={cn(
        'h-8 w-28 rounded-md border border-transparent bg-transparent px-1.5 text-body-sm outline-none hover:border-neutral-200 focus:border-neutral-300 dark:hover:border-white/10 dark:focus:border-white/20',
        mono && 'font-mono placeholder:font-sans',
        !draft && dt.secondary,
      )}
      value={draft}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft === value) return
        void onSave(draft.trim()).catch(() => setDraft(value))
      }}
    />
  )
}

function InlineNumber({
  value,
  placeholder,
  disabled,
  integer,
  onSave,
}: {
  value: number | null
  placeholder?: string
  disabled?: boolean
  integer?: boolean
  onSave: (v: number | null) => Promise<void>
}) {
  const [draft, setDraft] = useState(value == null ? '' : String(value))
  useEffect(() => setDraft(value == null ? '' : String(value)), [value])
  if (disabled) {
    return <span className={cn('tabular-nums text-body-sm', dt.nums)}>{value ?? placeholder ?? '—'}</span>
  }
  return (
    <input
      type="number"
      step={integer ? 1 : 0.001}
      min={0}
      className={cn(
        'h-8 w-16 rounded-md border border-transparent bg-transparent px-1.5 text-body-sm tabular-nums outline-none hover:border-neutral-200 focus:border-neutral-300 dark:hover:border-white/10',
        dt.nums,
      )}
      value={draft}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        const next =
          draft.trim() === ''
            ? null
            : integer
              ? Math.max(0, Math.floor(Number(draft) || 0))
              : Number(draft)
        if (next === value || (next == null && value == null)) return
        if (next != null && !Number.isFinite(next)) {
          setDraft(value == null ? '' : String(value))
          return
        }
        void onSave(next).catch(() => setDraft(value == null ? '' : String(value)))
      }}
    />
  )
}

function BundleEditor({
  canManage,
  variant,
  busy,
  onSave,
}: {
  canManage: boolean
  variant: VariantRow
  busy: boolean
  onSave: (
    variantId: string,
    components: Array<{ componentVariantId: string; qty: number; free?: boolean }>,
  ) => Promise<void>
}) {
  const { token } = useAuth()
  const { t } = useI18n()
  const [bundleSearch, setBundleSearch] = useState('')
  const search = useVariantSearch({
    token,
    query: bundleSearch,
    stockable: true,
    minLength: 2,
    enabled: bundleSearch.trim().length >= 2,
  })
  const bundleHits = search.items
  const searchOpen = bundleSearch.trim().length >= 2
  const isBundle = Boolean(variant.isBundle || (variant.bundleComponents?.length ?? 0) > 0)
  const [packOn, setPackOn] = useState(isBundle)
  useEffect(() => setPackOn(isBundle), [isBundle, variant.id])

  return (
    <div className={cn('rounded-xl border p-3', dt.surface, dt.headerLine)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-heading-md">{t('productsUi.detail.bundle.title')}</h3>
          <p className={cn('mt-0.5 text-body-sm', dt.secondary)}>
            {t('productsUi.detail.bundle.desc')}
          </p>
        </div>
        <Switch
          checked={packOn}
          disabled={!canManage || busy}
          onCheckedChange={(v) => {
            setPackOn(v)
            if (!v) {
              void onSave(variant.id, [])
            }
          }}
        />
      </div>
      {packOn ? (
        <div className="mt-3 space-y-2">
          <ul className="space-y-1 text-body-sm">
            {(variant.bundleComponents ?? []).map((c) => (
              <li key={c.componentVariantId} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate">
                  {c.componentVariant?.title ?? c.componentVariantId}
                  {c.componentVariant?.sku ? ` (${c.componentVariant.sku})` : ''}
                </span>
                <span className={cn('tabular-nums', dt.nums)}>×{c.qty}</span>
                {canManage ? (
                  <label className="inline-flex items-center gap-1 text-body-xs text-content-secondary">
                    <Checkbox
                      checked={Boolean(c.free)}
                      disabled={busy}
                      onCheckedChange={(checked) => {
                        const next = (variant.bundleComponents ?? []).map((x) => ({
                          componentVariantId: x.componentVariantId,
                          qty: x.qty,
                          free: x.componentVariantId === c.componentVariantId ? checked === true : Boolean(x.free),
                        }))
                        void onSave(variant.id, next)
                      }}
                    />
                    <span title={t('packs.freeHint')}>{t('packs.free')}</span>
                  </label>
                ) : c.free ? (
                  <span className="text-body-xs text-content-secondary">{t('packs.free')}</span>
                ) : null}
                {canManage ? (
                  <button
                    type="button"
                    className="text-button text-red-600"
                    disabled={busy}
                    onClick={() => {
                      const next = (variant.bundleComponents ?? [])
                        .filter((x) => x.componentVariantId !== c.componentVariantId)
                        .map((x) => ({
                          componentVariantId: x.componentVariantId,
                          qty: x.qty,
                          free: Boolean(x.free),
                        }))
                      void onSave(variant.id, next)
                    }}
                  >
                    {t('productsUi.detail.bundle.remove')}
                  </button>
                ) : null}
              </li>
            ))}
            {!variant.bundleComponents?.length ? (
              <li className={dt.secondary}>{t('productsUi.detail.bundle.none')}</li>
            ) : null}
          </ul>
          {canManage ? (
            <div className="space-y-2">
              <input
                type="search"
                name="app-search"
                autoComplete="off"
                className="h-9 w-full rounded-lg border border-neutral-200 px-2.5 text-body-sm dark:border-white/10 dark:bg-white/[0.04]"
                placeholder={t('productsUi.detail.bundle.addPh')}
                value={bundleSearch}
                onChange={(e) => setBundleSearch(e.target.value)}
              />
              {searchOpen ? (
                <div className="overflow-hidden rounded-lg border border-neutral-200 text-body-sm dark:border-white/10">
                  <SearchResults
                    query={bundleSearch}
                    isPending={search.isPending}
                    isFetching={search.isFetching}
                    isFetched={search.isFetched}
                    itemCount={bundleHits.filter((h) => h.id !== variant.id).length}
                    isError={search.isError}
                    onRetry={() => void search.refetch()}
                    rowKind="product"
                    listProps={{ className: 'max-h-28 overflow-auto' }}
                  >
                    {bundleHits
                      .filter((h) => h.id !== variant.id)
                      .map((h) => (
                        <li key={h.id}>
                          <button
                            type="button"
                            className="flex w-full px-2 py-1.5 text-left hover:bg-neutral-50 dark:hover:bg-white/[0.04]"
                            onClick={() => {
                              const next = [
                                ...(variant.bundleComponents ?? []).map((x) => ({
                                  componentVariantId: x.componentVariantId,
                                  qty: x.qty,
                                  free: Boolean(x.free),
                                })),
                                { componentVariantId: h.id, qty: 1, free: false },
                              ]
                              void onSave(variant.id, next)
                              setBundleSearch('')
                            }}
                          >
                            {h.product.title} — {h.title}
                            {h.sku ? ` · ${h.sku}` : ''}
                          </button>
                        </li>
                      ))}
                  </SearchResults>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
