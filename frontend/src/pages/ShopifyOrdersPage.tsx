import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Download,
  Factory,
  FileSpreadsheet,
  FileText,
  Info,
  ListFilter,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useOutletContext, useSearchParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import type { AppLayoutOutletContext } from '@/components/layout/AppLayout'
import { CodOrderDetailsDialog } from '@/components/cod-order-details-dialog'
import { CodPeriodRangePicker } from '@/components/cod-period-range-picker'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { StoreConnectionCallout } from '@/components/ui/store-connection-callout'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ErpPageLoadingCard, PageLogoLoader } from '@/components/shared/after-lead-loading'
import { SkeletonTable } from '@/components/ui/Skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Dialog as DialogPrimitive } from 'radix-ui'
import {
  getActiveShopifyShopDomain,
  setActiveShopifyShopDomain,
} from '@/lib/active-shopify-shop'
import { ApiError } from '@/lib/api'
import { setCustomerBlacklist } from '@/lib/crm-api'
import { orderDialablePhone, phonesMatchForBlacklist } from '@/lib/shopify-api'
import {
  getStoredShopifyOrdersPageSize,
  persistShopifyOrdersPagePrefs,
  SHOPIFY_ORDERS_PAGE_SIZE_OPTIONS,
  normalizeShopifyOrdersPageSize,
  type ShopifyOrdersPageSize,
} from '@/lib/shopify-orders-page-prefs'
import {
  getShopifyOrdersFirstPageCache,
  setShopifyOrdersFirstPageCache,
} from '@/lib/shopify-orders-session-cache'
import { getShopifyStoresSessionCache, setShopifyStoresSessionCache } from '@/lib/shopify-stores-session-cache'
import {
  deleteManualCodOrder,
  customerLabel,
  listCodConfirmations,
  listShopifyOrders,
  type CodOrderConfirmation,
  type ListShopifyOrdersParams,
  type ShopifyOrder,
  type ShopifyOrdersResponse,
  type ShopifyStore,
  listShopifyStores,
  markFcOrderShipped,
} from '@/lib/shopify-api'
import { createdAtRangeForApi } from '@/lib/shopify-created-at-range'
import {
  buildShopifyOrdersDoublonTableRows,
  computeShopifyOrdersDoublonFlags,
  type ShopifyOrdersTableRow,
} from '@/lib/shopify-orders-doublon'
import {
  SHOPIFY_ORDERS_COLUMN_META,
  type ShopifyOrdersColumnId,
  useShopifyOrdersTableColumnLayout,
} from '@/lib/shopify-orders-table-column-layout'
import {
  academySuccessBadge,
  academySuccessBgSoft,
  academySuccessBorderStrong,
} from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

const df = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'short',
  timeStyle: 'short',
})

const ORDERS_TOOLBAR_LABEL = 'Commandes Shopify — boutique, filtres et actions'

const ORDERS_TOOLBAR_MENU_CONTENT_CLASS =
  'max-h-[min(420px,calc(100vh-8rem))] overflow-y-auto rounded-xl border border-slate-200/80 bg-white/95 p-1.5 shadow-xl backdrop-blur-sm dark:border-border dark:bg-card/95'

type ExportRow = Record<string, string | number>

