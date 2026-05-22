import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  ListFilter,
  Loader2,
  PackageCheck,
  PackageOpen,
  RefreshCw,
  Search,
  Truck,
  UserRound,
  Warehouse,
} from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'

import type { AppLayoutOutletContext } from '@/components/layout/AppLayout'
import { CodPeriodRangePicker } from '@/components/cod-period-range-picker'
import { PackPickOrderDetailsDialog } from '@/components/pack-pick/pack-pick-order-details-dialog'
import {
  PackPickOrderRow,
  readyDeliveryTriggerLabel,
} from '@/components/pack-pick/pack-pick-order-row'
import { useAuth } from '@/auth/auth-context'
import { useFulfillmentNavigation } from '@/context/fulfillment-navigation-context'
import {
  deliveryCompanyDisplayName,
  resolveShopifyChannelIntegrationId,
} from '@/lib/fulfillment-partner-labels'
import {
  getChannelIntegrationsSessionCache,
  setChannelIntegrationsSessionCache,
} from '@/lib/inventory-session-cache'
import { listInventoryChannelIntegrations } from '@/lib/inventory-api'
import { onFulfillmentChanged } from '@/lib/fulfillment-events'
import { tenantDefersInterneExterneChoiceToPackPick } from '@/lib/order-fulfillment-delivery-options'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { SkeletonText } from '@/components/ui/Skeleton'
import { StoreConnectionCallout } from '@/components/ui/store-connection-callout'
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { getActiveShopifyShopDomain, setActiveShopifyShopDomain } from '@/lib/active-shopify-shop'
import { getFulfillmentAppSettings } from '@/lib/app-settings-api'
import { listWarehouses, type WarehouseRow } from '@/lib/inventory-api'
import { ApiError } from '@/lib/api'
import { listShopifyStores, type ShopifyStore } from '@/lib/shopify-api'
import {
  getShopifyStoresSessionCache,
  setShopifyStoresSessionCache,
} from '@/lib/shopify-stores-session-cache'
import {
  assignPackPickDriver,
  handPackPickToCarrier,
  markPackPickOutForDelivery,
  markPackPickPacked,
  setPackPickDeliveryMode,
  type PackPickOrder,
  type PackPickView,
} from '@/lib/pack-pick-api'
import {
  getStoredPreparationWarehouseId,
  resolvePreparationWarehouseId,
  setStoredPreparationWarehouseId,
} from '@/lib/warehouse-filter-prefs'
import {
  filterPackPickRows,
  packPickFulfillmentFilterTriggerLabel,
  packPickWarehouseFilterTriggerLabel,
  packPickRowEligibleForCarrierDeparture,
  packPickRowEligibleForOutForDelivery,
  packPickRowSelectable,
  packPickStatusFilterOptions,
  packPickStatusFilterTriggerLabel,
  packPickViewHasSelectionColumn,
  type PackPickFulfillmentFilter,
  type PackPickStatusFilter,
} from '@/lib/pack-pick-filters'
import {
  getStoredPackPickPageSize,
  normalizePackPickPageSize,
  PACK_PICK_PAGE_SIZE_OPTIONS,
  packPickVisiblePageItems,
  persistPackPickPagePrefs,
  type PackPickPageSize,
} from '@/lib/pack-pick-page-prefs'
import type { AdminUserRow } from '@/lib/users-api'
import { printPackPickPurchaseOrder, printPackPickPurchaseOrders } from '@/lib/pack-pick-print'
import {
  PACK_PICK_PIPELINE_VIEWS,
  patchPackPickOrderInCache,
  prefetchPackPickView,
  refreshPackPickSiblingViews,
  usePackPickDrivers,
  flattenPackPickPages,
  usePackPickOrders,
  usePackPickViewCounts,
} from '@/lib/pack-pick-queries'
import { cn } from '@/lib/utils'

const PACK_PICK_VIEW_META: Array<{
  value: (typeof PACK_PICK_PIPELINE_VIEWS)[number]
  tabLabel: string
}> = [
  { value: 'to-pack', tabLabel: 'À emballer' },
  { value: 'ready', tabLabel: 'Prêt à livrer' },
  { value: 'in-progress', tabLabel: 'En cours' },
  { value: 'completed', tabLabel: 'Livré / Expédié' },
]

const packPickViewTabClass = (active: boolean) =>
  cn(
    'min-w-0 flex-1 rounded-lg px-2 py-2 text-center text-sm font-medium transition-colors sm:px-3',
    active
      ? 'bg-white text-[#1F2937] shadow-sm dark:bg-card dark:text-foreground'
      : 'text-muted-foreground hover:text-foreground',
  )

const PACK_PICK_TOOLBAR_MENU_CLASS =
  'max-h-[min(420px,calc(100vh-8rem))] overflow-y-auto rounded-xl border border-slate-200/80 bg-white/95 p-1.5 text-popover-foreground shadow-xl backdrop-blur-sm dark:border-border dark:bg-popover dark:shadow-2xl'

const EMPTY_WAREHOUSES: readonly WarehouseRow[] = []

