import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ExternalLink, Package } from 'lucide-react'
import { Skeleton, SkeletonTable, FilterSelect, FilterSelectItem } from '@afterlead/ui'

import type { WarehouseStockBreakdown } from '@/lib/inventory-api'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { movementTypeLabel } from '@/lib/stock-movement-types'
import { dt, dtFont } from '@/components/data-table'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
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
  fetchProductDetail,
  fetchWmsVariantBarcodes,
  patchProduct,
  patchVariant,
  searchVariants,
  setBundleComponents,
  setReorderPoint,
  upsertWmsBarcode,
  type CategoryRow,
  type InventoryMovementRow,
  type InventorySettings,
} from '@/lib/inventory-api'
import { formatOrderRef } from '@/lib/format-order-ref'
import { normalizeShopifyShop, shopifyShopPrefix } from '@/lib/shopify-shop'
import { cn } from '@/lib/utils'
import { currentAppDateLocale } from '@/lib/date-format'

type VariantRow = {
  id: string
  title: string
  sku: string | null
  barcode?: string | null
  price: unknown
  costPrice: unknown
  isBundle: boolean
  onHand?: number
  reserved?: number
  available?: number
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

const MOVE_FILTER_TYPES = ['RECEIVE', 'ADJUST', 'RESERVE', 'RELEASE', 'SHIP', 'RETURN_IN', 'DAMAGED'] as const

const ORDER_STATUS_FR: Record<string, { label: string; tone: string }> = {
  PENDING: { label: 'En attente', tone: 'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200' },
  CONFIRMED: { label: 'Confirmée', tone: 'bg-blue-100 text-blue-900 dark:bg-blue-950/50 dark:text-blue-200' },
  AWAITING_STOCK: { label: 'Attente stock', tone: 'bg-violet-100 text-violet-900 dark:bg-violet-950/50 dark:text-violet-200' },
  PACKING: { label: 'En préparation', tone: 'bg-indigo-100 text-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-200' },
  READY_TO_SHIP: { label: 'Prêt à expédier', tone: 'bg-indigo-100 text-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-200' },
  POSTPONED: { label: 'Reportée', tone: 'bg-orange-100 text-orange-900 dark:bg-orange-950/50 dark:text-orange-200' },
  SHIPPED: { label: 'Expédiée', tone: 'bg-sky-100 text-sky-900 dark:bg-sky-950/50 dark:text-sky-200' },
  OUT_FOR_DELIVERY: { label: 'En livraison', tone: 'bg-cyan-100 text-cyan-900 dark:bg-cyan-950/50 dark:text-cyan-200' },
  DELIVERY_FAILED: { label: 'Échec livraison', tone: 'bg-red-100 text-red-900 dark:bg-red-950/50 dark:text-red-200' },
  DELIVERED: { label: 'Livrée', tone: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200' },
  PAID: { label: 'Encaissement reçu', tone: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200' },
  CANCELLED: { label: 'Annulée', tone: 'bg-red-100 text-red-900 dark:bg-red-950/50 dark:text-red-200' },
  RETURN_IN_TRANSIT: { label: 'Retour en cours', tone: 'bg-rose-100 text-rose-900 dark:bg-rose-950/50 dark:text-rose-200' },
  RETURNED: { label: 'Retournée', tone: 'bg-stone-100 text-stone-800 dark:bg-stone-900/50 dark:text-stone-200' },
  UNREACHABLE: { label: 'Injoignable', tone: 'bg-stone-100 text-stone-800 dark:bg-stone-900/50 dark:text-stone-200' },
}

function StatusPill({ status }: { status: string }) {
  const meta = ORDER_STATUS_FR[status] ?? {
    label: status,
    tone: 'bg-neutral-100 text-neutral-700 dark:bg-white/10 dark:text-neutral-300',
  }
  return (
    <span className={cn('inline-flex rounded-md px-1.5 py-0.5 text-[11px] font-medium', meta.tone)}>
      {meta.label}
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
  return !title.trim() || /^default\s*title$/i.test(title.trim())
}

export function ProductDetailSheet({
  productId,
  open,
  onOpenChange,
  onUpdated,
}: {
  productId: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onUpdated?: () => void
}) {
  const { token, user } = useAuth()
  const { t } = useI18n()
  const canManage = canManageApps(user)
  const id = productId
  const [tab, setTab] = useState('stock')
  const [data, setData] = useState<Record<string, unknown> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null)
  const [movements, setMovements] = useState<InventoryMovementRow[]>([])
  const [moveFilter, setMoveFilter] = useState('')
  const [bundleSearch, setBundleSearch] = useState('')
  const [bundleHits, setBundleHits] = useState<
    Array<{ id: string; sku: string | null; title: string; product: { title: string } }>
  >([])
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [invSettings, setInvSettings] = useState<InventorySettings | null>(null)
  const [detailDraft, setDetailDraft] = useState({ title: '', description: '' })
  const [categories, setCategories] = useState<CategoryRow[]>([])
  const [aliases, setAliases] = useState<Array<{ id: string; value: string; kind: string }>>([])
  const [aliasDraft, setAliasDraft] = useState('')

  const channelLocked = invSettings?.stockSourceMode === 'CHANNEL'
  const channelName = invSettings?.masterConnection?.name ?? 'la boutique'
  const channelLockMsg = channelLocked
    ? `Stock géré par ${channelName}${invSettings?.masterConnection?.provider ? ` (${invSettings.masterConnection.provider === 'woocommerce' ? 'WooCommerce' : invSettings.masterConnection.provider === 'shopify' ? 'Shopify' : invSettings.masterConnection.provider})` : ''}. Modifiez-le dans la boutique.`
    : null

  async function reload() {
    if (!token || !id) return
    const res = await fetchProductDetail(token, id)
    setData(res)
    setDetailDraft({
      title: String(res.title ?? ''),
      description: String(res.description ?? ''),
    })
    const variants = (res.variants as VariantRow[]) ?? []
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

  const variants = (data?.variants as VariantRow[]) ?? []
  const channelLinks = (data?.channelLinks as ChannelLink[]) ?? []
  const ordersSection = data?.ordersSection as OrdersSection | undefined
  const singleDefaultVariant =
    variants.length === 1 && isDefaultTitle(variants[0]?.title ?? '')

  const totals = useMemo(() => {
    let onHand = 0
    let reserved = 0
    let value = 0
    let usedCost = false
    let usedPrice = false
    let maxReorder = 0
    const byWh = new Map<string, WarehouseStockBreakdown>()
    for (const v of variants) {
      const oh = v.onHand ?? v.levels?.reduce((s, l) => s + l.onHand, 0) ?? 0
      const rs = v.reserved ?? v.levels?.reduce((s, l) => s + l.reserved, 0) ?? 0
      onHand += oh
      reserved += channelLocked ? 0 : rs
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
      available: channelLocked ? onHand : onHand - reserved,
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

  const shopifyLink = useMemo(() => {
    const link = channelLinks.find((c) => c.connection?.provider === 'shopify')
    if (link) {
      return shopifyAdminProductUrl(link.connection?.externalAccountId, link.externalProductId)
    }
    for (const v of variants) {
      for (const m of v.mappings ?? []) {
        if (m.connection?.provider === 'shopify' && m.externalProductId) {
          return shopifyAdminProductUrl(m.connection.externalAccountId, m.externalProductId)
        }
      }
    }
    return null
  }, [channelLinks, variants])

  const channels = useMemo(() => {
    const map = new Map<string, { name: string; provider: string }>()
    for (const c of channelLinks) {
      if (c.connection) map.set(c.connection.id, c.connection)
    }
    for (const v of variants) {
      for (const m of v.mappings ?? []) {
        if (m.connection?.id) map.set(m.connection.id, m.connection as { name: string; provider: string })
      }
    }
    return [...map.values()]
  }, [channelLinks, variants])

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
        className="flex w-full flex-col gap-0 overflow-hidden bg-white p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[780px] sm:max-w-[780px] dark:bg-[#1a1a1a] dark:text-neutral-100"
        style={dtFont}
      >
        <SheetHeader className="sticky top-0 z-10 shrink-0 border-b border-neutral-100 bg-white px-5 pb-4 pe-14 pt-5 dark:border-white/[0.08] dark:bg-[#1a1a1a]">
          <SheetTitle className="sr-only">
            {data ? String(data.title ?? '') : 'Produit'}
          </SheetTitle>
          <SheetDescription className="sr-only">Détail produit et stock</SheetDescription>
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
                <div className={cn('text-[20px] font-semibold leading-snug tracking-tight', dt.primary)}>
                  {String(data.title ?? '')}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span
                    className={cn(
                      'rounded-md px-2 py-0.5 text-[11px] font-semibold',
                      status === 'ACTIVE'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                        : 'bg-neutral-200 text-neutral-700 dark:bg-white/10 dark:text-neutral-300',
                    )}
                  >
                    {status === 'ACTIVE' ? 'Actif' : 'Archivé'}
                  </span>
                  {channels.map((c) => (
                    <span
                      key={`${c.provider}-${c.name}`}
                      className="rounded-md bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600 dark:bg-white/10 dark:text-neutral-300"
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
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-medium text-neutral-600 underline-offset-2 hover:bg-neutral-100 hover:underline dark:text-neutral-300 dark:hover:bg-white/10"
                    >
                      Voir sur Shopify
                      <ExternalLink className="size-3" />
                    </a>
                  ) : null}
                </div>
              </div>
            </div>
          ) : (
            <div className={cn('text-[16px] font-semibold', dt.primary)}>
              {loading ? 'Chargement…' : 'Produit'}
            </div>
          )}
        </SheetHeader>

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
                  ['stock', 'Stock'],
                  ['commandes', 'Commandes'],
                  ['historique', 'Historique'],
                  ['details', 'Détails'],
                ] as const
              ).map(([value, label]) => (
                <TabsTrigger
                  key={value}
                  value={value}
                  className={cn(
                    'h-8 flex-none rounded-none border-0 bg-transparent px-3 text-[12.5px] font-medium',
                    'text-neutral-500 shadow-none hover:text-neutral-900',
                    'dark:text-neutral-400 dark:hover:text-neutral-100',
                    'data-active:bg-transparent data-active:text-neutral-900 data-active:shadow-none',
                    'dark:data-active:bg-transparent dark:data-active:text-neutral-100',
                  )}
                >
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {error ? <p className="mb-3 text-[13px] text-red-600">{error}</p> : null}
            {loading && !data ? (
              <div className="space-y-3" aria-busy>
                <Skeleton className="h-16 w-full rounded-xl" />
                <Skeleton className="h-4 w-2/3" />
                <SkeletonTable rows={4} columns={3} />
              </div>
            ) : null}

            {data ? (
              <>
                <TabsContent value="stock" className="mt-0 space-y-5 outline-none">
                  {channelLocked ? (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-950 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100">
                      <p className="font-medium">{channelLockMsg}</p>
                      {shopifyLink ? (
                        <a
                          href={shopifyLink}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1.5 inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline"
                        >
                          Ouvrir dans Shopify <ExternalLink className="size-3" />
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
                        <div className={cn('text-[12px] font-medium tracking-wide', dt.secondary)}>
                          Disponible
                        </div>
                        <div className="mt-1">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <div
                                className={cn(
                                  'text-[40px] font-semibold leading-none tracking-tight tabular-nums',
                                  availTone(totals.available, totals.maxReorder),
                                  dt.nums,
                                  'cursor-help',
                                )}
                                title={warehouseBreakdownTitle(totals.byWarehouse)}
                              >
                                {totals.available}
                              </div>
                            </TooltipTrigger>
                            <TooltipContent className="max-w-xs">
                              {channelLocked
                                ? 'Stock géré par la boutique'
                                : warehouseBreakdownTitle(totals.byWarehouse) ||
                                  'Total tous entrepôts'}
                              <p className="mt-1 text-[11px] opacity-80">
                                Modifier le stock depuis Inventaire
                              </p>
                            </TooltipContent>
                          </Tooltip>
                          <Link
                            to="/app/products/inventory"
                            className={cn(
                              'mt-2 inline-flex text-[12px] font-medium underline-offset-2 hover:underline',
                              dt.secondary,
                            )}
                          >
                            Gérer dans Inventaire →
                          </Link>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-3 sm:col-span-3 sm:grid-cols-3">
                        <div className={cn('rounded-2xl border px-3.5 py-4', dt.surface, dt.headerLine)}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <div className={cn('cursor-help text-[12px] font-medium', dt.secondary)}>
                                Réservé
                              </div>
                            </TooltipTrigger>
                            <TooltipContent>
                              Quantité déjà réservée par des commandes confirmées.
                            </TooltipContent>
                          </Tooltip>
                          <div
                            className={cn(
                              'mt-1.5 text-[28px] font-semibold leading-none tabular-nums',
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
                              <div className={cn('cursor-help text-[12px] font-medium', dt.secondary)}>
                                Physique
                              </div>
                            </TooltipTrigger>
                            <TooltipContent>Physique = Disponible + Réservé</TooltipContent>
                          </Tooltip>
                          <div
                            className={cn(
                              'mt-1.5 text-[28px] font-semibold leading-none tabular-nums',
                              dt.primary,
                              dt.nums,
                            )}
                          >
                            {totals.onHand}
                          </div>
                        </div>
                        <div className={cn('rounded-2xl border px-3.5 py-4', dt.surface, dt.headerLine)}>
                          <div className={cn('text-[12px] font-medium', dt.secondary)}>Valeur</div>
                          <div
                            className={cn(
                              'mt-1.5 text-[22px] font-semibold leading-none tabular-nums',
                              dt.primary,
                              dt.nums,
                            )}
                          >
                            {totals.valueBasis === 'cost'
                              ? `${totals.value.toLocaleString('fr-TN', {
                                  minimumFractionDigits: 0,
                                  maximumFractionDigits: 3,
                                })}`
                              : '—'}
                          </div>
                          <p className={cn('mt-1.5 text-[11px]', dt.secondary)}>
                            {totals.valueBasis === 'cost'
                              ? 'stock × coût'
                              : totals.valueBasis === 'missing'
                                ? 'Renseignez les coûts'
                                : 'Coût manquant'}
                          </p>
                        </div>
                      </div>
                    </div>
                  </TooltipProvider>

                  <div className="flex items-start justify-between gap-3 rounded-2xl border border-neutral-200 px-4 py-3.5 dark:border-white/10">
                    <div className="min-w-0 pe-2">
                      <div className={cn('text-[13px] font-semibold', dt.primary)}>Actif</div>
                      <p className={cn('mt-1 text-[12px] leading-relaxed', dt.secondary)}>
                        Visible dans le catalogue. Archivé = masqué (sans effet sur la file
                        d&apos;appels).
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
                      aria-label="Actif"
                    />
                  </div>

                  <div>
                    <div className="mb-2 flex items-baseline justify-between gap-2">
                      <h3 className={cn('text-[13px] font-semibold', dt.primary)}>
                        {multiVariant ? `Variantes (${variants.length})` : 'Détail stock'}
                      </h3>
                      <Link
                        to="/app/products/inventory"
                        className={cn('text-[11px] font-medium underline-offset-2 hover:underline', dt.secondary)}
                      >
                        Ajuster dans Inventaire →
                      </Link>
                    </div>
                  <div className={cn('overflow-x-auto rounded-2xl border', dt.surface, dt.headerLine)}>
                    <table className="w-full min-w-[560px] text-left text-[13px]">
                      <thead className="border-b border-neutral-200 bg-[#fafafa] text-[11px] font-medium uppercase tracking-wide text-neutral-500 dark:border-white/[0.08] dark:bg-white/[0.03]">
                        <tr>
                          <th className="px-3.5 py-3">Variante</th>
                          <th className="px-3.5 py-3">SKU</th>
                          <th className="px-3.5 py-3">Code-barres</th>
                          <th className="px-3.5 py-3">Prix</th>
                          <th className="px-3.5 py-3" title="Coût d’achat — éditable ici ou dans Inventaire">
                            Coût
                          </th>
                          <th className="px-3.5 py-3">Disponible</th>
                          <th className="px-3.5 py-3">Réservé</th>
                          <th className="px-3.5 py-3">Physique</th>
                          <th className="px-3.5 py-3">Seuil</th>
                        </tr>
                      </thead>
                      <tbody>
                        {variants.map((v) => {
                          const onHand =
                            v.onHand ?? v.levels?.reduce((s, l) => s + l.onHand, 0) ?? 0
                          const reservedRaw =
                            v.reserved ?? v.levels?.reduce((s, l) => s + l.reserved, 0) ?? 0
                          const reserved = channelLocked ? 0 : reservedRaw
                          const available = channelLocked ? onHand : onHand - reserved
                          const reorder =
                            v.reorderPoint ??
                            v.levels?.reduce((m, l) => Math.max(m, l.reorderPoint), 0) ??
                            0
                          const label =
                            singleDefaultVariant || isDefaultTitle(v.title) ? 'Produit' : v.title
                          return (
                            <tr
                              key={v.id}
                              className="border-t border-neutral-100 dark:border-white/[0.06]"
                              onClick={() => setSelectedVariantId(v.id)}
                            >
                              <td className="px-3 py-2.5 font-medium">
                                {label}
                                {v.isBundle ? (
                                  <span className="ms-1 text-[10px] font-medium text-neutral-500">
                                    pack
                                  </span>
                                ) : null}
                              </td>
                              <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                                <InlineText
                                  value={v.sku ?? ''}
                                  placeholder="Ajouter un SKU"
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
                              </td>
                              <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                                <InlineText
                                  value={v.barcode ?? ''}
                                  placeholder="EAN / code"
                                  disabled={!canManage}
                                  mono
                                  onSave={async (barcode) => {
                                    if (!token) return
                                    if (barcode.trim()) {
                                      await upsertWmsBarcode(token, v.id, {
                                        value: barcode.trim(),
                                        kind: 'EAN',
                                      })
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
                              </td>
                              <td className={cn('px-3 py-2.5', dt.nums)}>{String(v.price ?? 0)}</td>
                              <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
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
                              </td>
                              <td className="px-3 py-2.5">
                                <TooltipProvider delayDuration={300}>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <span
                                        className={cn(
                                          'cursor-help font-medium tabular-nums',
                                          availTone(available, reorder),
                                          dt.nums,
                                        )}
                                        title={warehouseBreakdownTitle(v.byWarehouse)}
                                      >
                                        {available}
                                      </span>
                                    </TooltipTrigger>
                                    <TooltipContent className="max-w-xs">
                                      {channelLocked
                                        ? 'Stock géré par la boutique'
                                        : warehouseBreakdownTitle(v.byWarehouse) ||
                                          'Disponible'}
                                    </TooltipContent>
                                  </Tooltip>
                                </TooltipProvider>
                              </td>
                              <td className={cn('px-3 py-2.5 tabular-nums', dt.nums)}>{reserved}</td>
                              <td className={cn('px-3 py-2.5 tabular-nums', dt.nums)}>{onHand}</td>
                              <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                                <InlineNumber
                                  value={reorder}
                                  disabled={!canManage || channelLocked}
                                  integer
                                  onSave={async (n) => {
                                    if (!token || n == null) return
                                    await setReorderPoint(token, v.id, Math.max(0, Math.floor(n)))
                                    patchLocalLevel(v.id, {
                                      reorderPoint: Math.max(0, Math.floor(n)),
                                    })
                                    onUpdated?.()
                                  }}
                                />
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                  {selectedVariantId && canManage ? (
                    <div className="mt-4 rounded-xl border border-neutral-200 p-3 dark:border-white/10">
                      <p className="text-[12px] font-semibold text-neutral-700 dark:text-neutral-200">
                        Alias code-barres
                      </p>
                      <ul className="mt-2 space-y-1 text-[12px] font-mono text-neutral-600 dark:text-neutral-300">
                        {aliases.map((a) => (
                          <li key={a.id}>
                            {a.value}{' '}
                            <span className="text-neutral-400">({a.kind})</span>
                          </li>
                        ))}
                        {aliases.length === 0 ? (
                          <li className="font-sans text-neutral-400">Aucun alias</li>
                        ) : null}
                      </ul>
                      <div className="mt-2 flex gap-2">
                        <input
                          className="h-8 flex-1 rounded-md border px-2 font-mono text-[12px]"
                          placeholder="Nouvel alias"
                          value={aliasDraft}
                          onChange={(e) => setAliasDraft(e.target.value)}
                        />
                        <button
                          type="button"
                          className="rounded-md border px-2 text-[12px]"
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
                                setError(e instanceof Error ? e.message : 'Alias refusé'),
                              )
                          }}
                        >
                          Ajouter
                        </button>
                      </div>
                    </div>
                  ) : null}
                  </div>
                </TabsContent>

                <TabsContent value="commandes" className="mt-0 space-y-5 outline-none">
                  {ordersSection?.reservedMismatch.length ? (
                    <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-200">
                      Écart de réservation détecté
                    </p>
                  ) : (
                    <p className={cn('text-[12px]', dt.secondary)}>Réservations cohérentes</p>
                  )}

                  <div>
                    <h3 className={cn('text-[13px] font-semibold', dt.primary)}>
                      Réservé par {ordersSection?.openReservations.length ?? 0} commande
                      {(ordersSection?.openReservations.length ?? 0) > 1 ? 's' : ''} ouverte
                      {(ordersSection?.openReservations.length ?? 0) > 1 ? 's' : ''}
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
                            <span className={cn('shrink-0 tabular-nums text-[12px]', dt.nums, dt.secondary)}>
                              ×{o.qty}
                              {o.createdAt
                                ? ` · ${new Date(o.createdAt).toLocaleDateString(currentAppDateLocale())}`
                                : ''}
                            </span>
                          </Link>
                        </li>
                      ))}
                      {!ordersSection?.openReservations.length ? (
                        <li className={cn('px-2 py-3 text-[13px]', dt.secondary)}>
                          Aucune réservation ouverte
                        </li>
                      ) : null}
                    </ul>
                  </div>

                  <div>
                    <h3 className={cn('text-[13px] font-semibold', dt.primary)}>Récentes</h3>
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
                            <span className={cn('shrink-0 tabular-nums text-[12px]', dt.nums, dt.secondary)}>
                              ×{o.qty}
                            </span>
                          </Link>
                        </li>
                      ))}
                      {!ordersSection?.recent.length ? (
                        <li className={cn('px-2 py-3 text-[13px]', dt.secondary)}>
                          Aucune commande récente avec ce produit
                        </li>
                      ) : null}
                    </ul>
                  </div>
                </TabsContent>

                <TabsContent value="historique" className="mt-0 space-y-3 outline-none">
                  <div className="flex flex-wrap items-center gap-2">
                    <FilterSelect
                      className="h-9 rounded-lg border border-neutral-200 bg-white px-2.5 text-[13px] dark:border-white/10 dark:bg-white/[0.04]"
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
                        className="h-9 max-w-[200px] rounded-lg border border-neutral-200 bg-white px-2.5 text-[13px] dark:border-white/10 dark:bg-white/[0.04]"
                        value={selectedVariantId ?? ''}
                        onValueChange={(next) => setSelectedVariantId(next)}
                      >
                        {variants.map((v) => (
                          <FilterSelectItem key={v.id} value={v.id}>
                            {singleDefaultVariant || isDefaultTitle(v.title) ? 'Produit' : v.title}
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
                            <span className="text-[13px] font-medium">{movementTypeLabel(t, m.type)}</span>
                            <span
                              className={cn(
                                'tabular-nums text-[13px] font-semibold',
                                m.qty >= 0 ? 'text-emerald-600' : 'text-red-600',
                                dt.nums,
                              )}
                            >
                              {m.qty > 0 ? '+' : ''}
                              {m.qty}
                            </span>
                            {m.stockAfter != null ? (
                              <span className={cn('text-[12px]', dt.secondary)}>
                                → stock {m.stockAfter}
                              </span>
                            ) : null}
                          </div>
                          <div className={cn('mt-0.5 flex flex-wrap gap-x-2 text-[12px]', dt.secondary)}>
                            <span>{new Date(m.createdAt).toLocaleString(currentAppDateLocale())}</span>
                            {m.reason ? <span>· {m.reason}</span> : null}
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
                      <li className={cn('rounded-xl border border-dashed px-4 py-10 text-center text-[13px]', dt.secondary, dt.headerLine)}>
                        Aucun mouvement pour le moment. Les réceptions, ajustements et réservations
                        apparaîtront ici.
                      </li>
                    ) : null}
                  </ul>
                </TabsContent>

                <TabsContent value="details" className="mt-0 space-y-4 outline-none">
                  <div className="space-y-3">
                    <label className="block">
                      <span className={cn('text-[12px] font-medium', dt.secondary)}>Titre</span>
                      <input
                        className="mt-1 h-9 w-full rounded-lg border border-neutral-200 px-3 text-[13px] outline-none focus:border-neutral-300 dark:border-white/10 dark:bg-white/[0.04]"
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
                      <span className={cn('text-[12px] font-medium', dt.secondary)}>Description</span>
                      <textarea
                        className="mt-1 min-h-[88px] w-full rounded-lg border border-neutral-200 px-3 py-2 text-[13px] outline-none focus:border-neutral-300 dark:border-white/10 dark:bg-white/[0.04]"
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
                    <label className="block">
                      <span className={cn('text-[12px] font-medium', dt.secondary)}>Catégorie</span>
                      <select
                        className="mt-1 h-9 w-full rounded-lg border border-neutral-200 px-3 text-[13px] outline-none focus:border-neutral-300 dark:border-white/10 dark:bg-white/[0.04]"
                        value={String((data?.categoryId as string | null) ?? '')}
                        disabled={!canManage}
                        onChange={(e) => {
                          if (!token || !id || !canManage) return
                          const categoryId = e.target.value || null
                          void patchProduct(token, id, { categoryId })
                            .then(() => {
                              setData((prev) => (prev ? { ...prev, categoryId } : prev))
                              onUpdated?.()
                            })
                            .catch((err: Error) => setError(err.message))
                        }}
                      >
                        <option value="">Sans catégorie</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    {imageUrl ? (
                      <div>
                        <span className={cn('text-[12px] font-medium', dt.secondary)}>Image</span>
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
                      bundleSearch={bundleSearch}
                      bundleHits={bundleHits}
                      busy={busy}
                      onSearch={(q) => {
                        setBundleSearch(q)
                        if (!token || q.trim().length < 2) {
                          setBundleHits([])
                          return
                        }
                        void searchVariants(token, q.trim()).then(setBundleHits)
                      }}
                      onSave={async (variantId, components) => {
                        if (!token) return
                        setBusy(true)
                        try {
                          await setBundleComponents(token, variantId, components)
                          await reload()
                        } finally {
                          setBusy(false)
                        }
                      }}
                    />
                  ) : null}

                  <div className={cn('rounded-xl border p-3', dt.surface, dt.headerLine)}>
                    <h3 className="text-[13px] font-semibold">Mappings canaux</h3>
                    <ul className="mt-2 space-y-2 text-[12px]">
                      {variants.flatMap((v) =>
                        (v.mappings ?? []).map((m) => (
                          <li
                            key={`${v.id}-${m.externalVariantId}`}
                            className="rounded-lg bg-neutral-50 px-2.5 py-2 dark:bg-white/[0.04]"
                          >
                            <div className="font-medium">
                              {m.connection?.name ?? 'Canal'}
                              {m.connection?.provider === 'shopify' ? ' · Shopify' : ''}
                            </div>
                            <div className={dt.secondary}>
                              Produit {m.externalProductId ?? '—'} · Variante {m.externalVariantId}
                            </div>
                            {m.connection?.lastSyncAt ? (
                              <div className={dt.secondary}>
                                Dernière sync ·{' '}
                                {new Date(m.connection.lastSyncAt).toLocaleString(currentAppDateLocale())}
                              </div>
                            ) : null}
                          </li>
                        )),
                      )}
                      {!variants.some((v) => (v.mappings?.length ?? 0) > 0) &&
                      !channelLinks.length ? (
                        <li className={dt.secondary}>Aucun mapping canal</li>
                      ) : null}
                      {channelLinks.map((c) => (
                        <li
                          key={`${c.connection?.id}-${c.externalProductId}`}
                          className="rounded-lg bg-neutral-50 px-2.5 py-2 dark:bg-white/[0.04]"
                        >
                          <div className="font-medium">
                            {c.connection?.name ?? 'Canal'} · produit {c.externalProductId}
                          </div>
                          {c.connection?.lastSyncAt ? (
                            <div className={dt.secondary}>
                              Dernière sync · {new Date(c.connection.lastSyncAt).toLocaleString(currentAppDateLocale())}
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
      <span className={cn('text-[12px]', mono && 'font-mono', !value && dt.secondary)}>
        {value || placeholder || '—'}
      </span>
    )
  }
  return (
    <input
      className={cn(
        'h-8 w-28 rounded-md border border-transparent bg-transparent px-1.5 text-[12px] outline-none hover:border-neutral-200 focus:border-neutral-300 dark:hover:border-white/10 dark:focus:border-white/20',
        mono && 'font-mono',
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
    return <span className={cn('tabular-nums text-[12px]', dt.nums)}>{value ?? placeholder ?? '—'}</span>
  }
  return (
    <input
      type="number"
      step={integer ? 1 : 0.001}
      min={0}
      className={cn(
        'h-8 w-16 rounded-md border border-transparent bg-transparent px-1.5 text-[12px] tabular-nums outline-none hover:border-neutral-200 focus:border-neutral-300 dark:hover:border-white/10',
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
  bundleSearch,
  bundleHits,
  busy,
  onSearch,
  onSave,
}: {
  canManage: boolean
  variant: VariantRow
  bundleSearch: string
  bundleHits: Array<{ id: string; sku: string | null; title: string; product: { title: string } }>
  busy: boolean
  onSearch: (q: string) => void
  onSave: (
    variantId: string,
    components: Array<{ componentVariantId: string; qty: number }>,
  ) => Promise<void>
}) {
  const isBundle = Boolean(variant.isBundle || (variant.bundleComponents?.length ?? 0) > 0)
  const [packOn, setPackOn] = useState(isBundle)
  useEffect(() => setPackOn(isBundle), [isBundle, variant.id])

  return (
    <div className={cn('rounded-xl border p-3', dt.surface, dt.headerLine)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[13px] font-semibold">Ce produit est un pack</h3>
          <p className={cn('mt-0.5 text-[12px]', dt.secondary)}>
            Réserver le pack réserve chaque composant × quantité.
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
          <ul className="space-y-1 text-[12px]">
            {(variant.bundleComponents ?? []).map((c) => (
              <li key={c.componentVariantId} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate">
                  {c.componentVariant?.title ?? c.componentVariantId}
                  {c.componentVariant?.sku ? ` (${c.componentVariant.sku})` : ''}
                </span>
                <span className={cn('tabular-nums', dt.nums)}>×{c.qty}</span>
                {canManage ? (
                  <button
                    type="button"
                    className="text-[12px] font-medium text-red-600"
                    disabled={busy}
                    onClick={() => {
                      const next = (variant.bundleComponents ?? [])
                        .filter((x) => x.componentVariantId !== c.componentVariantId)
                        .map((x) => ({ componentVariantId: x.componentVariantId, qty: x.qty }))
                      void onSave(variant.id, next)
                    }}
                  >
                    Retirer
                  </button>
                ) : null}
              </li>
            ))}
            {!variant.bundleComponents?.length ? (
              <li className={dt.secondary}>Aucun composant</li>
            ) : null}
          </ul>
          {canManage ? (
            <div className="space-y-2">
              <input
                className="h-9 w-full rounded-lg border border-neutral-200 px-2.5 text-[12px] dark:border-white/10 dark:bg-white/[0.04]"
                placeholder="Ajouter un composant (SKU / nom)…"
                value={bundleSearch}
                onChange={(e) => onSearch(e.target.value)}
              />
              {bundleHits.length ? (
                <ul className="max-h-28 overflow-auto rounded-lg border border-neutral-200 text-[12px] dark:border-white/10">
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
                              })),
                              { componentVariantId: h.id, qty: 1 },
                            ]
                            void onSave(variant.id, next)
                          }}
                        >
                          {h.product.title} — {h.title}
                          {h.sku ? ` · ${h.sku}` : ''}
                        </button>
                      </li>
                    ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
