import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
  PackageCheck,
  RefreshCw,
  Search,
  Truck,
  Warehouse,
} from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import type { AppLayoutOutletContext } from '@/components/layout/AppLayout'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { SkeletonText } from '@/components/ui/Skeleton'
import { StoreConnectionCallout } from '@/components/ui/store-connection-callout'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useFulfillmentNavigation } from '@/context/fulfillment-navigation-context'
import { getActiveShopifyShopDomain, setActiveShopifyShopDomain } from '@/lib/active-shopify-shop'
import { listWarehouses, type WarehouseRow } from '@/lib/inventory-api'
import {
  academyPrimarySolidButtonClass,
  academySuccessInternalTriggerDelivered,
} from '@/lib/academy-ui'
import {
  confirmReturnReceived,
  confirmReturnReceivedBulk,
  findMarkReturnableOrders,
  getReturnsSummary,
  listReturnsOrders,
  markOrderReturned,
  type MarkReturnableOrder,
  type ReturnOrderRow,
  type ReturnReceiptCondition,
} from '@/lib/returns-api'
import {
  returnReceiptConditionLabel,
  returnReceiptReceivedSummary,
} from '@/lib/returns-receipt-condition-prefs'
import {
  getReturnsOrdersCache,
  getReturnsSummaryCache,
  invalidateReturnsSessionCache,
  optimisticRemovePendingReturns,
  setReturnsOrdersCache,
  setReturnsSummaryCache,
} from '@/lib/returns-session-cache'
import { listShopifyStores, type ShopifyStore } from '@/lib/shopify-api'
import { getShopifyStoresSessionCache, setShopifyStoresSessionCache } from '@/lib/shopify-stores-session-cache'
import {
  getStoredPreparationWarehouseId,
  resolvePreparationWarehouseId,
  setStoredPreparationWarehouseId,
} from '@/lib/warehouse-filter-prefs'
import { warehouseFilterTriggerLabel } from '@/lib/warehouse-filter-label'
import { cn } from '@/lib/utils'

const dtf = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' })

const DELIVERY_TOOLBAR_MENU_CONTENT_CLASS =
  'max-h-[min(420px,calc(100vh-8rem))] overflow-y-auto rounded-xl border border-slate-200/80 bg-white/95 p-1.5 text-popover-foreground shadow-xl backdrop-blur-sm dark:border-border dark:bg-popover dark:shadow-2xl'

function deliveryToolbarShopTriggerClass(disabled: boolean): string {
  return cn(
    'inline-flex h-9 min-w-[180px] max-w-[260px] items-center justify-between gap-1.5 rounded-lg border px-2.5 text-left text-sm font-medium leading-none shadow-xs outline-none transition-all duration-200',
    'border-[#E5E7EB] bg-white text-[#1F2937] hover:border-[#1F2937]/25 hover:shadow-sm',
    'focus-visible:border-[#1F2937]/35 focus-visible:ring-2 focus-visible:ring-[#1F2937]/20',
    'dark:border-border dark:bg-card dark:text-foreground dark:hover:border-primary/30',
    disabled && 'pointer-events-none opacity-50',
  )
}

function shopDisplayLabel(domain: string | null, list: ShopifyStore[]): string {
  if (!domain) return 'Choisir une boutique…'
  const row = list.find((s) => s.shopDomain === domain)
  return row?.storeName?.trim() || domain.split('.')[0]
}

function returnOrderNumber(row: ReturnOrderRow): string {
  return row.sourceOrderNumber ?? row.sourceOrderId
}

function formatTnd(value: number, currency: string) {
  if (value <= 0) return '—'
  return `${new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(value)} ${currency}`
}

function returnRowConfirmable(row: ReturnOrderRow): boolean {
  return row.returnReceivedAt == null
}

type ReceiptTab = 'pending' | 'received'

const RECEIPT_TAB_META: Array<{ value: ReceiptTab; tabLabel: string }> = [
  { value: 'pending', tabLabel: 'En attente' },
  { value: 'received', tabLabel: 'Reçus entrepôt' },
]

const returnsViewTabClass = (active: boolean) =>
  cn(
    'min-w-0 flex-1 rounded-lg px-2 py-2 text-center text-sm font-medium transition-colors sm:px-3',
    active
      ? 'bg-white text-[#1F2937] shadow-sm dark:bg-card dark:text-foreground'
      : 'text-muted-foreground hover:text-foreground',
  )

const EMPTY_WAREHOUSES: readonly WarehouseRow[] = []