function packPickToolbarShopTriggerClass(disabled: boolean): string {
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

const FULFILLMENT_FILTER_VALUES: PackPickFulfillmentFilter[] = [
  'all',
  'LIVRAISON_INTERNE',
  'LIVRAISON_EXTERNE',
]

function packPickDriverDisplayName(user: AdminUserRow): string {
  return user.fullName?.trim() || user.email
}

function packPickToolbarFilterPillClass(active: boolean): string {
  return cn(
    'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-left text-sm font-medium leading-none shadow-xs outline-none transition-all duration-200',
    'border-[#E5E7EB] bg-white text-[#1F2937] hover:border-[#1F2937]/25 hover:shadow-sm',
    'focus-visible:border-[#1F2937]/35 focus-visible:ring-2 focus-visible:ring-[#1F2937]/20',
    'dark:border-border dark:bg-card dark:text-foreground dark:hover:border-primary/30',
    active && 'border-[#1F2937]/30 bg-[#1F2937]/[0.06]',
  )
}

export function PackPickPage() {
  const { token } = useAuth()
  const { setPageHeaderEnd } = useOutletContext<AppLayoutOutletContext>()
  const queryClient = useQueryClient()
  const {
    isReady: fulfillmentNavReady,
    hasConnectedStore,
    showDeliveryPage,
    deliveryDropdownOptions,
  } = useFulfillmentNavigation()
  const packPickEnabled = fulfillmentNavReady && hasConnectedStore && showDeliveryPage
  const multiDeliveryModes = tenantDefersInterneExterneChoiceToPackPick(deliveryDropdownOptions)

  const [stores, setStores] = useState<ShopifyStore[]>([])
  const [shopDomain, setShopDomain] = useState<string | null>(null)
  const [loadingStores, setLoadingStores] = useState(true)

  const [view, setView] = useState<PackPickView>('to-pack')
  const [busyIds, setBusyIds] = useState<Set<string>>(() => new Set())
  const [bulkBusy, setBulkBusy] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [error, setError] = useState<string | null>(null)
  const [detailsOrder, setDetailsOrder] = useState<PackPickOrder | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [periodFrom, setPeriodFrom] = useState('')
  const [periodTo, setPeriodTo] = useState('')
  const [fulfillmentFilter, setFulfillmentFilter] = useState<PackPickFulfillmentFilter>('all')
  const [warehouseFilterId, setWarehouseFilterId] = useState(
    () => getStoredPreparationWarehouseId() ?? '',
  )
  const [statusFilter, setStatusFilter] = useState<PackPickStatusFilter>('all')
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState<PackPickPageSize>(() => getStoredPackPickPageSize(25))

  const showSelectionColumn = packPickViewHasSelectionColumn(view)
  const bulkPackActions = view === 'to-pack'
  const bulkDriverActions = view === 'ready'
  const bulkOutForDeliveryActions = view === 'in-progress'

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
    if (!packPickEnabled) return
    void loadStores()
  }, [packPickEnabled, loadStores])

  useEffect(() => {
    if (!shopDomain) return
    setActiveShopifyShopDomain(shopDomain)
  }, [shopDomain])

  const warehousesQuery = useQuery({
    queryKey: ['pack-pick', 'warehouses'],
    queryFn: () => listWarehouses(token!),
    enabled: packPickEnabled && !!token,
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

  const ordersQuery = usePackPickOrders(
    token,
    view,
    packPickEnabled && !!selectedWarehouseId,
    shopDomain,
    selectedWarehouseId,
  )
  const viewCountsQuery = usePackPickViewCounts(
    token,
    packPickEnabled && !!selectedWarehouseId,
    shopDomain,
    selectedWarehouseId,
  )
  const driversQuery = usePackPickDrivers(
    token,
    packPickEnabled && (view === 'ready' || view === 'in-progress') && !!shopDomain,
  )
  const channelIntegrationsQuery = useQuery({
    queryKey: ['pack-pick', 'channel-integrations', token],
    queryFn: async () => {
      const rows = await listInventoryChannelIntegrations(token!)
      setChannelIntegrationsSessionCache(rows)
      return rows
    },
    enabled: packPickEnabled && !!token,
    initialData: () => getChannelIntegrationsSessionCache() ?? undefined,
    staleTime: 5 * 60_000,
  })
  const packPickChannelIntegrationId = useMemo(
    () =>
      resolveShopifyChannelIntegrationId(shopDomain, channelIntegrationsQuery.data ?? []),
    [shopDomain, channelIntegrationsQuery.data],
  )
  const fulfillmentSettingsQuery = useQuery({
    queryKey: ['pack-pick-fulfillment-settings', token, packPickChannelIntegrationId ?? ''],
    queryFn: () =>
      getFulfillmentAppSettings(token!, {
        channelIntegrationId: packPickChannelIntegrationId,
        force: true,
      }),
    enabled: packPickEnabled && !!token && !!packPickChannelIntegrationId,
    staleTime: 120_000,
  })
  const externalCarrierLabel = useMemo(
    () => deliveryCompanyDisplayName(fulfillmentSettingsQuery.data?.deliveryCompanyPartner),
    [fulfillmentSettingsQuery.data?.deliveryCompanyPartner],
  )

  useEffect(() => {
    if (!packPickEnabled || !token) return
    return onFulfillmentChanged(() => {
      void queryClient.invalidateQueries({
        queryKey: ['pack-pick-fulfillment-settings', token],
      })
    })
  }, [packPickEnabled, token, queryClient])

  const handlePrintPurchaseOrder = useCallback(
    (row: PackPickOrder) => {
      printPackPickPurchaseOrder(row, {
        fulfillmentSettings: fulfillmentSettingsQuery.data ?? null,
      })
    },
    [fulfillmentSettingsQuery.data],
  )

  const rows = flattenPackPickPages(ordersQuery.data)
  const showInitialSkeleton = ordersQuery.isPending
  const isRefreshing = ordersQuery.isFetching && !ordersQuery.isPending
  const canLoadMore = Boolean(ordersQuery.hasNextPage)

  useEffect(() => {
    setSelectedIds(new Set())
    setStatusFilter('all')
    setPage(0)
  }, [view])

  useEffect(() => {
    setPage(0)
  }, [searchQuery, periodFrom, periodTo, fulfillmentFilter, statusFilter, selectedWarehouseId])

  const statusFilterOptions = useMemo(() => packPickStatusFilterOptions(view), [view])

  const filteredRows = useMemo(
    () =>
      filterPackPickRows(rows, {
        searchQuery,
        periodFrom,
        periodTo,
        fulfillmentFilter,
        statusFilter,
      }),
    [rows, searchQuery, periodFrom, periodTo, fulfillmentFilter, statusFilter],
  )

  const totalFiltered = filteredRows.length
  const pageCount = Math.max(1, Math.ceil(totalFiltered / pageSize) || 0)
  const safePage = Math.min(page, pageCount - 1)

  const pagedRows = useMemo(() => {
    const start = safePage * pageSize
    return filteredRows.slice(start, start + pageSize)
  }, [filteredRows, safePage, pageSize])

  const selectableOnPageIds = useMemo(
    () => pagedRows.filter((r) => packPickRowSelectable(r, view, multiDeliveryModes)).map((r) => r.id),
    [pagedRows, view, multiDeliveryModes],
  )
  const allPageSelected =
    showSelectionColumn &&
    selectableOnPageIds.length > 0 &&
    selectableOnPageIds.every((id) => selectedIds.has(id))

  const displayRangeStart = totalFiltered === 0 ? 0 : safePage * pageSize + 1
  const displayRangeEnd =
    totalFiltered === 0 ? 0 : Math.min(totalFiltered, (safePage + 1) * pageSize)
  const displayCurrentOneBased = safePage + 1
  const selectedRows = useMemo(
    () => filteredRows.filter((r) => selectedIds.has(r.id)),
    [filteredRows, selectedIds],
  )
  const selectedCount = selectedRows.length

  const bulkReadyTargets = useMemo(
    () => selectedRows.filter((r) => packPickRowSelectable(r, view, multiDeliveryModes)),
    [selectedRows, view, multiDeliveryModes],
  )
  const bulkDriverDepartureTargets = useMemo(
    () => selectedRows.filter((r) => packPickRowEligibleForOutForDelivery(r, view)),
    [selectedRows, view],
  )
  const bulkCarrierDepartureTargets = useMemo(
    () => selectedRows.filter((r) => packPickRowEligibleForCarrierDeparture(r, view)),
    [selectedRows, view],
  )

  const bulkDeliveryButtonLabel = useMemo(() => {
    if (bulkReadyTargets.length === 1) {
      return readyDeliveryTriggerLabel(bulkReadyTargets[0]!, externalCarrierLabel)
    }
    if (bulkReadyTargets.length > 1) {
      return `Choisir un livreur (${bulkReadyTargets.length})`
    }
    return 'Choisir un livreur'
  }, [bulkReadyTargets, externalCarrierLabel])

  const bulkDeliveryButtonInternal = useMemo(() => {
    if (bulkReadyTargets.length !== 1) return true
    return bulkReadyTargets[0]!.fulfillmentType === 'LIVRAISON_INTERNE'
  }, [bulkReadyTargets])

  const printContext = useMemo(
    () => ({ fulfillmentSettings: fulfillmentSettingsQuery.data ?? null }),
    [fulfillmentSettingsQuery.data],
  )

  const toggleRowSelection = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const handleBulkPrint = useCallback(() => {
    if (selectedRows.length === 0) return
    printPackPickPurchaseOrders(selectedRows, printContext)
  }, [printContext, selectedRows])

  const handleBulkMarkPacked = useCallback(async () => {
    if (!token || selectedRows.length === 0) return
    setBulkBusy(true)
    setError(null)
    try {
      for (const row of selectedRows) {
        const updated = await markPackPickPacked(token, row.id)
        patchPackPickOrderInCache(queryClient, view, shopDomain, updated, selectedWarehouseId)
      }
      refreshPackPickSiblingViews(queryClient, view, shopDomain, selectedWarehouseId)
      setSelectedIds(new Set())
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Action groupée impossible.')
    } finally {
      setBulkBusy(false)
    }
  }, [queryClient, selectedRows, token, view, shopDomain, selectedWarehouseId])

  const bulkReadyDeliveryTargets = useCallback(
    () => bulkReadyTargets,
    [bulkReadyTargets],
  )

  const runBulkReadyDelivery = useCallback(
    async (
      runOne: (row: PackPickOrder) => Promise<PackPickOrder>,
      errorLabel: string,
    ) => {
      if (!token) return
      const targets = bulkReadyDeliveryTargets()
      if (targets.length === 0) return
      setBulkBusy(true)
      setError(null)
      let failures = 0
      try {
        for (const row of targets) {
          try {
            const updated = await runOne(row)
            patchPackPickOrderInCache(queryClient, view, shopDomain, updated, selectedWarehouseId)
          } catch {
            failures += 1
          }
        }
        if (failures > 0) {
          setError(
            `${failures} échec${failures > 1 ? 's' : ''} sur ${targets.length} commande${targets.length > 1 ? 's' : ''}.`,
          )
        }
        refreshPackPickSiblingViews(queryClient, view, shopDomain, selectedWarehouseId)
        setSelectedIds(new Set())
      } catch (e) {
        setError(e instanceof ApiError ? e.message : errorLabel)
      } finally {
        setBulkBusy(false)
      }
    },
    [bulkReadyDeliveryTargets, queryClient, token, view, shopDomain, selectedWarehouseId],
  )

  const handleBulkPickDriver = useCallback(
    (driverId: string, driverName: string) => {
      void runBulkReadyDelivery(async (row) => {
        if (row.fulfillmentType !== 'LIVRAISON_INTERNE') {
          await setPackPickDeliveryMode(token!, row.id, 'LIVRAISON_INTERNE')
        }
        return assignPackPickDriver(token!, row.id, driverName, driverId)
      }, 'Assignation groupée impossible.')
    },
    [runBulkReadyDelivery, token],
  )

  const handleBulkPickExternalCarrier = useCallback(() => {
    void runBulkReadyDelivery(
      (row) =>
        setPackPickDeliveryMode(token!, row.id, 'LIVRAISON_EXTERNE', {
          carrierName: externalCarrierLabel,
        }),
      'Passage transporteur groupé impossible.',
    )
  }, [externalCarrierLabel, runBulkReadyDelivery, token])

  const handleBulkOutForDelivery = useCallback(async () => {
    if (!token || bulkDriverDepartureTargets.length === 0) return
    const targets = bulkDriverDepartureTargets
    setBulkBusy(true)
    setError(null)
    let failures = 0
    try {
      for (const row of targets) {
        try {
          const updated = await markPackPickOutForDelivery(token, row.id)
          patchPackPickOrderInCache(queryClient, view, shopDomain, updated, selectedWarehouseId)
        } catch {
          failures += 1
        }
      }
      if (failures > 0) {
        setError(
          `${failures} échec${failures > 1 ? 's' : ''} sur ${targets.length} commande${targets.length > 1 ? 's' : ''}.`,
        )
      }
      refreshPackPickSiblingViews(queryClient, view, shopDomain, selectedWarehouseId)
      setSelectedIds(new Set())
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Sortie livreur groupée impossible.')
    } finally {
      setBulkBusy(false)
    }
  }, [
    bulkDriverDepartureTargets,
    queryClient,
    token,
    view,
    shopDomain,
    selectedWarehouseId,
  ])

  const handleBulkCarrierDeparture = useCallback(async () => {
    if (!token || bulkCarrierDepartureTargets.length === 0) return
    const targets = bulkCarrierDepartureTargets
    setBulkBusy(true)
    setError(null)
    let failures = 0
    try {
      for (const row of targets) {
        try {
          const carrier =
            row.carrierName?.trim() || externalCarrierLabel
          const updated = await handPackPickToCarrier(token, row.id, {
            carrierName: carrier,
            trackingNumber: row.trackingNumber?.trim() ?? '',
          })
          patchPackPickOrderInCache(queryClient, view, shopDomain, updated, selectedWarehouseId)
        } catch {
          failures += 1
        }
      }
      if (failures > 0) {
        setError(
          `${failures} échec${failures > 1 ? 's' : ''} sur ${targets.length} commande${targets.length > 1 ? 's' : ''}.`,
        )
      }
      refreshPackPickSiblingViews(queryClient, view, shopDomain, selectedWarehouseId)
      setSelectedIds(new Set())
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Sortie transporteur groupée impossible.')
    } finally {
      setBulkBusy(false)
    }
  }, [
    bulkCarrierDepartureTargets,
    externalCarrierLabel,
    queryClient,
    token,
    view,
    shopDomain,
    selectedWarehouseId,
  ])

  const runAction = useCallback(
    async (id: string, action: () => Promise<PackPickOrder>) => {
      if (!token) return
      setBusyIds((prev) => {
        const next = new Set(prev)
        next.add(id)
        return next
      })
      setError(null)
      try {
        const updated = await action()
        patchPackPickOrderInCache(queryClient, view, shopDomain, updated, selectedWarehouseId)
        refreshPackPickSiblingViews(queryClient, view, shopDomain, selectedWarehouseId)
      } catch (e) {
        setError(e instanceof ApiError ? e.message : 'Action impossible.')
      } finally {
        setBusyIds((prev) => {
          const next = new Set(prev)
          next.delete(id)
          return next
        })
      }
    },
    [queryClient, token, view, shopDomain, selectedWarehouseId],
  )

  const handlePrefetchView = useCallback(
    (v: PackPickView) => {
      if (!token || !packPickEnabled || !shopDomain) return
      void prefetchPackPickView(queryClient, token, v, shopDomain, selectedWarehouseId)
    },
    [packPickEnabled, queryClient, shopDomain, token, selectedWarehouseId],
  )

  useEffect(() => {
    if (!token || !packPickEnabled || !shopDomain) return
    for (const v of PACK_PICK_PIPELINE_VIEWS) {
      void prefetchPackPickView(queryClient, token, v, shopDomain, selectedWarehouseId)
    }
  }, [token, packPickEnabled, shopDomain, selectedWarehouseId, queryClient])

  const refetchOrders = ordersQuery.refetch
  const refetchPackPick = useCallback(() => {
    void refetchOrders()
    void queryClient.invalidateQueries({ queryKey: ['pack-pick', 'orders'] })
  }, [queryClient, refetchOrders])

  useLayoutEffect(() => {
    if (!packPickEnabled) {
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
              id="pack-pick-warehouse-filter"
              disabled={warehousesQuery.isLoading || warehouses.length === 0}
              className={packPickToolbarShopTriggerClass(
                warehousesQuery.isLoading || warehouses.length === 0,
              )}
              aria-label="Filtrer par entrepôt"
            >
              <span className="flex min-w-0 items-center gap-1.5 truncate">
                <Warehouse className="size-3.5 shrink-0 opacity-80" aria-hidden />
                {packPickWarehouseFilterTriggerLabel(selectedWarehouseId, warehouses)}
              </span>
              <ChevronDown className="size-3.5 shrink-0 opacity-70" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className={cn(
              'min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[300px]',
              PACK_PICK_TOOLBAR_MENU_CLASS,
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
              id="pack-pick-shop-domain"
              disabled={loadingStores || stores.length === 0}
              className={packPickToolbarShopTriggerClass(loadingStores || stores.length === 0)}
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
              PACK_PICK_TOOLBAR_MENU_CLASS,
            )}
          >
            <DropdownMenuRadioGroup
              value={shopDomain ?? ''}
              onValueChange={(v) => {
                setShopDomain(v)
                setActiveShopifyShopDomain(v)
                setPage(0)
                setSelectedIds(new Set())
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
          aria-label="Actualiser la file Pack & Pick"
          onClick={() => refetchPackPick()}
          disabled={ordersQuery.isFetching || !shopDomain}
        >
          <RefreshCw className={cn('size-4', ordersQuery.isFetching && 'animate-spin')} aria-hidden />
        </Button>
      </div>,
    )
    return () => setPageHeaderEnd(null)
  }, [
    packPickEnabled,
    loadingStores,
    stores,
    shopDomain,
    ordersQuery.isFetching,
    refetchPackPick,
    warehouseFilterId,
    selectedWarehouseId,
    warehousesQuery.data,
    warehousesQuery.isLoading,
  ])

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

  if (!packPickEnabled) {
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
                    Module Pack & Pick indisponible
                  </p>
                  <p className="mt-1 text-xs text-indigo-700/90 dark:text-indigo-200/90">
                    La préparation et l&apos;expédition hors fulfillment center ne sont pas activées pour cette
                    boutique.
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
          Sélectionnez une boutique pour afficher la file Pack &amp; Pick.
        </p>
      ) : null}

      {!shopDomain ? null : (
        <>
      <div
        className="flex w-full gap-1 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/80 p-1 dark:border-border dark:bg-muted/20 sm:gap-1.5"
        role="group"
        aria-label="Vues file Pack & Pick"
      >
        {PACK_PICK_VIEW_META.map((v) => {
          const count = viewCountsQuery.data?.[v.value]
          return (
            <button
              key={v.value}
              type="button"
              onClick={() => setView(v.value)}
              onMouseEnter={() => handlePrefetchView(v.value)}
              onFocus={() => handlePrefetchView(v.value)}
              className={packPickViewTabClass(view === v.value)}
              aria-pressed={view === v.value}
            >
              <span className="truncate">
                {v.tabLabel}
                <span className="tabular-nums">
                  {' '}
                  ({viewCountsQuery.isLoading ? '…' : count})
                </span>
              </span>
            </button>
          )
        })}
      </div>

      <Card className="rounded-lg border-0 bg-card shadow-sm ring-1 ring-black/[0.04] dark:ring-white/10">
        <CardHeader className="space-y-2 border-b border-slate-100 pb-2 dark:border-border/80">
          <div
            role="toolbar"
            aria-label="Pack & Pick — filtres et actions"
            className="grid gap-2"
          >
            <div
              className="flex w-full min-w-0 flex-wrap items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/70 p-1.5 dark:border-border dark:bg-muted/20"
              role="group"
              aria-label="Filtres et recherche"
            >
              <div className="relative h-9 w-[min(100%,216px)] shrink-0 sm:w-[min(100%,238px)]">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 size-[15px] -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                  strokeWidth={2.25}
                />
                <Input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value)
                    setSelectedIds(new Set())
                  }}
                  placeholder="Rechercher nº, client, téléphone, produit…"
                  autoComplete="off"
                  aria-label="Filtrer les commandes Pack & Pick"
                  className={cn(
                    'h-9 border-[#E5E7EB] bg-white py-0 pl-9 pr-2.5 text-sm leading-9 shadow-xs dark:border-border dark:bg-card',
                    'placeholder:text-muted-foreground/80',
                  )}
                />
              </div>
              <CodPeriodRangePicker
                periodFrom={periodFrom}
                periodTo={periodTo}
                onApply={(from, to) => {
                  setPeriodFrom(from)
                  setPeriodTo(to)
                  setSelectedIds(new Set())
                }}
                ariaSummaryPrefix="Plage de dates commande"
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className={packPickToolbarFilterPillClass(fulfillmentFilter !== 'all')}
                    aria-label="Filtrer par type de livraison"
                  >
                    <Truck
                      className="size-3.5 shrink-0 text-[#1F2937] opacity-90 dark:text-primary"
                      aria-hidden
                    />
                    <span className="max-w-[min(148px,calc(100vw-12rem))] truncate">
                      {packPickFulfillmentFilterTriggerLabel(fulfillmentFilter)}
                    </span>
                    <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="start"
                  className={cn('w-[min(calc(100vw-2rem),260px)]', PACK_PICK_TOOLBAR_MENU_CLASS)}
                >
                  <DropdownMenuRadioGroup
                    value={fulfillmentFilter}
                    onValueChange={(v) => {
                      setFulfillmentFilter(v as PackPickFulfillmentFilter)
                      setSelectedIds(new Set())
                    }}
                  >
                    {FULFILLMENT_FILTER_VALUES.map((value) => (
                      <DropdownMenuRadioItem
                        key={value}
                        value={value}
                        className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                      >
                        {packPickFulfillmentFilterTriggerLabel(value)}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              {statusFilterOptions.length > 0 ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className={packPickToolbarFilterPillClass(statusFilter !== 'all')}
                      aria-label="Filtrer par statut colis"
                    >
                      <ListFilter
                        className="size-3.5 shrink-0 text-[#1F2937] opacity-90 dark:text-primary"
                        aria-hidden
                      />
                      <span className="max-w-[min(132px,calc(100vw-12rem))] truncate">
                        {packPickStatusFilterTriggerLabel(view, statusFilter)}
                      </span>
                      <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="start"
                    className={cn('w-[min(calc(100vw-2rem),260px)]', PACK_PICK_TOOLBAR_MENU_CLASS)}
                  >
                    <DropdownMenuRadioGroup
                      value={statusFilter}
                      onValueChange={(v) => {
                        setStatusFilter(v as PackPickStatusFilter)
                        setSelectedIds(new Set())
                      }}
                    >
                      {statusFilterOptions.map((opt) => (
                        <DropdownMenuRadioItem
                          key={opt.value}
                          value={opt.value}
                          className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                        >
                          {opt.label}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
              {bulkPackActions || bulkDriverActions || bulkOutForDeliveryActions ? (
                <>
                  {selectedCount > 0 ? (
                    <p className="ml-auto text-sm text-muted-foreground">
                      <span className="font-medium text-foreground">{selectedCount}</span> sélectionnée
                      {selectedCount > 1 ? 's' : ''}
                    </p>
                  ) : (
                    <span className="ml-auto" aria-hidden />
                  )}
                  {bulkPackActions ? (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-9 gap-1.5"
                        disabled={bulkBusy || selectedCount === 0}
                        onClick={handleBulkPrint}
                      >
                        <FileText className="size-4 shrink-0" aria-hidden />
                        Imprimer
                        {selectedCount > 0 ? ` (${selectedCount})` : ''}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className="h-9 gap-1.5"
                        disabled={bulkBusy || selectedCount === 0}
                        onClick={() => void handleBulkMarkPacked()}
                      >
                        {bulkBusy ? (
                          <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
                        ) : (
                          <PackageOpen className="size-4 shrink-0" aria-hidden />
                        )}
                        {bulkBusy ? '…' : 'Emballer'}
                        {selectedCount > 0 && !bulkBusy ? ` (${selectedCount})` : ''}
                      </Button>
                    </div>
                  ) : null}
                  {bulkDriverActions ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-9 min-w-[148px] justify-between gap-1.5"
                          disabled={
                            bulkBusy ||
                            bulkReadyTargets.length === 0 ||
                            driversQuery.isLoading
                          }
                        >
                          {bulkBusy || driversQuery.isLoading ? (
                            <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
                          ) : bulkDeliveryButtonInternal ? (
                            <UserRound className="size-4 shrink-0" aria-hidden />
                          ) : (
                            <Truck className="size-4 shrink-0" aria-hidden />
                          )}
                          <span className="truncate">{bulkDeliveryButtonLabel}</span>
                          <ChevronDown className="size-4 shrink-0 opacity-60" aria-hidden />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        className={cn('min-w-56', PACK_PICK_TOOLBAR_MENU_CLASS)}
                      >
                        <DropdownMenuLabel className="text-[10px] font-normal uppercase tracking-wide text-muted-foreground">
                          Livreurs
                        </DropdownMenuLabel>
                        {(driversQuery.data?.length ?? 0) === 0 ? (
                          <DropdownMenuItem disabled>Aucun livreur configuré</DropdownMenuItem>
                        ) : (
                          driversQuery.data!.map((driver) => {
                            const name = packPickDriverDisplayName(driver)
                            return (
                              <DropdownMenuItem
                                key={driver.id}
                                className="gap-2"
                                onSelect={() => handleBulkPickDriver(driver.id, name)}
                              >
                                <UserRound className="size-4 shrink-0 opacity-70" aria-hidden />
                                <span className="flex-1 truncate">{name}</span>
                              </DropdownMenuItem>
                            )
                          })
                        )}
                        {multiDeliveryModes ? (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuLabel className="text-[10px] font-normal uppercase tracking-wide text-muted-foreground">
                              Transporteur
                            </DropdownMenuLabel>
                            <DropdownMenuItem
                              className="gap-2"
                              onSelect={() => handleBulkPickExternalCarrier()}
                            >
                              <Truck className="size-4 shrink-0 opacity-70" aria-hidden />
                              <span className="flex-1 truncate">{externalCarrierLabel}</span>
                            </DropdownMenuItem>
                          </>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                  {bulkOutForDeliveryActions ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        className="h-9 gap-1.5"
                        disabled={bulkBusy || bulkDriverDepartureTargets.length === 0}
                        onClick={() => void handleBulkOutForDelivery()}
                      >
                        {bulkBusy ? (
                          <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
                        ) : (
                          <Truck className="size-4 shrink-0" aria-hidden />
                        )}
                        Sortie livreur
                        {bulkDriverDepartureTargets.length > 0 && !bulkBusy
                          ? ` (${bulkDriverDepartureTargets.length})`
                          : ''}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-9 gap-1.5"
                        disabled={bulkBusy || bulkCarrierDepartureTargets.length === 0}
                        onClick={() => void handleBulkCarrierDeparture()}
                      >
                        {bulkBusy ? (
                          <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
                        ) : (
                          <Truck className="size-4 shrink-0" aria-hidden />
                        )}
                        Sortie transporteur
                        {bulkCarrierDepartureTargets.length > 0 && !bulkBusy
                          ? ` (${bulkCarrierDepartureTargets.length})`
                          : ''}
                      </Button>
                    </>
                  ) : null}
                </>
              ) : null}
            </div>
          </div>
        </CardHeader>
        <CardContent className="px-3 py-4 sm:px-4">
          {ordersQuery.isError && !error ? (
                <p className="mb-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {ordersQuery.error instanceof ApiError
                    ? ordersQuery.error.message
                    : 'Chargement Pack & Pick impossible.'}
                </p>
          ) : null}
          {error ? (
            <p className="mb-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          ) : null}

          {showInitialSkeleton ? (
                <div className="rounded-xl border border-[#E5E7EB] p-4 dark:border-border">
                  <SkeletonText lines={5} />
                </div>
              ) : rows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#FAFAFA]/80 px-4 py-10 text-center dark:border-border dark:bg-muted/20">
                  <Truck className="mx-auto mb-3 size-8 text-muted-foreground" aria-hidden />
                  <p className="text-sm font-medium">Aucune commande dans cette vue.</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Les commandes confirmées non-FC apparaîtront automatiquement ici.
                  </p>
                </div>
              ) : filteredRows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#FAFAFA]/80 px-4 py-10 text-center dark:border-border dark:bg-muted/20">
                  <Search className="mx-auto mb-3 size-8 text-muted-foreground" aria-hidden />
                  <p className="text-sm font-medium">Aucun résultat pour ces filtres.</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Modifiez la recherche, la période ou les filtres.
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
              <Table>
                    <TableHeader>
                      <TableRow>
                        {showSelectionColumn ? (
                          <TableHead className="w-10 px-2 text-center">
                            <input
                              type="checkbox"
                              aria-label="Sélectionner toutes les commandes éligibles de cette page"
                              className="size-4 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937] disabled:cursor-not-allowed disabled:opacity-50"
                              checked={allPageSelected}
                              disabled={bulkBusy || busyIds.size > 0 || selectableOnPageIds.length === 0}
                              onChange={(e) => {
                                const checked = e.currentTarget.checked
                                setSelectedIds((prev) => {
                                  const next = new Set(prev)
                                  if (checked) {
                                    for (const id of selectableOnPageIds) next.add(id)
                                  } else {
                                    for (const id of selectableOnPageIds) next.delete(id)
                                  }
                                  return next
                                })
                              }}
                            />
                          </TableHead>
                        ) : null}
                        <TableHead>Commande</TableHead>
                        <TableHead>Client</TableHead>
                        <TableHead>Produit</TableHead>
                        <TableHead>Adresse</TableHead>
                        <TableHead>Statut</TableHead>
                        <TableHead>Détails</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pagedRows.map((row) => (
                        <PackPickOrderRow
                          key={row.id}
                          row={row}
                          view={view}
                          busy={busyIds.has(row.id)}
                          bulkBusy={bulkBusy}
                          selectionColumnVisible={showSelectionColumn}
                          selectionEnabled={packPickRowSelectable(row, view, multiDeliveryModes)}
                          selected={selectedIds.has(row.id)}
                          onToggleSelect={toggleRowSelection}
                          drivers={driversQuery.data ?? []}
                          driversLoading={driversQuery.isLoading}
                          onPrint={handlePrintPurchaseOrder}
                          onMarkPacked={(id) => runAction(id, () => markPackPickPacked(token!, id))}
                          multiDeliveryModes={multiDeliveryModes}
                          externalCarrierLabel={externalCarrierLabel}
                          onPickDriver={(id, name, driverId) =>
                            runAction(id, async () => {
                              const current = rows.find((r) => r.id === id)
                              if (current?.fulfillmentType !== 'LIVRAISON_INTERNE') {
                                await setPackPickDeliveryMode(token!, id, 'LIVRAISON_INTERNE')
                              }
                              return assignPackPickDriver(token!, id, name, driverId)
                            })
                          }
                          onPickExternalCarrier={(id, carrierLabel) =>
                            runAction(id, () =>
                              setPackPickDeliveryMode(token!, id, 'LIVRAISON_EXTERNE', {
                                carrierName: carrierLabel,
                              }),
                            )
                          }
                          onAssignDriver={(id, name, driverId) =>
                            runAction(id, () => assignPackPickDriver(token!, id, name, driverId))
                          }
                          onHandToCarrier={(id, payload) =>
                            runAction(id, () => handPackPickToCarrier(token!, id, payload))
                          }
                          onOutForDelivery={(id) =>
                            runAction(id, () => markPackPickOutForDelivery(token!, id))
                          }
                          onShowDetails={setDetailsOrder}
                        />
                      ))}
                    </TableBody>
              </Table>
            </div>
            {canLoadMore ? (
              <div className="mt-4 flex justify-center">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={ordersQuery.isFetchingNextPage || bulkBusy}
                  onClick={() => void ordersQuery.fetchNextPage()}
                >
                  {ordersQuery.isFetchingNextPage ? 'Chargement…' : 'Charger plus'}
                </Button>
              </div>
            ) : null}
            <div className="mt-4 flex min-w-0 flex-col gap-3 border-t border-border/70 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4">
              <p className="min-w-0 text-xs tabular-nums text-muted-foreground sm:min-h-[2rem] sm:max-w-[min(100%,28rem)]">
                {totalFiltered === 0
                  ? '—'
                  : `Affichage ${displayRangeStart}–${displayRangeEnd} sur ${totalFiltered} commande${totalFiltered > 1 ? 's' : ''}${canLoadMore ? ' (filtre local, plus de résultats serveur)' : ''}`}
              </p>
              <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="whitespace-nowrap">Par page</span>
                  <select
                    value={pageSize}
                    aria-label="Nombre de commandes par page"
                    onChange={(e) => {
                      const n = normalizePackPickPageSize(Number(e.target.value), 25)
                      setPageSize(n)
                      setPage(0)
                      persistPackPickPagePrefs({ pageSize: n })
                    }}
                    className={cn(
                      'h-8 rounded-lg border border-input bg-background px-2 py-1 text-xs font-medium text-foreground shadow-xs outline-none',
                      'focus-visible:ring-2 focus-visible:ring-ring/40',
                    )}
                  >
                    {PACK_PICK_PAGE_SIZE_OPTIONS.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
                <nav
                  className="flex max-w-full flex-wrap items-center gap-1 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:pb-0"
                  aria-label={`Pagination, page ${displayCurrentOneBased} sur ${pageCount}`}
                >
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-2"
                    disabled={safePage <= 0 || bulkBusy}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    aria-label="Page précédente"
                  >
                    <ChevronLeft className="size-4" aria-hidden />
                  </Button>
                  {packPickVisiblePageItems(pageCount, safePage).map((item, idx) =>
                    item === 'ellipsis' ? (
                      <span
                        key={`ellipsis-${idx}`}
                        className="flex h-8 min-w-8 select-none items-center justify-center px-1 font-medium leading-none tracking-[0.2em] text-muted-foreground"
                        aria-hidden
                      >
                        ···
                      </span>
                    ) : (
                      <Button
                        key={item}
                        type="button"
                        variant={item === displayCurrentOneBased ? 'default' : 'outline'}
                        size="sm"
                        className="h-8 min-w-8 px-2"
                        disabled={bulkBusy}
                        onClick={() => setPage(item - 1)}
                        aria-label={`Page ${item}`}
                        aria-current={item === displayCurrentOneBased ? 'page' : undefined}
                      >
                        {item}
                      </Button>
                    ),
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-2"
                    disabled={safePage >= pageCount - 1 || bulkBusy}
                    onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                    aria-label="Page suivante"
                  >
                    <ChevronRight className="size-4" aria-hidden />
                  </Button>
                </nav>
              </div>
            </div>
            </>
          )}
        </CardContent>
      </Card>
        </>
      )}

      {shopDomain ? (
        <PackPickOrderDetailsDialog
          open={detailsOrder != null}
          onOpenChange={(open) => {
            if (!open) setDetailsOrder(null)
          }}
          order={detailsOrder}
          fulfillmentSettings={fulfillmentSettingsQuery.data ?? null}
          onPrint={handlePrintPurchaseOrder}
        />
      ) : null}
    </div>
  )
}