function toCsvCell(v: string | number): string {
  const s = String(v ?? '')
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

function downloadTextFile(filename: string, mime: string, content: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function exportRowsCsv(rows: ExportRow[], filename: string) {
  if (rows.length === 0) return
  const headers = Object.keys(rows[0]!)
  const body = rows.map((r) => headers.map((h) => toCsvCell(r[h] ?? '')).join(',')).join('\n')
  downloadTextFile(filename, 'text/csv;charset=utf-8', `\uFEFF${headers.join(',')}\n${body}\n`)
}

async function exportRowsXlsx(rows: ExportRow[], filename: string) {
  if (rows.length === 0) return
  const XLSX = await import('xlsx')
  const ws = XLSX.utils.json_to_sheet(rows)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Commandes')
  XLSX.writeFile(wb, filename)
}

async function exportRowsPdf(rows: ExportRow[], filename: string, title: string) {
  if (rows.length === 0) return
  const jsPDF = (await import('jspdf')).default
  const autoTable = (await import('jspdf-autotable')).default
  const headers = Object.keys(rows[0]!)
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  doc.setFontSize(12)
  doc.text(title, 40, 36)
  autoTable(doc, {
    startY: 48,
    head: [headers],
    body: rows.map((r) => headers.map((h) => String(r[h] ?? ''))),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [58, 82, 38] },
  })
  doc.save(filename)
}

function ordersToolbarFilterPillClass(active: boolean): string {
  return cn(
    'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-left text-sm font-medium leading-none shadow-xs outline-none transition-all duration-200',
    'border-[#E5E7EB] bg-white text-[#1F2937] hover:border-[#1F2937]/25 hover:shadow-sm',
    'focus-visible:border-[#1F2937]/35 focus-visible:ring-2 focus-visible:ring-[#1F2937]/20',
    'dark:border-border dark:bg-card dark:text-foreground dark:hover:border-primary/30',
    active && 'border-[#1F2937]/30 bg-[#1F2937]/[0.06]',
  )
}

const SHOPIFY_ORDERS_SHOP_NONE = '__shopify_orders_shop_none__'

function shopOrdersToolbarShopTriggerClass(disabled: boolean): string {
  return cn(
    'inline-flex h-9 min-w-[180px] max-w-[260px] items-center justify-between gap-1.5 rounded-lg border px-2.5 text-left text-sm font-medium leading-none shadow-xs outline-none transition-all duration-200',
    'border-[#E5E7EB] bg-white text-[#1F2937] hover:border-[#1F2937]/25 hover:shadow-sm',
    'focus-visible:border-[#1F2937]/35 focus-visible:ring-2 focus-visible:ring-[#1F2937]/20',
    'dark:border-border dark:bg-card dark:text-foreground dark:hover:border-primary/30',
    disabled && 'pointer-events-none opacity-50',
  )
}

function shopOrdersShopDisplayLabel(domain: string | null, list: ShopifyStore[]): string {
  if (!domain) return 'Choisir…'
  const row = list.find((s) => s.shopDomain === domain)
  if (!row) return 'Choisir…'
  return row.storeName?.trim() || row.shopDomain.split('.')[0]
}

function financialBadgeClass(status: string | null) {
  if (!status) return 'bg-slate-100 text-slate-700 dark:bg-muted dark:text-muted-foreground'
  const s = status.toLowerCase()
  if (s === 'paid') return academySuccessBgSoft
  if (s === 'pending' || s === 'authorized')
    return 'bg-amber-100 text-amber-950 dark:bg-amber-950/35 dark:text-amber-100'
  if (s === 'refunded' || s === 'voided')
    return 'bg-slate-200 text-slate-800 dark:bg-muted dark:text-foreground'
  return 'bg-slate-100 text-slate-800 dark:bg-muted dark:text-foreground'
}

const fulfillmentFulfilledClass = academySuccessBadge

type OrdersFinancialFilter =
  | 'all'
  | 'pending'
  | 'authorized'
  | 'paid'
  | 'partially_paid'
  | 'refunded'
  | 'voided'
  | 'unpaid'

const ORDERS_FINANCIAL_OPTIONS: Array<{ value: OrdersFinancialFilter; label: string }> = [
  { value: 'all', label: 'Tous les paiements' },
  { value: 'pending', label: 'En attente' },
  { value: 'authorized', label: 'Autorisé' },
  { value: 'paid', label: 'Payé' },
  { value: 'partially_paid', label: 'Partiellement payé' },
  { value: 'refunded', label: 'Remboursé' },
  { value: 'voided', label: 'Annulé (void)' },
  { value: 'unpaid', label: 'Impayé' },
]

function ordersFinancialTriggerLabel(value: OrdersFinancialFilter): string {
  if (value === 'all') return 'Paiement'
  return ORDERS_FINANCIAL_OPTIONS.find((o) => o.value === value)?.label ?? value
}

type OrdersStatusFilter = 'all' | 'open' | 'closed' | 'cancelled'

const ORDERS_STATUS_OPTIONS: Array<{ value: OrdersStatusFilter; label: string }> = [
  { value: 'all', label: 'Statut Tous' },
  { value: 'open', label: 'Ouvertes' },
  { value: 'closed', label: 'Clôturées' },
  { value: 'cancelled', label: 'Annulées' },
]

function ordersStatusTriggerLabel(value: OrdersStatusFilter): string {
  if (value === 'all') return 'Statut Tous'
  return ORDERS_STATUS_OPTIONS.find((o) => o.value === value)?.label ?? value
}

type OrdersFulfillmentConfigFilter = 'all' | 'FULFILLMENT_CENTER' | 'LIVRAISON_INTERNE' | 'LIVRAISON_EXTERNE'

const ORDERS_FULFILLMENT_CONFIG_OPTIONS: Array<{ value: OrdersFulfillmentConfigFilter; label: string }> = [
  { value: 'all', label: 'Tous les modes' },
  { value: 'FULFILLMENT_CENTER', label: 'Fulfillment Center' },
  { value: 'LIVRAISON_INTERNE', label: 'Livraison interne' },
  { value: 'LIVRAISON_EXTERNE', label: 'Livraison externe' },
]

function parseOrdersFulfillmentParam(raw: string | null): OrdersFulfillmentConfigFilter {
  if (raw === 'FULFILLMENT_CENTER' || raw === 'LIVRAISON_INTERNE' || raw === 'LIVRAISON_EXTERNE') return raw
  return 'all'
}

function ordersFulfillmentConfigTriggerLabel(value: OrdersFulfillmentConfigFilter): string {
  if (value === 'all') return 'Logistique'
  return ORDERS_FULFILLMENT_CONFIG_OPTIONS.find((o) => o.value === value)?.label ?? 'Logistique'
}

function fulfillmentConfigBadge(order: ShopifyOrder): { label: string; className: string } | null {
  const t = order.fulfillmentConfigType
  if (!t) return null
  if (t === 'FULFILLMENT_CENTER') {
    return {
      label: '🏭 FC',
      className:
        'border-slate-300/80 bg-slate-100 text-slate-800 dark:border-slate-600/60 dark:bg-slate-800/50 dark:text-slate-100',
    }
  }
  if (t === 'LIVRAISON_INTERNE') {
    return {
      label: '🛵 Interne',
      className: academySuccessBorderStrong,
    }
  }
  return {
    label: '🚚 Externe',
    className:
      'border-orange-300/80 bg-orange-50 text-orange-900 dark:border-orange-700/50 dark:bg-orange-950/35 dark:text-orange-100',
  }
}

const ORDERS_SKELETON_KIND: Record<
  ShopifyOrdersColumnId,
  'short' | 'medium' | 'long' | 'badge' | 'icon' | 'money' | 'date'
> = {
  order: 'short',
  client: 'long',
  source: 'short',
  financial: 'badge',
  fulfillment: 'short',
  total: 'money',
  qty: 'short',
  created: 'date',
  admin: 'icon',
}

function isShopifyOrdersColumnId(raw: string): raw is ShopifyOrdersColumnId {
  return raw in SHOPIFY_ORDERS_COLUMN_META
}

function ordersColumnTextAlign(colId: ShopifyOrdersColumnId): 'left' | 'right' {
  switch (colId) {
    case 'total':
    case 'qty':
    case 'created':
    case 'admin':
      return 'right'
    default:
      return 'left'
  }
}

function orderLineItemsTotalQty(order: ShopifyOrder): number {
  if (!order.line_items?.length) return 0
  return order.line_items.reduce((sum, li) => sum + (Number(li.quantity) || 0), 0)
}

function orderMatchesOrdersSearch(order: ShopifyOrder, query: string): boolean {
  const raw = query.trim().toLowerCase()
  if (!raw) return true
  const tokens = raw.split(/\s+/).filter(Boolean)
  const chunks: string[] = [
    order.name,
    String(order.id),
    customerLabel(order),
    order.email ?? '',
    order.financial_status ?? '',
    order.fulfillment_status ?? '',
    order.total_price ?? '',
    order.currency ?? '',
    order.manual_source_label ?? '',
    String(orderLineItemsTotalQty(order)),
  ]
  for (const li of order.line_items ?? []) {
    if (li.title) chunks.push(li.title)
  }
  const hay = chunks.join('\n').toLowerCase()
  return tokens.every((t) => hay.includes(t))
}

function formatOrderTotalShopify(o: ShopifyOrder): string {
  const n = Number.parseFloat(o.total_price)
  if (Number.isNaN(n)) return `${o.total_price} ${o.currency}`
  try {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: o.currency || 'TND',
    }).format(n)
  } catch {
    return `${o.total_price} ${o.currency}`
  }
}

function orderToExportRow(order: ShopifyOrder): ExportRow {
  return {
    Commande: order.name,
    Client: customerLabel(order),
    Source: order.manual_source_label?.trim() || 'Shopify',
    Paiement: order.financial_status ?? '—',
    Livraison: order.fulfillment_status ?? '—',
    Total: `${order.total_price} ${order.currency}`,
    Qté: orderLineItemsTotalQty(order),
    Créée: df.format(new Date(order.created_at)),
  }
}

const DRAG_MIME = 'application/x-shopify-orders-column'

/** Pagination par curseurs Shopify : pas de total global — page 1 + page courante (+ ellipse). */
function visibleShopifyCursorPages(
  currentZeroBased: number,
): Array<number | 'ellipsis'> {
  const cur = currentZeroBased + 1
  if (cur <= 7) {
    return Array.from({ length: cur }, (_, i) => i + 1)
  }
  return [1, 'ellipsis', cur - 2, cur - 1, cur]
}