export function ReturnsPage() {
  const { token } = useAuth()
  const { setPageHeaderEnd } = useOutletContext<AppLayoutOutletContext>()
  const queryClient = useQueryClient()
  const {
    isReady: fulfillmentNavReady,
    hasConnectedStore,
    showDeliveryPage,
  } = useFulfillmentNavigation()
  const returnsEnabled =
    fulfillmentNavReady && hasConnectedStore && showDeliveryPage

  const [stores, setStores] = useState<ShopifyStore[]>([])
  const [shopDomain, setShopDomain] = useState<string | null>(null)
  const [warehouseFilterId, setWarehouseFilterId] = useState(
    () => getStoredPreparationWarehouseId() ?? '',
  )
  const [loadingStores, setLoadingStores] = useState(true)
  const [search, setSearch] = useState('')
  const [searchDebounced, setSearchDebounced] = useState('')
  const [page, setPage] = useState(0)
  const [receiptTab, setReceiptTab] = useState<ReceiptTab>('pending')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [confirmingIds, setConfirmingIds] = useState<Set<string>>(() => new Set())
  const [bulkConfirmBusy, setBulkConfirmBusy] = useState(false)
  const [markReturnSearch, setMarkReturnSearch] = useState('')
  const [markReturnDebounced, setMarkReturnDebounced] = useState('')
  const [markReturnCandidates, setMarkReturnCandidates] = useState<MarkReturnableOrder[]>([])
  const [markReturnLoading, setMarkReturnLoading] = useState(false)
  const [markReturnModal, setMarkReturnModal] = useState<MarkReturnableOrder | null>(null)
  const [markReturnReason, setMarkReturnReason] = useState('')
  const [markReturnBusy, setMarkReturnBusy] = useState(false)
  const [lockedReceiptIds, setLockedReceiptIds] = useState<Set<string>>(() => new Set())
  const receiptActionLockRef = useRef(new Set<string>())

  const lockReceiptIds = useCallback((ids: string[]): string[] => {
    const next: string[] = []
    for (const id of ids) {
      if (receiptActionLockRef.current.has(id)) continue
      receiptActionLockRef.current.add(id)
      next.push(id)
    }
    if (next.length > 0) {
      setLockedReceiptIds((prev) => {
        const merged = new Set(prev)
        for (const id of next) merged.add(id)
        return merged
      })
    }
    return next
  }, [])

  const unlockReceiptIds = useCallback((ids: string[]) => {
    if (ids.length === 0) return
    for (const id of ids) receiptActionLockRef.current.delete(id)
    setLockedReceiptIds((prev) => {
      const next = new Set(prev)
      for (const id of ids) next.delete(id)
      return next
    })
  }, [])

  const loadStores = useCallback(async (force = false) => {
    if (!token) return
    if (!force) {
      const hit = getShopifyStoresSessionCache()
      if (hit) {
        setStores(hit)
        setShopDomain((prev) => {
          if (prev && hit.some((s) => s.shopDomain === prev)) return prev
          const mem = getActiveShopifyShopDomain()
          if (mem && hit.some((s) => s.shopDomain === mem)) return mem
          return hit.length === 1 ? hit[0].shopDomain : null
        })
        setLoadingStores(false)
        return
      }
    }
    setLoadingStores(true)
    try {
      const rows = await listShopifyStores(token)
      setShopifyStoresSessionCache(rows)
      setStores(rows)
      setShopDomain((prev) => {
        if (prev && rows.some((s) => s.shopDomain === prev)) return prev
        const mem = getActiveShopifyShopDomain()
        if (mem && rows.some((s) => s.shopDomain === mem)) return mem
        return rows.length === 1 ? rows[0].shopDomain : null
      })
    } catch {
      setStores([])
    } finally {
      setLoadingStores(false)
    }
  }, [token])

  useEffect(() => {
    if (!returnsEnabled) return
    void loadStores()
  }, [returnsEnabled, loadStores])

  useEffect(() => {
    if (!shopDomain) return
    setActiveShopifyShopDomain(shopDomain)
  }, [shopDomain])

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setSearchDebounced(search.trim())
      setPage(0)
    }, 300)
    return () => window.clearTimeout(handle)
  }, [search])

  useEffect(() => {
    const handle = window.setTimeout(() => setMarkReturnDebounced(markReturnSearch.trim()), 300)
    return () => window.clearTimeout(handle)
  }, [markReturnSearch])

  useEffect(() => {
    if (!token || !shopDomain || receiptTab !== 'pending' || markReturnDebounced.length < 2) {
      setMarkReturnCandidates([])
      return
    }
    let cancelled = false
    setMarkReturnLoading(true)
    void findMarkReturnableOrders(token, shopDomain, markReturnDebounced)
      .then((rows) => {
        if (!cancelled) setMarkReturnCandidates(rows)
      })
      .catch(() => {
        if (!cancelled) setMarkReturnCandidates([])
      })
      .finally(() => {
        if (!cancelled) setMarkReturnLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [token, shopDomain, receiptTab, markReturnDebounced])

  useEffect(() => {
    setSelectedIds(new Set())
    receiptActionLockRef.current.clear()
    setLockedReceiptIds(new Set())
  }, [receiptTab, page, searchDebounced, shopDomain, warehouseFilterId])

  const warehousesQuery = useQuery({
    queryKey: ['returns', 'warehouses'],
    queryFn: () => listWarehouses(token!),
    enabled: returnsEnabled && !!token,
    staleTime: 5 * 60_000,
  })
  const warehouses = useMemo(
    () => warehousesQuery.data ?? EMPTY_WAREHOUSES,
    [warehousesQuery.data],
  )

  const selectedWarehouseId = useMemo(
    () => resolvePreparationWarehouseId(warehouses, warehouseFilterId),
    [warehouseFilterId, warehouses],
  )

  useEffect(() => {
    if (warehouses.length === 0) return
    const resolved = resolvePreparationWarehouseId(warehouses, warehouseFilterId)
    if (resolved !== warehouseFilterId) {
      setWarehouseFilterId(resolved)
    }
  }, [warehouses, warehouseFilterId])

  const warehouseFilterKey = selectedWarehouseId

  const summaryQ = useQuery({
    queryKey: ['returns', 'summary', shopDomain, warehouseFilterKey],
    queryFn: async () => {
      const data = await getReturnsSummary(
        token!,
        shopDomain ?? undefined,
        warehouseFilterKey || undefined,
      )
      setReturnsSummaryCache(shopDomain, data, warehouseFilterKey)
      return data
    },
    enabled: Boolean(token) && returnsEnabled && Boolean(shopDomain) && !!warehouseFilterKey,
    staleTime: 60_000,
    gcTime: 10 * 60_000,
    refetchOnWindowFocus: false,
    placeholderData: () => getReturnsSummaryCache(shopDomain, warehouseFilterKey) ?? undefined,
  })

  const ordersQ = useQuery({
    queryKey: ['returns', 'orders', shopDomain, receiptTab, searchDebounced, page, warehouseFilterKey],
    queryFn: async () => {
      const data = await listReturnsOrders(token!, {
        shopDomain: shopDomain ?? undefined,
        warehouseId: warehouseFilterKey || undefined,
        search: searchDebounced || undefined,
        received: receiptTab,
        page,
        limit: 40,
      })
      setReturnsOrdersCache(shopDomain, receiptTab, searchDebounced, page, data, warehouseFilterKey)
      return data
    },
    enabled: Boolean(token) && returnsEnabled && Boolean(shopDomain) && !!warehouseFilterKey,
    staleTime: 45_000,
    gcTime: 10 * 60_000,
    refetchOnWindowFocus: false,
    placeholderData: () =>
      getReturnsOrdersCache(shopDomain, receiptTab, searchDebounced, page, warehouseFilterKey) ??
      undefined,
  })

  const syncReturnsQueries = useCallback(() => {
    void queryClient.refetchQueries({ queryKey: ['returns', 'summary', shopDomain, warehouseFilterKey] })
    void queryClient.refetchQueries({
      queryKey: ['returns', 'orders', shopDomain, receiptTab, searchDebounced, page, warehouseFilterKey],
    })
  }, [queryClient, shopDomain, receiptTab, searchDebounced, page, warehouseFilterKey])

  const confirmM = useMutation({
    mutationFn: ({ orderId, condition }: { orderId: string; condition: ReturnReceiptCondition }) =>
      confirmReturnReceived(token!, orderId, condition),
    onMutate: ({ orderId }) => {
      if (receiptTab === 'pending') {
        optimisticRemovePendingReturns(
          queryClient,
          shopDomain,
          searchDebounced,
          page,
          [orderId],
          warehouseFilterKey,
        )
      }
    },
    onSuccess: (_data, { orderId }) => {
      unlockReceiptIds([orderId])
      window.setTimeout(() => syncReturnsQueries(), 400)
    },
    onError: () => {
      invalidateReturnsSessionCache(shopDomain)
      void syncReturnsQueries()
    },
    onSettled: (_data, err, vars) => {
      setConfirmingIds((prev) => {
        const next = new Set(prev)
        next.delete(vars.orderId)
        return next
      })
      if (err) {
        unlockReceiptIds([vars.orderId])
        invalidateReturnsSessionCache(shopDomain)
        void syncReturnsQueries()
      }
    },
  })

  const items = ordersQ.data?.items ?? []
  const showSelectionColumn = receiptTab === 'pending' && items.length > 0
  const confirmableOnPage = useMemo(
    () =>
      receiptTab === 'pending'
        ? items.filter((row) => returnRowConfirmable(row) && !lockedReceiptIds.has(row.id))
        : [],
    [items, receiptTab, lockedReceiptIds],
  )
  const confirmableOnPageIds = useMemo(
    () => confirmableOnPage.map((r) => r.id),
    [confirmableOnPage],
  )
  const selectedCount = selectedIds.size
  const allPageSelected =
    confirmableOnPageIds.length > 0 &&
    confirmableOnPageIds.every((id) => selectedIds.has(id))
  const selectionBusy = bulkConfirmBusy || confirmingIds.size > 0
  const totalPages = Math.max(
    1,
    Math.ceil((ordersQ.data?.total ?? 0) / (ordersQ.data?.limit ?? 40)),
  )
  const pendingCount = summaryQ.data?.pendingReceiptCount ?? 0
  const receivedCount = summaryQ.data?.receivedAtWarehouseCount ?? 0
  const loadingOrders = ordersQ.isLoading || ordersQ.isFetching
  const showInitialSkeleton = loadingOrders && items.length === 0
  const isRefreshing = ordersQ.isFetching && items.length > 0
  const limit = ordersQ.data?.limit ?? 40
  const total = ordersQ.data?.total ?? 0
  const displayStart = total === 0 ? 0 : page * limit + 1
  const displayEnd = total === 0 ? 0 : Math.min((page + 1) * limit, total)

  const refetchReturns = useCallback(() => {
    invalidateReturnsSessionCache(shopDomain)
    void summaryQ.refetch()
    void ordersQ.refetch()
  }, [shopDomain, summaryQ.refetch, ordersQ.refetch])

  useLayoutEffect(() => {
    if (!returnsEnabled) {
      setPageHeaderEnd(null)
      return () => setPageHeaderEnd(null)
    }
    if (stores.length === 0 && !loadingStores) {
      setPageHeaderEnd(null)
      return () => setPageHeaderEnd(null)
    }

    setPageHeaderEnd(
      <div className="flex items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              id="returns-warehouse-filter"
              disabled={warehousesQuery.isLoading || warehouses.length === 0}
              className={deliveryToolbarShopTriggerClass(
                warehousesQuery.isLoading || warehouses.length === 0,
              )}
              aria-label="Filtrer par entrepôt"
            >
              <span className="flex min-w-0 items-center gap-1.5 truncate">
                <Warehouse className="size-3.5 shrink-0 opacity-80" aria-hidden />
                {warehouseFilterTriggerLabel(selectedWarehouseId, warehouses)}
              </span>
              <ChevronDown className="size-3.5 shrink-0 opacity-70" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className={cn(
              'min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[300px]',
              DELIVERY_TOOLBAR_MENU_CONTENT_CLASS,
            )}
          >
            <DropdownMenuRadioGroup
              value={selectedWarehouseId}
              onValueChange={(v) => {
                setWarehouseFilterId(v)
                setStoredPreparationWarehouseId(v)
                setPage(0)
                setSelectedIds(new Set())
              }}
            >
              {warehouses.map((w) => (
                <DropdownMenuRadioItem
                  key={w.id}
                  value={w.id}
                  className="mb-1 rounded-lg border border-transparent px-2 py-2 transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                >
                  {w.name.trim() || w.id}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              id="returns-shop-domain"
              disabled={loadingStores || stores.length === 0}
              className={deliveryToolbarShopTriggerClass(loadingStores || stores.length === 0)}
              aria-label="Choisir la boutique Shopify"
            >
              <span className="min-w-0 truncate">{shopDisplayLabel(shopDomain, stores)}</span>
              <ChevronDown className="size-3.5 shrink-0 opacity-70" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className={cn(
              'min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[300px]',
              DELIVERY_TOOLBAR_MENU_CONTENT_CLASS,
            )}
          >
            <DropdownMenuRadioGroup
              value={shopDomain ?? ''}
              onValueChange={(v) => {
                setShopDomain(v)
                setActiveShopifyShopDomain(v)
                setPage(0)
              }}
            >
              {stores.map((s) => (
                <DropdownMenuRadioItem
                  key={s.shopDomain}
                  value={s.shopDomain}
                  className="mb-1 rounded-lg border border-transparent px-2 py-2 transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                >
                  {s.storeName?.trim() || s.shopDomain.split('.')[0]}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-9 w-9 shrink-0 border-[#E5E7EB] bg-white px-0 shadow-xs dark:border-border dark:bg-card"
          aria-label="Actualiser les retours"
          onClick={() => refetchReturns()}
          disabled={loadingOrders || !shopDomain}
        >
          <RefreshCw className={cn('size-4', loadingOrders && 'animate-spin')} aria-hidden />
        </Button>
      </div>,
    )
    return () => setPageHeaderEnd(null)
  }, [
    returnsEnabled,
    loadingStores,
    stores,
    shopDomain,
    loadingOrders,
    refetchReturns,
    warehouseFilterId,
    selectedWarehouseId,
    warehousesQuery.data,
    warehousesQuery.isLoading,
  ])

  function switchTab(tab: ReceiptTab) {
    setReceiptTab(tab)
    setPage(0)
    setSelectedIds(new Set())
  }

  const toggleRowSelection = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  async function submitMarkReturned() {
    if (!token || !markReturnModal || !markReturnReason.trim()) return
    setMarkReturnBusy(true)
    try {
      await markOrderReturned(token, markReturnModal.id, markReturnReason.trim())
      setMarkReturnModal(null)
      setMarkReturnReason('')
      setMarkReturnSearch('')
      setMarkReturnDebounced('')
      setMarkReturnCandidates([])
      invalidateReturnsSessionCache(shopDomain)
      void syncReturnsQueries()
    } catch {
      invalidateReturnsSessionCache(shopDomain)
      void syncReturnsQueries()
    } finally {
      setMarkReturnBusy(false)
    }
  }

  function handleConfirm(orderId: string, condition: ReturnReceiptCondition) {
    if (bulkConfirmBusy) return
    if (!lockReceiptIds([orderId]).length) return
    setConfirmingIds((prev) => new Set(prev).add(orderId))
    confirmM.mutate({ orderId, condition })
  }

  async function handleBulkConfirm(condition: ReturnReceiptCondition) {
    if (!token || bulkConfirmBusy) return
    const candidateIds = confirmableOnPageIds.filter((id) => selectedIds.has(id))
    const ids = lockReceiptIds(candidateIds)
    if (ids.length === 0) return
    setBulkConfirmBusy(true)
    setConfirmingIds((prev) => {
      const next = new Set(prev)
      for (const id of ids) next.add(id)
      return next
    })
    if (receiptTab === 'pending') {
      optimisticRemovePendingReturns(
        queryClient,
        shopDomain,
        searchDebounced,
        page,
        ids,
        warehouseFilterKey,
      )
    }
    try {
      const { results } = await confirmReturnReceivedBulk(token, ids, condition)
      const okIds = results.filter((r) => r.ok).map((r) => r.orderId)
      const failedIds = results.filter((r) => !r.ok).map((r) => r.orderId)
      setSelectedIds(new Set())
      if (failedIds.length > 0) {
        unlockReceiptIds(failedIds)
        invalidateReturnsSessionCache(shopDomain)
        void syncReturnsQueries()
      } else {
        window.setTimeout(() => syncReturnsQueries(), 400)
      }
      if (okIds.length < ids.length && receiptTab === 'pending') {
        invalidateReturnsSessionCache(shopDomain)
      }
    } catch {
      unlockReceiptIds(ids)
      invalidateReturnsSessionCache(shopDomain)
      void syncReturnsQueries()
    } finally {
      setBulkConfirmBusy(false)
      setConfirmingIds(new Set())
      unlockReceiptIds(ids)
    }
  }

  if (!fulfillmentNavReady) {
    return (
      <div className="space-y-6">
        <Card className="rounded-lg border-0 bg-card shadow-sm ring-1 ring-black/[0.04] dark:ring-white/10">
          <CardContent className="px-6 py-10">
            <div className="mx-auto flex max-w-2xl items-center justify-center py-6">
              <Loader2 className="size-7 animate-spin text-[#1F2937] dark:text-primary" aria-hidden />
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (!showDeliveryPage) {
    if (!hasConnectedStore) {
      return (
        <div className="space-y-6">
          <StoreConnectionCallout />
        </div>
      )
    }
    return (
      <div className="space-y-6">
        <Card className="rounded-lg border-0 bg-card shadow-sm ring-1 ring-black/[0.04] dark:ring-white/10">
          <CardContent className="px-6 py-10">
            <div className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50 via-white to-sky-50 shadow-sm dark:border-indigo-800/70 dark:from-indigo-950/25 dark:via-card dark:to-sky-950/20">
              <div className="flex items-start gap-3 border-b border-indigo-100/80 px-5 py-4 dark:border-indigo-900/40">
                <div className="mt-0.5 rounded-lg bg-indigo-100 p-1.5 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-200">
                  <PackageCheck className="size-4" aria-hidden />
                </div>
                <div>
                  <p className="text-sm font-semibold text-indigo-900 dark:text-indigo-100">
                    Module retours indisponible
                  </p>
                  <p className="mt-1 text-xs text-indigo-700/90 dark:text-indigo-200/90">
                    Les retours livreur ne sont pas activés pour cette boutique.
                  </p>
                </div>
              </div>
              <div className="space-y-3 px-5 py-4 text-sm text-slate-700 dark:text-slate-200">
                <p>
                  Cette page s&apos;active lorsque le mode <strong>LIVRAISON_INTERNE</strong> ou{' '}
                  <strong>LIVRAISON_EXTERNE</strong> est configuré.
                </p>
                <Link
                  to="/settings?section=fulfillment"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-800 transition-colors hover:bg-indigo-50 dark:border-indigo-700 dark:bg-transparent dark:text-indigo-200 dark:hover:bg-indigo-950/30"
                >
                  Ouvrir Paramètres
                  <span aria-hidden>→</span>
                  <span>Fulfillment</span>
                </Link>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-[var(--erp-content-max-width,1642px)] space-y-6 pb-10">
      {stores.length === 0 && !loadingStores ? (
        <StoreConnectionCallout className="mx-0" />
      ) : null}

      {!shopDomain && stores.length > 1 ? (
        <p className="text-sm text-muted-foreground">
          Sélectionnez une boutique pour afficher les retours.
        </p>
      ) : null}

      {!shopDomain ? null : (
        <>
          <div
            className="flex w-full gap-1 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/80 p-1 dark:border-border dark:bg-muted/20 sm:gap-1.5"
            role="group"
            aria-label="Vues réception entrepôt"
          >
            {RECEIPT_TAB_META.map((tab) => {
              const count =
                tab.value === 'pending'
                  ? summaryQ.isLoading
                    ? '…'
                    : pendingCount
                  : summaryQ.isLoading
                    ? '…'
                    : receivedCount
              return (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => switchTab(tab.value)}
                  className={returnsViewTabClass(receiptTab === tab.value)}
                  aria-pressed={receiptTab === tab.value}
                >
                  <span className="truncate">
                    {tab.tabLabel}
                    <span className="tabular-nums"> ({count})</span>
                  </span>
                </button>
              )
            })}
          </div>

          {receiptTab === 'pending' ? (
            <Card
              size="sm"
              className="gap-2 rounded-lg border border-dashed border-[#E5E7EB] bg-[#FAFAFA]/60 shadow-none dark:border-border dark:bg-muted/15"
            >
              <CardContent className="space-y-2 py-2">
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                  <p
                    className="shrink-0 text-xs font-semibold text-foreground"
                    title="Retour manuel : livraison interne, colis chez transporteur (SHIPPED), ou autre commande CONFIRMED / SHIPPED."
                  >
                    Marquer retournée
                    <span className="ml-1.5 hidden font-normal text-muted-foreground md:inline">
                      · livreur, transporteur, CONFIRMED / SHIPPED
                    </span>
                  </p>
                  <div className="relative min-w-[min(100%,12rem)] flex-1 sm:max-w-sm">
                    <Search
                      className="pointer-events-none absolute left-2.5 top-1/2 size-[14px] -translate-y-1/2 text-muted-foreground"
                      aria-hidden
                    />
                    <Input
                      type="search"
                      value={markReturnSearch}
                      onChange={(e) => setMarkReturnSearch(e.target.value)}
                      placeholder="Nº commande, client, téléphone…"
                      className="h-8 pl-8 text-sm"
                      autoComplete="off"
                      aria-describedby="mark-return-hint"
                    />
                  </div>
                  {markReturnLoading ? (
                    <Loader2
                      className="size-3.5 shrink-0 animate-spin text-muted-foreground"
                      aria-label="Recherche en cours"
                    />
                  ) : markReturnDebounced.length >= 2 && markReturnCandidates.length === 0 ? (
                    <span id="mark-return-hint" className="text-[11px] text-muted-foreground">
                      Aucune commande éligible
                    </span>
                  ) : null}
                </div>
                {markReturnCandidates.length > 0 ? (
                  <ul className="flex flex-wrap gap-1.5">
                    {markReturnCandidates.map((c) => (
                      <li key={c.id}>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 font-mono text-[11px]"
                          onClick={() => {
                            setMarkReturnModal(c)
                            setMarkReturnReason('')
                          }}
                        >
                          {c.isExternalCarrier ? (
                            <Truck className="size-3 shrink-0 opacity-70" aria-hidden />
                          ) : null}
                          {c.sourceOrderNumber ?? c.sourceOrderId}
                          <span className="font-sans text-muted-foreground">
                            {c.isExternalCarrier
                              ? c.carrierName
                                ? `· ${c.carrierName}`
                                : '· transporteur'
                              : `· ${c.status}`}
                          </span>
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          <Card className="rounded-lg border-0 bg-card shadow-sm ring-1 ring-black/[0.04] dark:ring-white/10">
            <CardHeader className="space-y-2 border-b border-slate-100 pb-2 dark:border-border/80">
              <div
                role="toolbar"
                aria-label="Retours — filtres et actions"
                className="flex w-full min-w-0 flex-wrap items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/70 p-1.5 dark:border-border dark:bg-muted/20"
              >
                <div className="relative h-9 w-[min(100%,216px)] shrink-0 sm:w-[min(100%,280px)]">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 size-[15px] -translate-y-1/2 text-muted-foreground"
                    aria-hidden
                    strokeWidth={2.25}
                  />
                  <Input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Rechercher nº, client, téléphone, motif…"
                    autoComplete="off"
                    aria-label="Filtrer les retours"
                    className={cn(
                      'h-9 border-[#E5E7EB] bg-white py-0 pl-9 pr-2.5 text-sm leading-9 shadow-xs dark:border-border dark:bg-card',
                      'placeholder:text-muted-foreground/80',
                    )}
                  />
                </div>
                {receiptTab === 'pending' ? (
                  <>
                    {selectedCount > 0 ? (
                      <p className="text-sm text-muted-foreground">
                        <span className="font-medium text-foreground">{selectedCount}</span> sélectionnée
                        {selectedCount > 1 ? 's' : ''}
                      </p>
                    ) : null}
                    <div className="ml-auto flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        className={cn('h-9 gap-1.5', academyPrimarySolidButtonClass)}
                        disabled={bulkConfirmBusy || selectedCount === 0}
                        onClick={() => void handleBulkConfirm('SELLABLE')}
                      >
                        {bulkConfirmBusy ? (
                          <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
                        ) : (
                          <PackageCheck className="size-4 shrink-0" aria-hidden />
                        )}
                        Vendable
                        {selectedCount > 0 && !bulkConfirmBusy ? ` (${selectedCount})` : ''}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className={cn(
                          'h-9 gap-1.5 border-orange-300 bg-orange-50 text-orange-950 hover:bg-orange-100',
                          'dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-100 dark:hover:bg-orange-950/60',
                        )}
                        disabled={bulkConfirmBusy || selectedCount === 0}
                        onClick={() => void handleBulkConfirm('DAMAGED')}
                      >
                        Endommagé
                        {selectedCount > 0 && !bulkConfirmBusy ? ` (${selectedCount})` : ''}
                      </Button>
                    </div>
                  </>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="px-3 py-4 sm:px-4">
              {showInitialSkeleton ? (
                <div className="rounded-xl border border-[#E5E7EB] p-4 dark:border-border">
                  <SkeletonText lines={5} />
                </div>
              ) : items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#FAFAFA]/80 px-4 py-10 text-center dark:border-border dark:bg-muted/20">
                  <PackageCheck className="mx-auto mb-3 size-8 text-muted-foreground" aria-hidden />
                  <p className="text-sm font-medium">
                    {searchDebounced
                      ? 'Aucun résultat pour cette recherche.'
                      : receiptTab === 'pending'
                        ? 'Aucun retour en attente de réception.'
                        : 'Aucun retour reçu en entrepôt.'}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {searchDebounced
                      ? 'Modifiez les termes de recherche ou changez d’onglet.'
                      : receiptTab === 'pending'
                        ? 'Les colis marqués retour par le livreur apparaîtront ici.'
                        : 'Les réceptions confirmées sont listées dans cet onglet.'}
                  </p>
                </div>
              ) : (
                <>
                  <div
                    className={cn(
                      'relative w-full overflow-x-auto transition-opacity duration-150',
                      isRefreshing && 'opacity-70',
                    )}
                  >
                    <Table className="w-full min-w-[1040px]">
                      <TableHeader>
                        <TableRow>
                          {showSelectionColumn ? (
                            <TableHead className="w-10 px-2 text-center">
                              <input
                                type="checkbox"
                                aria-label="Sélectionner tous les retours éligibles de cette page"
                                className="size-4 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937] disabled:cursor-not-allowed disabled:opacity-50"
                                checked={allPageSelected}
                                disabled={
                                  selectionBusy || confirmableOnPageIds.length === 0
                                }
                                onChange={(e) => {
                                  const checked = e.currentTarget.checked
                                  setSelectedIds((prev) => {
                                    const next = new Set(prev)
                                    if (checked) {
                                      for (const id of confirmableOnPageIds) next.add(id)
                                    } else {
                                      for (const id of confirmableOnPageIds) next.delete(id)
                                    }
                                    return next
                                  })
                                }}
                              />
                            </TableHead>
                          ) : null}
                          <TableHead>Commande</TableHead>
                          <TableHead>Statut colis</TableHead>
                          <TableHead>Client</TableHead>
                          <TableHead>Téléphone</TableHead>
                          <TableHead>Motif</TableHead>
                          <TableHead>Livreur / transporteur</TableHead>
                          <TableHead>Enregistré par</TableHead>
                          <TableHead className="text-right">Total</TableHead>
                          <TableHead>Date retour</TableHead>
                          <TableHead>Réception</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {items.map((row) => {
                          const confirmable =
                            receiptTab === 'pending' &&
                            returnRowConfirmable(row) &&
                            !lockedReceiptIds.has(row.id)
                          const rowBusy =
                            bulkConfirmBusy ||
                            confirmingIds.has(row.id) ||
                            lockedReceiptIds.has(row.id)
                          return (
                          <TableRow key={row.id}>
                            {showSelectionColumn ? (
                              <TableCell className="w-10 px-2 text-center">
                                {confirmable ? (
                                  <input
                                    type="checkbox"
                                    aria-label={`Sélectionner ${returnOrderNumber(row)}`}
                                    className="size-4 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937] disabled:cursor-not-allowed disabled:opacity-50"
                                    checked={selectedIds.has(row.id)}
                                    disabled={selectionBusy}
                                    onChange={() => toggleRowSelection(row.id)}
                                  />
                                ) : null}
                              </TableCell>
                            ) : null}
                            <TableCell className="font-mono font-medium tabular-nums">
                              {returnOrderNumber(row)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-muted-foreground">
                              {row.packPick?.status ?? '—'}
                            </TableCell>
                            <TableCell className="max-w-[140px] truncate">
                              {row.customerName ?? '—'}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-muted-foreground">
                              {row.customerPhone ?? '—'}
                            </TableCell>
                            <TableCell className="max-w-[200px] text-muted-foreground">
                              <span className="line-clamp-2">
                                {row.returnReason ?? row.cod?.internalDeliveryStatus ?? '—'}
                              </span>
                            </TableCell>
                            <TableCell className="text-muted-foreground">
                              {row.driverName ?? '—'}
                            </TableCell>
                            <TableCell className="text-muted-foreground">
                              {row.markedByName ?? '—'}
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-muted-foreground">
                              {formatTnd(row.totalPriceTnd, row.currency)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-muted-foreground">
                              {dtf.format(new Date(row.returnedAt))}
                            </TableCell>
                            <TableCell>
                              {row.returnReceivedAt ? (
                                <span
                                  className={cn(
                                    'inline-flex min-w-[128px] flex-col gap-0.5 rounded-md border border-slate-200/90 px-2 py-1 text-xs font-medium shadow-xs dark:border-border',
                                    row.returnReceiptCondition === 'DAMAGED'
                                      ? 'border-orange-200/90 bg-orange-50/90 text-orange-950 dark:border-orange-900/50 dark:bg-orange-950/30 dark:text-orange-100'
                                      : row.fulfillmentCenter && !row.stockReintegrated
                                        ? 'border-violet-200/90 bg-violet-50/90 text-violet-950 dark:border-violet-900/50 dark:bg-violet-950/30 dark:text-violet-100'
                                        : academySuccessInternalTriggerDelivered,
                                  )}
                                >
                                  <span className="inline-flex items-center gap-1">
                                    <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
                                    <span className="truncate tabular-nums">
                                      {dtf.format(new Date(row.returnReceivedAt))}
                                    </span>
                                  </span>
                                  <span className="text-[10px] font-normal opacity-90">
                                    {returnReceiptReceivedSummary(row) ??
                                      returnReceiptConditionLabel(row.returnReceiptCondition)}
                                  </span>
                                </span>
                              ) : receiptTab === 'pending' &&
                                lockedReceiptIds.has(row.id) &&
                                !confirmable ? (
                                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                                  En cours…
                                </span>
                              ) : receiptTab === 'pending' && confirmable ? (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Button
                                    type="button"
                                    size="sm"
                                    className={cn('h-8 gap-1.5', academyPrimarySolidButtonClass)}
                                    disabled={rowBusy}
                                    onClick={() => handleConfirm(row.id, 'SELLABLE')}
                                  >
                                    {confirmingIds.has(row.id) ? (
                                      <Loader2 className="size-3.5 animate-spin" aria-hidden />
                                    ) : (
                                      <PackageCheck className="size-3.5" aria-hidden />
                                    )}
                                    Vendable
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className={cn(
                                      'h-8 gap-1.5 border-orange-300 bg-orange-50 text-orange-950 hover:bg-orange-100',
                                      'dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-100 dark:hover:bg-orange-950/60',
                                    )}
                                    disabled={rowBusy}
                                    onClick={() => handleConfirm(row.id, 'DAMAGED')}
                                  >
                                    {confirmingIds.has(row.id) ? (
                                      <Loader2 className="size-3.5 animate-spin" aria-hidden />
                                    ) : null}
                                    Endommagé
                                  </Button>
                                </div>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </TableCell>
                          </TableRow>
                          )
                        })}
                      </TableBody>
                    </Table>
                  </div>

                  {total > limit ? (
                    <div className="mt-4 flex min-w-0 flex-col gap-3 border-t border-border/70 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4">
                      <p className="min-w-0 text-xs tabular-nums text-muted-foreground">
                        {total === 0
                          ? '—'
                          : `Affichage ${displayStart}–${displayEnd} sur ${total} retour${total > 1 ? 's' : ''}`}
                      </p>
                      <nav
                        className="flex items-center gap-1"
                        aria-label={`Pagination, page ${page + 1} sur ${totalPages}`}
                      >
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 px-2"
                          disabled={page <= 0}
                          onClick={() => setPage((p) => Math.max(0, p - 1))}
                          aria-label="Page précédente"
                        >
                          <ChevronLeft className="size-4" aria-hidden />
                        </Button>
                        <span className="flex h-8 min-w-8 items-center justify-center px-2 text-xs font-medium tabular-nums text-muted-foreground">
                          {page + 1} / {totalPages}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 px-2"
                          disabled={page + 1 >= totalPages}
                          onClick={() => setPage((p) => p + 1)}
                          aria-label="Page suivante"
                        >
                          <ChevronRight className="size-4" aria-hidden />
                        </Button>
                      </nav>
                    </div>
                  ) : total > 0 ? (
                    <p className="mt-4 border-t border-border/70 pt-4 text-xs tabular-nums text-muted-foreground">
                      {total === 1 ? '1 retour' : `${total} retours`}
                    </p>
                  ) : null}
                </>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {markReturnModal ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-4 sm:items-center">
          <div className="w-full max-w-md overflow-hidden rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card">
            <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
              <h2 className="text-base font-semibold">Motif du retour</h2>
              <p className="mt-1 font-mono text-xs text-muted-foreground">
                {markReturnModal.sourceOrderNumber ?? markReturnModal.sourceOrderId}
                {markReturnModal.isExternalCarrier ? (
                  <span className="mt-0.5 block font-sans text-[11px] text-muted-foreground">
                    {markReturnModal.carrierName
                      ? `Société de livraison : ${markReturnModal.carrierName}`
                      : 'Livraison externe (transporteur)'}
                    {markReturnModal.packPickStatus
                      ? ` · ${markReturnModal.packPickStatus}`
                      : null}
                  </span>
                ) : null}
              </p>
            </div>
            <div className="space-y-3 px-5 py-4">
              <Input
                value={markReturnReason}
                onChange={(e) => setMarkReturnReason(e.target.value)}
                placeholder="Motif du retour…"
                autoFocus
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-[#E5E7EB] bg-[#FAFAFA] px-5 py-4 dark:border-border dark:bg-muted/30">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setMarkReturnModal(null)
                  setMarkReturnReason('')
                }}
                disabled={markReturnBusy}
              >
                Annuler
              </Button>
              <Button
                type="button"
                className={cn(academyPrimarySolidButtonClass)}
                disabled={!markReturnReason.trim() || markReturnBusy}
                onClick={() => void submitMarkReturned()}
              >
                {markReturnBusy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                Marquer retour
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