export function ShopifyOrdersPage() {
  const { token, user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const fulfillmentTypeParam = searchParams.get('fulfillment_type')
  const fulfillmentConfigFilter = useMemo(
    () => parseOrdersFulfillmentParam(fulfillmentTypeParam),
    [fulfillmentTypeParam],
  )
  const setFulfillmentConfigFilter = useCallback(
    (v: OrdersFulfillmentConfigFilter) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (v === 'all') next.delete('fulfillment_type')
          else next.set('fulfillment_type', v)
          return next
        },
        { replace: true },
      )
      setCursorStack([])
      setPageCursor(null)
      setOrdersPageSegmentLengths([])
    },
    [setSearchParams],
  )
  const { setPageHeaderEnd } = useOutletContext<AppLayoutOutletContext>()
  const queryClient = useQueryClient()
  const {
    order: columnOrder,
    visibleColumnOrder,
    widthOf,
    moveColumn,
    beginResize,
    clearColumnWidth,
    setColumnHidden,
    resetLayout,
    isCustomLayout,
    skeletonColumnWidths,
  } = useShopifyOrdersTableColumnLayout()
  const [draggingColumnId, setDraggingColumnId] = useState<ShopifyOrdersColumnId | null>(null)
  const [dragOverColumnId, setDragOverColumnId] = useState<ShopifyOrdersColumnId | null>(null)

  const [stores, setStores] = useState<ShopifyStore[]>([])
  const [selectedShopDomain, setSelectedShopDomain] = useState<string | null>(
    getActiveShopifyShopDomain(),
  )
  const [ordersPayload, setOrdersPayload] = useState<ShopifyOrdersResponse | null>(null)
  const [loadingStores, setLoadingStores] = useState(true)
  const [loadingOrders, setLoadingOrders] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fcShipBusyUniversalId, setFcShipBusyUniversalId] = useState<string | null>(null)
  const [cursorStack, setCursorStack] = useState<(string | null)[]>([])
  const [pageCursor, setPageCursor] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [periodFrom, setPeriodFrom] = useState('')
  const [periodTo, setPeriodTo] = useState('')
  const [orderStatusFilter, setOrderStatusFilter] = useState<OrdersStatusFilter>('all')
  const [financialFilter, setFinancialFilter] = useState<OrdersFinancialFilter>('all')
  const [pageSize, setPageSize] = useState<ShopifyOrdersPageSize>(() =>
    getStoredShopifyOrdersPageSize(20),
  )
  /** Longueur de chaque page déjà parcourue (pour libellé « Affichage a–b »). */
  const [ordersPageSegmentLengths, setOrdersPageSegmentLengths] = useState<number[]>([])
  const [selectedRowIds, setSelectedRowIds] = useState<Set<number>>(new Set())

  const [orderDetailsModalOrder, setOrderDetailsModalOrder] = useState<ShopifyOrder | null>(null)
  const [orderDetailsModalConf, setOrderDetailsModalConf] = useState<
    CodOrderConfirmation | undefined
  >(undefined)
  const [blacklistBusy, setBlacklistBusy] = useState(false)
  const [deleteConfirmOrder, setDeleteConfirmOrder] = useState<ShopifyOrder | null>(null)



  useLayoutEffect(() => {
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
                id="shopify-orders-shop-domain"
                disabled={loadingStores || stores.length === 0}
                className={shopOrdersToolbarShopTriggerClass(loadingStores || stores.length === 0)}
                aria-label="Choisir la boutique Shopify"
              >
                <span className="min-w-0 truncate">
                  {shopOrdersShopDisplayLabel(selectedShopDomain, stores)}
                </span>
                <ChevronDown className="size-3.5 shrink-0 opacity-70" aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className={cn(
                'min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[300px]',
                ORDERS_TOOLBAR_MENU_CONTENT_CLASS,
              )}
            >
              <DropdownMenuRadioGroup
                value={selectedShopDomain ?? SHOPIFY_ORDERS_SHOP_NONE}
                onValueChange={(v) => {
                  const next = v === SHOPIFY_ORDERS_SHOP_NONE ? null : v
                  setCursorStack([])
                  setPageCursor(null)
                  setOrdersPageSegmentLengths([])
                  setSelectedShopDomain(next)
                  setActiveShopifyShopDomain(next)
                }}
              >
                <DropdownMenuRadioItem
                  value={SHOPIFY_ORDERS_SHOP_NONE}
                  className="mb-1 rounded-lg border border-transparent px-2 py-2 transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                >
                  Choisir…
                </DropdownMenuRadioItem>
                {stores.map((s) => (
                  <DropdownMenuRadioItem
                    key={s.id}
                    value={s.shopDomain}
                    className="mb-1 rounded-lg border border-transparent px-2 py-2 transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                  >
                    {s.storeName?.trim() || s.shopDomain.split('.')[0]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
        </DropdownMenu>
      </div>,
    )
    return () => setPageHeaderEnd(null)
  }, [
    setPageHeaderEnd,
    loadingOrders,
    loadingStores,
    selectedShopDomain,
    stores,
  ])

  const cursorStackRef = useRef(cursorStack)
  cursorStackRef.current = cursorStack

  const loadStores = useCallback(async (force = false) => {
    if (!token) return
    if (!force) {
      const hit = getShopifyStoresSessionCache()
      if (hit) {
        setStores(hit)
        if (!selectedShopDomain && hit.length === 1) {
          setSelectedShopDomain(hit[0].shopDomain)
          setActiveShopifyShopDomain(hit[0].shopDomain)
        } else if (
          selectedShopDomain &&
          !hit.some((s) => s.shopDomain === selectedShopDomain)
        ) {
          setSelectedShopDomain(null)
          setActiveShopifyShopDomain(null)
        }
        setLoadingStores(false)
        return
      }
    }
    setLoadingStores(true)
    try {
      const rows = await listShopifyStores(token)
      setShopifyStoresSessionCache(rows)
      setStores(rows)
      if (!selectedShopDomain && rows.length === 1) {
        setSelectedShopDomain(rows[0].shopDomain)
        setActiveShopifyShopDomain(rows[0].shopDomain)
      } else if (
        selectedShopDomain &&
        !rows.some((s) => s.shopDomain === selectedShopDomain)
      ) {
        setSelectedShopDomain(null)
        setActiveShopifyShopDomain(null)
      }
    } catch (e) {
      setStores([])
      setError(
        e instanceof ApiError
          ? e.message
          : 'Impossible de charger les boutiques connectées.',
      )
    } finally {
      setLoadingStores(false)
    }
  }, [token, selectedShopDomain])

  const loadOrders = useCallback(
    async (force = false) => {
      if (!token || !selectedShopDomain) return
      const firstPage = pageCursor == null && cursorStackRef.current.length === 0
      const fulfillmentCacheKey = fulfillmentConfigFilter === 'all' ? '' : fulfillmentConfigFilter
      if (
        !force &&
        firstPage
      ) {
        const hit = getShopifyOrdersFirstPageCache(
          selectedShopDomain,
          periodFrom,
          periodTo,
          financialFilter,
          orderStatusFilter,
          pageSize,
          fulfillmentCacheKey,
        )
        if (hit) {
          setOrdersPayload(hit)
          setOrdersPageSegmentLengths(
            hit.orders.length > 0 ? [hit.orders.length] : [],
          )
          setLoadingOrders(false)
          setError(null)
          return
        }
      }

      setLoadingOrders(true)
      setError(null)
      try {
        const range = createdAtRangeForApi(periodFrom, periodTo)
        const params: ListShopifyOrdersParams = {
          limit: pageSize,
          status: orderStatusFilter === 'all' ? 'any' : orderStatusFilter,
          page_info: pageCursor ?? undefined,
        }
        if (!pageCursor) {
          Object.assign(params, range)
          if (financialFilter !== 'all') params.financial_status = financialFilter
        }
        if (fulfillmentConfigFilter !== 'all') {
          params.fulfillment_type = fulfillmentConfigFilter
        }
        const data = await listShopifyOrders(token, params, selectedShopDomain)
        setOrdersPayload(data)
        const pageIndex = cursorStackRef.current.length
        setOrdersPageSegmentLengths((prev) => {
          const next = [...prev]
          next[pageIndex] = data.orders.length
          return next.slice(0, pageIndex + 1)
        })
        if (pageCursor == null && cursorStackRef.current.length === 0) {
          setShopifyOrdersFirstPageCache(
            selectedShopDomain,
            periodFrom,
            periodTo,
            financialFilter,
            orderStatusFilter,
            pageSize,
            fulfillmentCacheKey,
            data,
          )
        }
      } catch (e) {
        setOrdersPayload(null)
        setOrdersPageSegmentLengths([])
        setError(e instanceof ApiError ? e.message : 'Impossible de charger les commandes.')
      } finally {
        setLoadingOrders(false)
      }
    },
    [
      token,
      selectedShopDomain,
      pageCursor,
      periodFrom,
      periodTo,
      orderStatusFilter,
      financialFilter,
      pageSize,
      fulfillmentConfigFilter,
    ],
  )

  const deleteManualOrderMutation = useMutation({
    mutationFn: async (order: ShopifyOrder) => {
      if (!token || !selectedShopDomain) throw new Error('Session expirée ou boutique non sélectionnée.')
      await deleteManualCodOrder(token, selectedShopDomain, order.id)
    },
    onSuccess: (_, order) => {
      setDeleteConfirmOrder(null)
      setOrderDetailsModalOrder((prev) => (prev?.id === order.id ? null : prev))
      void queryClient.invalidateQueries({ queryKey: ['cod-orders'] })
      void loadOrders(true)
    },
    onError: (e) => {
      setError(e instanceof ApiError ? e.message : 'Suppression impossible.')
    },
  })


  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load connected Shopify stores on mount / token change
    void loadStores(false)
  }, [loadStores])

  useEffect(() => {
    if (!selectedShopDomain) return
    setActiveShopifyShopDomain(selectedShopDomain)
  }, [selectedShopDomain])

  useEffect(() => {
    if (!token || !selectedShopDomain || !orderDetailsModalOrder) {
      setOrderDetailsModalConf(undefined)
      return
    }
    let cancelled = false
    setOrderDetailsModalConf(undefined)
    void listCodConfirmations(
      token,
      selectedShopDomain,
      [orderDetailsModalOrder.id],
      user?.tenantId ?? undefined,
    ).then(
      (rows) => {
        if (cancelled) return
        setOrderDetailsModalConf(rows[0])
      },
    )
    return () => {
      cancelled = true
    }
  }, [token, user?.tenantId, selectedShopDomain, orderDetailsModalOrder?.id])

  useEffect(() => {
    if (!selectedShopDomain) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch orders when shop, filters, or cursor change
    void loadOrders(false)
  }, [selectedShopDomain, loadOrders, fulfillmentConfigFilter])

  useEffect(() => {
    if (!token || !selectedShopDomain) return
    const interval = window.setInterval(() => {
      void loadOrders(true)
    }, 5 * 60 * 1000)
    return () => window.clearInterval(interval)
  }, [token, selectedShopDomain, loadOrders])

  function goNextPage() {
    const next = ordersPayload?.nextPageInfo
    if (!next) return
    setCursorStack((s) => [...s, pageCursor])
    setPageCursor(next)
  }

  function goPrevPage() {
    setCursorStack((s) => {
      if (s.length === 0) {
        setPageCursor(null)
        return s
      }
      const prevCursor = s[s.length - 1]
      const rest = s.slice(0, -1)
      setPageCursor(prevCursor)
      return rest
    })
  }

  async function handleMarkFcShipped(order: ShopifyOrder) {
    const universalOrderId = order.erp_universal_order_id?.trim()
    if (!token || !universalOrderId) return
    setFcShipBusyUniversalId(universalOrderId)
    setError(null)
    try {
      await markFcOrderShipped(token, universalOrderId)
      await loadOrders(false)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Marquage expédition FC impossible.')
    } finally {
      setFcShipBusyUniversalId(null)
    }
  }

  async function toggleCustomerBlacklist(order: ShopifyOrder, phone: string, next: boolean) {
    const dialable = orderDialablePhone(order, undefined)
    if (!token || !dialable || !phonesMatchForBlacklist(phone, dialable)) return
    setBlacklistBusy(true)
    setError(null)
    try {
      await setCustomerBlacklist(token, dialable, next)
      const patchOrder = (row: ShopifyOrder): ShopifyOrder => {
        const rowPhone = orderDialablePhone(row, undefined)
        if (!rowPhone || !phonesMatchForBlacklist(rowPhone, dialable)) return row
        return { ...row, blacklisted_customer: next }
      }
      setOrdersPayload((prev) =>
        prev ? { ...prev, orders: prev.orders.map(patchOrder) } : prev,
      )
      setOrderDetailsModalOrder((prev) => (prev ? patchOrder(prev) : prev))
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Mise à jour du client impossible.')
    } finally {
      setBlacklistBusy(false)
    }
  }

  const pageOrders = ordersPayload?.orders
  const filteredOrders = useMemo(() => {
    const list = pageOrders ?? []
    return list.filter((o) => orderMatchesOrdersSearch(o, searchQuery))
  }, [pageOrders, searchQuery])
  const hasConnectedStore = stores.length > 0

  const doublonFlags = useMemo(
    () => computeShopifyOrdersDoublonFlags(filteredOrders),
    [filteredOrders],
  )

  const ordersTableRows = useMemo(
    () => buildShopifyOrdersDoublonTableRows(filteredOrders, doublonFlags),
    [filteredOrders, doublonFlags],
  )
  const displayedRowIds = useMemo(
    () =>
      ordersTableRows.map((r) =>
        r.type === 'doublon_group' ? r.representative.id : r.order.id,
      ),
    [ordersTableRows],
  )

  const exportRows = useMemo<ExportRow[]>(
    () =>
      ordersTableRows.map((row) => {
        const order = row.type === 'doublon_group' ? row.representative : row.order
        return orderToExportRow(order)
      }),
    [ordersTableRows],
  )
  const exportRowsForAction = useMemo(() => {
    if (selectedRowIds.size === 0) return exportRows
    return ordersTableRows
      .map((row) => (row.type === 'doublon_group' ? row.representative : row.order))
      .filter((order) => selectedRowIds.has(order.id))
      .map((order) => orderToExportRow(order))
  }, [selectedRowIds, exportRows, ordersTableRows])

  const allDisplayedSelected =
    displayedRowIds.length > 0 && displayedRowIds.every((id) => selectedRowIds.has(id))

  useEffect(() => {
    setSelectedRowIds((prev) => {
      const allowed = new Set(displayedRowIds)
      const next = new Set<number>()
      prev.forEach((id) => {
        if (allowed.has(id)) next.add(id)
      })
      if (next.size === prev.size) {
        let same = true
        for (const id of prev) {
          if (!next.has(id)) {
            same = false
            break
          }
        }
        if (same) return prev
      }
      return next
    })
  }, [displayedRowIds])

  const atFirstPage = cursorStack.length === 0 && pageCursor === null

  const currentPageIndex = cursorStack.length
  const pageOrdersLen = pageOrders?.length ?? 0
  const displayOrdinalRange = useMemo(() => {
    if (!ordersPayload || pageOrdersLen === 0) return null
    const prefix = ordersPageSegmentLengths
      .slice(0, currentPageIndex)
      .reduce((s, n) => s + n, 0)
    return {
      start: prefix + 1,
      end: prefix + pageOrdersLen,
    }
  }, [ordersPayload, pageOrdersLen, ordersPageSegmentLengths, currentPageIndex])

  const doubleLineColumns = useMemo(
    () => [visibleColumnOrder.indexOf('client')].filter((i) => i >= 0),
    [visibleColumnOrder],
  )

  return (
    <>
    <div className="space-y-6">
      {loadingStores ? (
        <ErpPageLoadingCard />
      ) : !hasConnectedStore ? (
        <StoreConnectionCallout />
      ) : (
      <Card className="rounded-lg border-0 bg-card shadow-sm ring-1 ring-black/[0.04] dark:ring-white/10">
        <CardHeader className="space-y-2 border-b border-slate-100 pb-2 dark:border-border/80">
          {stores.length === 0 ? (
            <div className="h-0" />
          ) : (
            <div
              role="toolbar"
              aria-label={ORDERS_TOOLBAR_LABEL}
              className="grid gap-2"
            >
              {selectedShopDomain ? (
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
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Rechercher nº commande, client, téléphone, produit…"
                      autoComplete="off"
                      aria-label="Filtrer les commandes"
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
                      setCursorStack([])
                      setPageCursor(null)
                      setOrdersPageSegmentLengths([])
                    }}
                  />
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className={ordersToolbarFilterPillClass(orderStatusFilter !== 'all')}
                        aria-label="Filtrer par statut de commande Shopify"
                      >
                        <ListFilter
                          className="size-3.5 shrink-0 text-[#1F2937] opacity-90 dark:text-primary"
                          aria-hidden
                        />
                        <span className="max-w-[min(132px,calc(100vw-12rem))] truncate">
                          {ordersStatusTriggerLabel(orderStatusFilter)}
                        </span>
                        <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      className={cn(
                        'min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[252px]',
                        ORDERS_TOOLBAR_MENU_CONTENT_CLASS,
                      )}
                    >
                      <DropdownMenuRadioGroup
                        value={orderStatusFilter}
                        onValueChange={(v) => {
                          setOrderStatusFilter(v as OrdersStatusFilter)
                          setCursorStack([])
                          setPageCursor(null)
                          setOrdersPageSegmentLengths([])
                        }}
                      >
                        {ORDERS_STATUS_OPTIONS.map(({ value, label }) => (
                          <DropdownMenuRadioItem
                            key={value}
                            value={value}
                            className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                          >
                            {label}
                          </DropdownMenuRadioItem>
                        ))}
                      </DropdownMenuRadioGroup>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className={ordersToolbarFilterPillClass(financialFilter !== 'all')}
                        aria-label="Filtrer par statut de paiement Shopify"
                      >
                        <Wallet
                          className="size-3.5 shrink-0 text-[#1F2937] opacity-90 dark:text-primary"
                          aria-hidden
                        />
                        <span className="max-w-[min(152px,calc(100vw-12rem))] truncate">
                          {ordersFinancialTriggerLabel(financialFilter)}
                        </span>
                        <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      className={cn(
                        'min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[260px]',
                        ORDERS_TOOLBAR_MENU_CONTENT_CLASS,
                      )}
                    >
                      <DropdownMenuRadioGroup
                        value={financialFilter}
                        onValueChange={(v) => {
                          setFinancialFilter(v as OrdersFinancialFilter)
                          setCursorStack([])
                          setPageCursor(null)
                          setOrdersPageSegmentLengths([])
                        }}
                      >
                        {ORDERS_FINANCIAL_OPTIONS.map(({ value, label }) => (
                          <DropdownMenuRadioItem
                            key={value}
                            value={value}
                            className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                          >
                            {label}
                          </DropdownMenuRadioItem>
                        ))}
                      </DropdownMenuRadioGroup>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className={ordersToolbarFilterPillClass(fulfillmentConfigFilter !== 'all')}
                        aria-label="Filtrer par modèle logistique (configuration commande)"
                      >
                        <Factory
                          className="size-3.5 shrink-0 text-[#1F2937] opacity-90 dark:text-primary"
                          aria-hidden
                        />
                        <span className="max-w-[min(152px,calc(100vw-12rem))] truncate">
                          {ordersFulfillmentConfigTriggerLabel(fulfillmentConfigFilter)}
                        </span>
                        <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      className={cn(
                        'min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[280px]',
                        ORDERS_TOOLBAR_MENU_CONTENT_CLASS,
                      )}
                    >
                      <DropdownMenuRadioGroup
                        value={fulfillmentConfigFilter}
                        onValueChange={(v) => {
                          setFulfillmentConfigFilter(v as OrdersFulfillmentConfigFilter)
                        }}
                      >
                        {ORDERS_FULFILLMENT_CONFIG_OPTIONS.map(({ value, label }) => (
                          <DropdownMenuRadioItem
                            key={value}
                            value={value}
                            className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                          >
                            {label}
                          </DropdownMenuRadioItem>
                        ))}
                      </DropdownMenuRadioGroup>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <div
                    className="ml-auto flex flex-wrap items-center gap-2 pl-2 sm:justify-end"
                    role="group"
                    aria-label="Affichage et actualisation"
                  >
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          className={ordersToolbarFilterPillClass(false)}
                          aria-label="Choisir les colonnes affichées dans le tableau"
                        >
                          <Columns2 className="size-3.5 shrink-0 text-[#1F2937] opacity-90 dark:text-primary" aria-hidden />
                          <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        className={cn('w-[min(calc(100vw-2rem),260px)]', ORDERS_TOOLBAR_MENU_CONTENT_CLASS)}
                      >
                        {columnOrder.map((colId) => {
                          const meta = SHOPIFY_ORDERS_COLUMN_META[colId]
                          const checked = visibleColumnOrder.includes(colId)
                          const lockLast = visibleColumnOrder.length <= 1 && checked
                          return (
                            <DropdownMenuCheckboxItem
                              key={colId}
                              className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm last:mb-0 focus:border-[#1F2937]/15 focus:bg-[#1F2937]/10 data-disabled:opacity-50"
                              checked={checked}
                              disabled={lockLast}
                              onCheckedChange={(on) => setColumnHidden(colId, !on)}
                              onSelect={(e) => e.preventDefault()}
                            >
                              {meta.label}
                            </DropdownMenuCheckboxItem>
                          )
                        })}
                      </DropdownMenuContent>
                    </DropdownMenu>
                    {isCustomLayout ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-lg"
                            className="shrink-0 text-muted-foreground hover:text-foreground"
                            onClick={() => resetLayout()}
                            aria-label="Réinitialiser les colonnes (visibilité, ordre et largeurs)"
                          >
                            <RotateCcw className="size-4" aria-hidden />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom" className="max-w-[260px] text-center">
                          Rétablir colonnes visibles, ordre et largeurs par défaut (mémorisés dans ce navigateur).
                        </TooltipContent>
                      </Tooltip>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      className="border-[#E5E7EB] bg-white shadow-xs hover:border-[#1F2937]/25 dark:border-border dark:bg-card"
                      onClick={() => void loadOrders(true)}
                      disabled={loadingOrders || !selectedShopDomain}
                      aria-label="Actualiser"
                    >
                      {loadingOrders ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                      ) : (
                        <RefreshCw className="size-4" aria-hidden />
                      )}
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          size="lg"
                          className="border-[#E5E7EB] bg-white shadow-xs hover:border-[#1F2937]/25 dark:border-border dark:bg-card"
                          disabled={exportRowsForAction.length === 0}
                        >
                          <Download className="size-4" aria-hidden />
                          <ChevronDown className="size-3.5 opacity-60" aria-hidden />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className={cn('w-[220px]', ORDERS_TOOLBAR_MENU_CONTENT_CLASS)}>
                        <button
                          type="button"
                          className="mb-0.5 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-[#1F2937]/10"
                          onClick={() => exportRowsCsv(exportRowsForAction, 'shopify-orders.csv')}
                        >
                          <FileText className="size-4" aria-hidden />
                          Export CSV
                        </button>
                        <button
                          type="button"
                          className="mb-0.5 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-[#1F2937]/10"
                          onClick={() => void exportRowsXlsx(exportRowsForAction, 'shopify-orders.xlsx')}
                        >
                          <FileSpreadsheet className="size-4" aria-hidden />
                          Export Excel
                        </button>
                        <button
                          type="button"
                          className="mb-0.5 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-[#1F2937]/10"
                          onClick={() =>
                            void exportRowsPdf(exportRowsForAction, 'shopify-orders.pdf', 'Commandes Shopify')
                          }
                        >
                          <FileText className="size-4" aria-hidden />
                          Export PDF
                        </button>
                        <button
                          type="button"
                          className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-[#1F2937]/10"
                          onClick={() => window.print()}
                        >
                          <Printer className="size-4" aria-hidden />
                          Imprimer
                        </button>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </CardHeader>
        <CardContent className="px-3 pt-2 sm:px-4">
          {error && hasConnectedStore ? (
            <p
              className="mb-4 rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          {!selectedShopDomain ? null : loadingOrders && (pageOrders?.length ?? 0) === 0 ? (
            <PageLogoLoader variant="inline" />
          ) : (pageOrders?.length ?? 0) === 0 && !loadingOrders ? (
            <p className="text-sm text-muted-foreground">Aucune commande sur cette page.</p>
          ) : filteredOrders.length === 0 && (pageOrders?.length ?? 0) > 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucun résultat pour « {searchQuery.trim()} » sur cette page.{' '}
              <button
                type="button"
                className="font-medium text-foreground underline decoration-muted-foreground/50 underline-offset-2 hover:decoration-foreground"
                onClick={() => setSearchQuery('')}
              >
                Effacer la recherche
              </button>
            </p>
          ) : null}

          {filteredOrders.length > 0 ? (
            <>
              {loadingOrders ? (
                <SkeletonTable
                  rows={6}
                  columns={visibleColumnOrder.length}
                  columnWidths={skeletonColumnWidths}
                  cellKinds={visibleColumnOrder.map((id) => ORDERS_SKELETON_KIND[id])}
                  doubleLineColumns={doubleLineColumns}
                />
              ) : (
              <div className="overflow-x-auto rounded-lg ring-1 ring-slate-900/[0.06] dark:ring-border">
                  <Table className="w-full table-fixed text-xs">
                    <TableHeader>
                      <TableRow className="group/cod-head border-b border-slate-200/90 bg-slate-50/90 hover:bg-slate-50/90 dark:border-border dark:bg-muted/35 dark:hover:bg-muted/35">
                        <TableHead className="w-10 px-2 text-center">
                          <input
                            type="checkbox"
                            aria-label="Selectionner toutes les commandes"
                            className="size-4 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937]"
                            checked={allDisplayedSelected}
                            onChange={(e) => {
                              const checked = e.currentTarget.checked
                              setSelectedRowIds(() =>
                                checked ? new Set(displayedRowIds) : new Set(),
                              )
                            }}
                          />
                        </TableHead>
                        {visibleColumnOrder.map((colId) => {
                          const meta = SHOPIFY_ORDERS_COLUMN_META[colId]
                          const colAlign = ordersColumnTextAlign(colId)
                          const w = widthOf(colId)
                          const isDragging = draggingColumnId === colId
                          const isDropTarget =
                            dragOverColumnId === colId &&
                            draggingColumnId !== null &&
                            draggingColumnId !== colId
                          return (
                            <TableHead
                              key={colId}
                              scope="col"
                              style={{
                                width: w,
                                minWidth: meta.minWidth,
                                maxWidth: meta.maxWidth,
                              }}
                              className={cn(
                                'relative min-h-9 h-auto min-w-0 px-1.5 py-1.5 align-middle text-xs font-semibold leading-none text-slate-600 transition-[opacity,box-shadow,background-color] duration-150 dark:text-muted-foreground [&:has([role=checkbox])]:pr-0',
                                isDragging && 'opacity-45',
                                isDropTarget &&
                                  'bg-primary/[0.06] ring-2 ring-inset ring-primary/35 dark:bg-primary/10',
                              )}
                              onDragOver={(e) => {
                                e.preventDefault()
                                e.dataTransfer.dropEffect = 'move'
                                setDragOverColumnId(colId)
                              }}
                              onDrop={(e) => {
                                e.preventDefault()
                                setDragOverColumnId(null)
                                setDraggingColumnId(null)
                                const raw =
                                  e.dataTransfer.getData(DRAG_MIME) ||
                                  e.dataTransfer.getData('text/plain')
                                if (!isShopifyOrdersColumnId(raw)) return
                                moveColumn(raw, colId)
                              }}
                            >
                              <div className="flex min-h-9 w-full min-w-0 items-stretch gap-0">
                                <div
                                  className={cn(
                                    'flex min-h-0 min-w-0 flex-1 items-center',
                                    colAlign === 'right' && 'justify-end text-right tabular-nums',
                                    colAlign === 'left' && 'justify-start text-left',
                                  )}
                                >
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <span
                                        draggable
                                        onDragStart={(e) => {
                                          setDraggingColumnId(colId)
                                          e.dataTransfer.setData(DRAG_MIME, colId)
                                          e.dataTransfer.setData('text/plain', colId)
                                          e.dataTransfer.effectAllowed = 'move'
                                        }}
                                        onDragEnd={() => {
                                          setDraggingColumnId(null)
                                          setDragOverColumnId(null)
                                        }}
                                        className={cn(
                                          'block max-w-full truncate text-[13px] font-semibold tracking-tight text-slate-800 dark:text-foreground',
                                          'cursor-grab touch-none select-none rounded px-0.5 -mx-0.5 active:cursor-grabbing',
                                          'hover:bg-slate-200/70 dark:hover:bg-muted/70',
                                        )}
                                        aria-label={`Glisser le titre pour réorganiser la colonne « ${meta.label} »`}
                                      >
                                        {meta.label}
                                      </span>
                                    </TooltipTrigger>
                                    <TooltipContent side="bottom" className="max-w-[216px]">
                                      Glisser le titre pour déplacer la colonne. Bord droit : redimensionner.
                                    </TooltipContent>
                                  </Tooltip>
                                </div>
                                <div className="flex min-h-9 w-3 shrink-0 items-stretch justify-end self-stretch">
                                  <div
                                    title="Glisser pour redimensionner · double-clic : largeur par défaut"
                                    className="z-10 min-h-9 w-3 shrink-0 cursor-col-resize touch-none select-none rounded-sm hover:bg-[#1F2937]/12 dark:hover:bg-primary/20"
                                    onMouseDown={(e) => {
                                      e.preventDefault()
                                      e.stopPropagation()
                                      if (e.detail > 1) return
                                      beginResize(colId, e.clientX)
                                    }}
                                    onDoubleClick={(e) => {
                                      e.preventDefault()
                                      e.stopPropagation()
                                      clearColumnWidth(colId)
                                    }}
                                    aria-hidden
                                  />
                                </div>
                              </div>
                            </TableHead>
                          )
                        })}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {ordersTableRows.map((tableRow: ShopifyOrdersTableRow) => {
                        const row =
                          tableRow.type === 'doublon_group'
                            ? tableRow.representative
                            : tableRow.order
                        const doublonGroupOrders =
                          tableRow.type === 'doublon_group' ? tableRow.orders : null
                        return (
                          <TableRow
                            key={
                              tableRow.type === 'doublon_group'
                                ? `doublon-${tableRow.orders.map((o) => o.id).join('-')}`
                                : row.id
                            }
                          >
                            <TableCell className="w-10 px-2 align-middle">
                              <input
                                type="checkbox"
                                aria-label={`Selectionner la commande ${row.name}`}
                                data-row-select="true"
                                checked={selectedRowIds.has(row.id)}
                                onChange={(e) => {
                                  const checked = e.currentTarget.checked
                                  setSelectedRowIds((prev) => {
                                    const next = new Set(prev)
                                    if (checked) next.add(row.id)
                                    else next.delete(row.id)
                                    return next
                                  })
                                }}
                                className="size-4 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937]"
                              />
                            </TableCell>
                            {visibleColumnOrder.map((colId) => {
                              const meta = SHOPIFY_ORDERS_COLUMN_META[colId]
                              function cellClass(): string {
                                switch (colId) {
                                  case 'order':
                                    return 'font-mono text-[11px] font-medium tabular-nums leading-tight'
                                  case 'client':
                                    return 'align-top'
                                  case 'source':
                                    return 'whitespace-nowrap text-[10px] leading-tight text-muted-foreground'
                                  case 'financial':
                                    return ''
                                  case 'fulfillment':
                                    return 'whitespace-nowrap text-[11px] text-muted-foreground leading-tight'
                                  case 'total':
                                    return 'text-right text-[11px] font-medium tabular-nums leading-tight'
                                  case 'qty':
                                    return 'whitespace-nowrap text-right text-[11px] tabular-nums text-muted-foreground leading-tight'
                                  case 'created':
                                    return 'whitespace-nowrap text-right text-[10px] tabular-nums text-muted-foreground leading-tight'
                                  case 'admin':
                                    return 'text-right'
                                  default:
                                    return ''
                                }
                              }
                              function cellContent() {
                                switch (colId) {
                                  case 'order': {
                                    const popoverOrders = doublonGroupOrders
                                      ? doublonGroupOrders
                                      : doublonFlags.get(row.id)
                                        ? [row]
                                        : null
                                    const offPageOnly =
                                      !doublonGroupOrders && !!doublonFlags.get(row.id)
                                    return (
                                      <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5">
                                        <span className="min-w-0 font-mono tabular-nums">{row.name}</span>
                                        {ordersPayload?.showFulfillmentConfigBadges ? (() => {
                                          const b = fulfillmentConfigBadge(row)
                                          return b ? (
                                            <Badge
                                              variant="outline"
                                              className={cn(
                                                'h-5 shrink-0 border px-1.5 py-0 text-[10px] font-semibold leading-none',
                                                b.className,
                                              )}
                                              title="Modèle logistique (configuration liée à cette commande)"
                                            >
                                              {b.label}
                                            </Badge>
                                          ) : null
                                        })() : null}
                                        {popoverOrders ? (
                                          <Popover>
                                            <PopoverTrigger asChild>
                                              <button
                                                type="button"
                                                title="Même numéro qu’une autre commande récente (7 j.) — cliquer pour la liste"
                                                aria-label={
                                                  doublonGroupOrders
                                                    ? `Doublon : ${doublonGroupOrders.length} commandes liées`
                                                    : 'Doublon : voir le détail'
                                                }
                                                className={cn(
                                                  'inline-flex h-5 shrink-0 items-center justify-center rounded-md border px-1.5 text-[10px] font-semibold leading-none',
                                                  'border-amber-500/60 bg-amber-50 text-amber-800',
                                                  'cursor-pointer transition-colors hover:bg-amber-100/90',
                                                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/45',
                                                  'dark:border-amber-500/50 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-950/70',
                                                )}
                                              >
                                                {doublonGroupOrders
                                                  ? `Doublon (${doublonGroupOrders.length})`
                                                  : 'Doublon'}
                                              </button>
                                            </PopoverTrigger>
                                            <PopoverContent
                                              align="start"
                                              side="bottom"
                                              className="w-[min(22rem,calc(100vw-2rem))] p-3 text-xs"
                                            >
                                              <p className="mb-2 font-medium text-foreground">
                                                Commandes avec le même numéro
                                              </p>
                                              {offPageOnly ? (
                                                <p className="mb-2 text-[11px] leading-snug text-muted-foreground">
                                                  Une autre commande du groupe peut être hors de cette page
                                                  (pagination Shopify).
                                                </p>
                                              ) : null}
                                              <ul className="max-h-[min(260px,44vh)] space-y-2 overflow-y-auto pr-0.5">
                                                {popoverOrders.map((o) => (
                                                  <li
                                                    key={o.id}
                                                    className="flex flex-wrap items-start justify-between gap-2 border-b border-border/70 pb-2 last:border-0 last:pb-0"
                                                  >
                                                    <div className="min-w-0">
                                                      <p className="font-mono text-[11px] font-semibold tabular-nums text-foreground">
                                                        {o.name}
                                                      </p>
                                                      <p className="mt-0.5 text-[10px] tabular-nums text-muted-foreground">
                                                        {df.format(new Date(o.created_at))} ·{' '}
                                                        {formatOrderTotalShopify(o)}
                                                      </p>
                                                    </div>
                                                    <Button
                                                      type="button"
                                                      variant="ghost"
                                                      size="sm"
                                                      className="h-7 shrink-0 px-2 text-[11px]"
                                                      onClick={() => setOrderDetailsModalOrder(o)}
                                                    >
                                                      Détails
                                                    </Button>
                                                  </li>
                                                ))}
                                              </ul>
                                            </PopoverContent>
                                          </Popover>
                                        ) : null}
                                      </span>
                                    )
                                  }
                                  case 'client':
                                    return (
                                      <div className="min-w-0">
                                        <div className="truncate text-xs leading-tight">
                                          {customerLabel(row)}
                                        </div>
                                        <div className="truncate text-[10px] text-muted-foreground">
                                          {row.line_items.length} ligne(s)
                                        </div>
                                      </div>
                                    )
                                  case 'source':
                                    return row.manual_source_label?.trim() || 'Shopify'
                                  case 'financial':
                                    return (
                                      <Badge
                                        variant="secondary"
                                        className={cn(
                                          'inline-flex h-5 max-w-full truncate border-0 px-1.5 py-0 text-[10px] font-normal leading-none',
                                          financialBadgeClass(row.financial_status),
                                        )}
                                      >
                                        {row.financial_status ?? '—'}
                                      </Badge>
                                    )
                                  case 'fulfillment':
                                    return row.fulfillment_status == null ? (
                                      '—'
                                    ) : row.fulfillment_status.toLowerCase() === 'fulfilled' ? (
                                      <span className={fulfillmentFulfilledClass}>
                                        {row.fulfillment_status}
                                      </span>
                                    ) : (
                                      row.fulfillment_status
                                    )
                                  case 'total':
                                    return (
                                      <>
                                        {row.total_price} {row.currency}
                                      </>
                                    )
                                  case 'qty':
                                    return orderLineItemsTotalQty(row)
                                  case 'created':
                                    return df.format(new Date(row.created_at))
                                  case 'admin': {
                                    const isManualOrderRow = row.id < 0
                                    const fcUniversalId = row.erp_universal_order_id?.trim()
                                    const showFcShipped =
                                      row.executionFulfillmentType === 'FULFILLMENT_CENTER' &&
                                      (row.erp_order_status === 'CONFIRMED' ||
                                        row.erp_order_status === 'OPEN') &&
                                      Boolean(fcUniversalId)
                                    return (
                                      <div className="flex justify-end gap-0.5 py-0.5">
                                        {showFcShipped ? (
                                          <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="h-8 px-2 text-[10px] leading-tight"
                                            disabled={fcShipBusyUniversalId === fcUniversalId}
                                            onClick={() => void handleMarkFcShipped(row)}
                                          >
                                            {fcShipBusyUniversalId === fcUniversalId ? (
                                              <Loader2 className="size-3.5 animate-spin" aria-hidden />
                                            ) : (
                                              'Expédié FC'
                                            )}
                                          </Button>
                                        ) : null}
                                        {isManualOrderRow ? (
                                          <Tooltip>
                                            <TooltipTrigger asChild>
                                              <Button
                                                type="button"
                                                variant="outline"
                                                size="icon"
                                                className="size-8 shrink-0 border-destructive/35 text-destructive hover:bg-destructive/10"
                                                aria-label={`Supprimer la commande ${row.name}`}
                                                disabled={deleteManualOrderMutation.isPending}
                                                onClick={() => setDeleteConfirmOrder(row)}
                                              >
                                                <Trash2 className="size-3.5" aria-hidden />
                                              </Button>
                                            </TooltipTrigger>
                                            <TooltipContent side="bottom">
                                              Supprimer cette commande manuelle
                                            </TooltipContent>
                                          </Tooltip>
                                        ) : null}
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          className="h-8 gap-1 px-2 text-[11px]"
                                          aria-label={`Détails de la commande ${row.name}`}
                                          onClick={() => setOrderDetailsModalOrder(row)}
                                        >
                                          <Info className="size-3.5 shrink-0 opacity-90" aria-hidden />
                                          <span className="truncate">Détails</span>
                                        </Button>
                                      </div>
                                    )
                                  }
                                  default:
                                    return null
                                }
                              }
                              return (
                                <TableCell
                                  key={colId}
                                  className={cn('min-w-0 px-1.5 py-1', cellClass())}
                                  style={{
                                    width: widthOf(colId),
                                    minWidth: meta.minWidth,
                                    maxWidth: meta.maxWidth,
                                  }}
                                >
                                  {cellContent()}
                                </TableCell>
                              )
                            })}
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}

              <div className="mt-4 flex flex-col gap-3 border-t border-border/70 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <p className="text-xs tabular-nums text-muted-foreground">
                  {!ordersPayload || !displayOrdinalRange
                    ? '—'
                    : `Affichage ${displayOrdinalRange.start}–${displayOrdinalRange.end}${
                        searchQuery.trim()
                          ? ` · ${ordersTableRows.length} résultat${ordersTableRows.length !== 1 ? 's' : ''} (filtre)`
                          : ''
                      }`}
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="whitespace-nowrap">Par page</span>
                    <select
                      value={pageSize}
                      aria-label="Nombre de commandes par page"
                      onChange={(e) => {
                        const n = normalizeShopifyOrdersPageSize(
                          Number(e.target.value),
                          20,
                        )
                        setPageSize(n)
                        persistShopifyOrdersPagePrefs({ pageSize: n })
                        setCursorStack([])
                        setPageCursor(null)
                        setOrdersPageSegmentLengths([])
                      }}
                      className={cn(
                        'h-8 rounded-lg border border-input bg-background px-2 py-1 text-xs font-medium text-foreground shadow-xs outline-none',
                        'focus-visible:ring-2 focus-visible:ring-ring/40',
                      )}
                    >
                      {SHOPIFY_ORDERS_PAGE_SIZE_OPTIONS.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <nav className="flex flex-wrap items-center gap-1" aria-label="Pagination">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 px-2"
                      disabled={atFirstPage || loadingOrders}
                      onClick={goPrevPage}
                      aria-label="Page précédente"
                    >
                      <ChevronLeft className="size-4" aria-hidden />
                    </Button>
                    {visibleShopifyCursorPages(currentPageIndex).map((item, idx) =>
                      item === 'ellipsis' ? (
                        <span
                          key={`e-${idx}`}
                          className="flex h-8 min-w-8 items-center justify-center px-1 text-xs text-muted-foreground"
                          aria-hidden
                        >
                          …
                        </span>
                      ) : (
                        <Button
                          key={item}
                          type="button"
                          variant={item === currentPageIndex + 1 ? 'default' : 'outline'}
                          size="sm"
                          className="h-8 min-w-8 px-2"
                          disabled={
                            loadingOrders ||
                            item === currentPageIndex + 1 ||
                            (item === 1 && atFirstPage)
                          }
                          onClick={() => {
                            if (item !== 1 || atFirstPage || loadingOrders) return
                            setCursorStack([])
                            setPageCursor(null)
                            setOrdersPageSegmentLengths([])
                          }}
                          aria-label={item === currentPageIndex + 1 ? `Page ${item}` : `Aller à la page ${item}`}
                          aria-current={item === currentPageIndex + 1 ? 'page' : undefined}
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
                      disabled={!ordersPayload?.nextPageInfo || loadingOrders}
                      onClick={goNextPage}
                      aria-label="Page suivante"
                    >
                      <ChevronRight className="size-4" aria-hidden />
                    </Button>
                  </nav>
                </div>
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>
      )}
    </div>


    <CodOrderDetailsDialog
      open={orderDetailsModalOrder !== null}
      onOpenChange={(open) => {
        if (!open) setOrderDetailsModalOrder(null)
      }}
      order={orderDetailsModalOrder}
      conf={orderDetailsModalConf}
      blacklistBusy={blacklistBusy}
      onToggleBlacklist={toggleCustomerBlacklist}
      footerStart={
        orderDetailsModalOrder && orderDetailsModalOrder.id < 0 ? (
          <Button
            type="button"
            variant="outline"
            className="border-destructive/35 text-destructive hover:bg-destructive/10"
            disabled={deleteManualOrderMutation.isPending}
            onClick={() => setDeleteConfirmOrder(orderDetailsModalOrder)}
          >
            <Trash2 className="mr-1.5 size-4 shrink-0" aria-hidden />
            Supprimer
          </Button>
        ) : null
      }
    />

    <DialogPrimitive.Root
      open={deleteConfirmOrder !== null}
      onOpenChange={(open) => {
        if (!open) setDeleteConfirmOrder(null)
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          className={cn(
            'fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px]',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0',
          )}
        />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className={cn(
            'fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card p-6 shadow-xl outline-none ring-1 ring-black/[0.04] dark:ring-white/10',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95',
          )}
        >
          <DialogPrimitive.Title className="text-lg font-semibold text-foreground">
            Supprimer la commande ?
          </DialogPrimitive.Title>
          <p className="mt-2 text-sm leading-snug text-muted-foreground">
            La commande{' '}
            <span className="font-mono font-medium text-foreground">
              {deleteConfirmOrder?.name ?? ''}
            </span>{' '}
            et son suivi COD seront supprimés définitivement. Les commandes Shopify (#numéro)
            ne peuvent pas être supprimées depuis cette liste.
          </p>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={deleteManualOrderMutation.isPending}
              onClick={() => setDeleteConfirmOrder(null)}
            >
              Annuler
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteManualOrderMutation.isPending || !deleteConfirmOrder}
              onClick={() => {
                if (deleteConfirmOrder) {
                  void deleteManualOrderMutation.mutateAsync(deleteConfirmOrder)
                }
              }}
            >
              {deleteManualOrderMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />
                  Suppression…
                </>
              ) : (
                'Supprimer'
              )}
            </Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
    </>
  )
}
