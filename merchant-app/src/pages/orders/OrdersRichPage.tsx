import {
  memo,
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'
import { formatMoney, linePackDisplay } from '@afterlead/shared'
import { translateDiscountLabel } from '@/lib/discount-label'
import { shortDate } from '@/lib/tunis-day'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import type { StageNameI18n } from '@afterlead/shared'

import {
  AnimatedTabs,
  formatBadgeCount,
  hasOpenAlPop,
  MOTION_SPRING,
  PageShell,
  Pagination,
  SurfaceCard,
  useFreshIds,
  useMotionEnabled,
  RefreshIcon,
  RollingNumber,
  Skeleton,
  toast,
  useAlert,
  useConfirm,
  FIRST_PAINT_ROWS,
  useAfterFirstPaint,
} from '@afterlead/ui'
import { KpiStrip, PeriodSelect, useDateRangeUrl } from '@/components/charts'
import { UpdatedAgo } from '@/components/shared/relative-time'
import { VIRTUAL_ROWS_MIN, VirtualTableRows } from '@/components/data-table/virtual-rows'
import { useStickyGapDevCheck, useStickyStack } from '@/hooks/use-sticky-stack'
import { useDashboardOverviewQuery } from '@/lib/dashboard-queries'
import {
  AlarmClock,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CloudAlert,
  CopyX,
  Filter,
  LayoutGrid,
  ListFilter,
  MapPinOff,
  MoreHorizontal,
  Gift,
  Package,
  Boxes,
  Phone,
  PhoneMissed,
  PhoneOff,
  Pin,
  PinOff,
  Plus,
  Printer,
  PrinterCheck,
  RotateCcw,
  Rows3,
  ScanLine,
  Lock,
  Search,
  StickyNote,
  Truck,
  X,
  Undo2,
} from 'lucide-react'

import { hasUiPermission } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { FloatingBar } from '@/components/layout/FloatingBar'
import { usePageLocationDetail } from '@/components/layout/page-location-detail'
import { ResponsiveHeaderActions } from '@/components/layout/responsive-header-actions'
import { useAtMost1600, useBelow1280, useBelowLg, useBelowMd } from '@/components/layout/use-breakpoint'
import { OrdersHeaderActions } from '@/pages/orders/orders-header-actions'
import { ScanBatchModal, type ScanBatchRow } from '@/components/scan/ScanBatchModal'
import {
  CellDate,
  DataTable,
  DataTableCell,
  DataTableRow,
  dt,
  dtFont,
  type DataColumn,
} from '@/components/data-table'
import { AssignLivreurDialog } from '@/components/livreur/AssignLivreurDialog'
import { ChangeLivreurDialog } from '@/components/livreur/ChangeLivreurDialog'
import { LivreurChip } from '@/components/livreur/LivreurChip'
import { PassToIntigoBanner } from '@/components/livreur/PassToIntigoBanner'
import { IntigoParcelChip } from '@/components/livreur/IntigoParcelChip'
import { LivreurPopover } from '@/components/livreur/LivreurPopover'
import { fetchScanToPrint } from '@/lib/scan-dispatch-api'
import { scanLockText } from '@/pages/orders/label-scan-view'
import { LotGroupHeaderRow } from '@/pages/orders/LotGroupHeader'
import { ChangeWarehouseDialog } from '@/pages/orders/ChangeWarehouseDialog'
import { OrderUnblockDialogs, type UnblockDialogKind, type UnblockLine } from '@/pages/orders/OrderUnblockDialogs'
import { CancelOrderDialog, type CancelOrderTarget } from '@/pages/orders/CancelOrderDialog'
import { isIntigoCarrier } from '@/pages/orders/intigo-cancel-policy'
import { CodCollectDialog } from '@/pages/orders/CodCollectDialog'
import { DeleteOrderDialog } from '@/pages/orders/DeleteOrderDialog'
import { CreateOrderDialog } from '@/pages/orders/CreateOrderDialog'
import { ImportLeadsDialog } from '@/pages/orders/ImportLeadsDialog'
import { formatOrderOriginLine } from '@/lib/order-origin'
import { PostponeSheet } from '@/pages/orders/PostponeSheet'
import { OrderDrawer } from '@/pages/orders/OrderDrawer'
import { OrderStatusPill } from '@/pages/orders/OrderStatusPill'
import {
  bulkStatusForAction,
  getOrderActions,
  orderAccessFromCan,
  intersectOrderActions,
  type OrderAction,
  type OrderActionContext,
} from '@/pages/orders/order-actions'
import { addOrdersToManifests } from '@/pages/orders/manifest-logic'
import { addManifestItem } from '@/lib/scan-api'
import { carrierDisplay, orderCarrierName } from '@/lib/carrier-label'
import {
  ConfirmModal,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { Button, IconButton } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { apiMessageText } from '@/lib/api-text'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useGovernorateLabel } from '@/lib/governorate-labels'
import { useStageLabel } from '@/lib/stage-label'
import { buildNextStatuses, type NextStatusEntry } from '@/pages/orders/order-status-menu'
import { orderListStatusLabel, orderRowStatusTone } from '@/pages/orders/order-status-label'
import { ORDER_UI_STATUS_LABEL_KEY, orderStatusLabelKey } from '@/pages/orders/order-status-visuals'
import {
  applyTabPrefs,
  canMoveTab,
  EMPTY_TAB_PREFS,
  isPinned,
  moveTab,
  reorderTab,
  togglePin,
  useUserPref,
  type TabPrefs,
} from '@/pages/orders/order-list-prefs'
import {
  ORDER_ACTION_ICON,
  OrderArticlesCell,
  OrderClientCell,
  OrderAgeCell,
  type OrderAgeTone,
  OrderFlagsCell,
  OrderTrackingCell,
  OrderPhoneCell,
  OrderRefCell,
  OrderSkeletonCell,
  OrderTotalCell,
  RowQuickActions,
  type OrderFlag,
} from '@/pages/orders/order-list-cells'
import { OrderLineSummary } from '@/pages/orders/OrderLineSummary'
import {
  formatOrdersKpiRate,
  ordersKpiSparkValues,
  type OrdersKpiCardKey,
} from '@/pages/orders/orders-kpi-spark'
import { cancelReasonLabelKey } from '@/pages/orders/cancel-order-model'
import { cancelledListTooltip } from '@/lib/order-cancel-meta'
import { isDeadOrderStatus } from '@/pages/orders/order-dead'
import { splitLineTitle } from '@/lib/variant-display'
import {
  API_TO_UI_STATUS,
  UI_TO_API_STATUS,
  bulkPatchOrderStatus,
  deleteOrder,
  fetchOrderDetail,
  fetchOrderIds,
  moneyLabel,
  patchDeliveryDate,
  patchOrderAddress,
  patchOrderShippingFee,
  patchOrderLabel,
  patchOrderStatus,
  createOrderPackTemplate,
  linkOrderPackTemplate,
  recheckOrderUnblock,
  retryOrderCarrier,
  shelfReleaseOrder,
  type OrderDetail,
  type OrderListItem,
  type OrderStatusApi,
  type OrderUnblockResult,
  type OrdersCountsResponse,
} from '@/lib/orders-api'
import {
  useChannelOptionsQuery,
  useConfirmationSettingsQuery,
  useInventorySettingsQuery,
  useOrderSourcesQuery,
  useShippingSettingsQuery,
  useWorkflowQuery,
} from '@/lib/config-queries'
import { idsGoneFromPage, listRowScope } from '@/lib/order-list-scope'
import {
  FLOW_TAB_IDS,
  flowTabCount,
  flowTabsForMode,
  type OrderFlowTabDef,
  type OrderFlowTabId,
} from '@/lib/order-flow-tabs'
import { buildStageFlow, flowStepParts, type FlowStep } from '@/lib/order-flow-stages'
import { buildColisChip, OrderColisStockChip } from '@/pages/orders/order-stock-colis-chip'
import {
  pickExpected,
  skippedFromError,
  type ExpectedStatusMap,
  type SkippedOrder,
} from '@/lib/skipped-orders'
import {
  prefetchOrdersList,
  TERMINAL_API_STATUSES,
  rememberOrdersListFilters,
  useOrderCountsQuery,
  useOrderExactCountQuery,
  useOrdersListQuery,
  useOrdersSse,
  usePrefetchOrdersNextPage,
} from '@/lib/orders-queries'
import { applyStatusMoves, dropPendingArrivals, rollbackSnapshot, usePendingArrivals } from '@/lib/orders-live'
import { resolveChannelKind as resolveOrderChannelKind } from '@/lib/order-channel-kind'
import { listConfirmClientBlock } from '@/lib/list-confirm-checks'
import { SenderAddressBlocker } from '@/components/sender/SenderAddressBlocker'
import { SenderAddressDialog } from '@/components/sender/SenderAddressDialog'
import { useSenderAddressStatus } from '@/components/sender/use-sender-address'
import { NewOrdersBanner } from '@/pages/orders/NewOrdersBanner'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { useMyAccess } from '@/lib/use-my-access'
import { useStoreScope } from '@/lib/use-store-scope'
import { useQueryClient } from '@tanstack/react-query'
import { resolveCodTotal } from '@/lib/money'
import { type ChannelOptions } from '@/lib/sales-channels-api'
import { isPermissionDenied } from '@/lib/api'
import { storageGet, storageRemove, storageSet, __storageFlushPending } from '@/lib/storage'
import { moveOrderToStage, type WorkflowStage } from '@/lib/workflow-api'
import { cancelShipperOrder, sendOrdersToShipper } from '@/lib/shipper-api'
import { displayProductTitle } from '@/lib/variant-display'
import { productsFromLinesSummary } from '@/pages/orders/order-list-products'
import {
  cancelShipment,
  createManifest,
  createManifestFor,
  fetchCarrierAccounts,
  fetchManifests,
  fetchShippingSettings,
  fetchUnmanifestedOrders,
  markOrdersPacked,
  downloadLabelsPdf,
  downloadPdfBlob,
  isNoShipmentLabelError,
  printAfterPrepare,
  openManifestsPdf,
  openPendingPdfTab,
  printLabelsFromClick,
  printPickingFromClick,
  fetchPrepareJob,
  fetchPreparePrerequisites,
  prepareShipments,
  retryIntigoCreate,
  retryPrepareJobFailed,
  type CarrierAccount,
  type PreparePrerequisiteBlocker,
  type ShippingSettings,
} from '@/lib/shipping-api'
import { getShipmentLot, handOverLot, lotManifest, removeOrdersFromLot } from '@/lib/shipping-lots-api'
import { postManifestPrinted } from '@/lib/scan-dispatch-api'
import { fetchCarrierEstimates } from '@/lib/shipping-tariff-api'
import {
  fetchWarehouses,
  forcePrepareStock,
  previewPrepareWarehouses,
  type PreparePreviewOrderRow,
  type StockPreviewResult,
  type WarehouseRow,
} from '@/lib/inventory-api'
import {
  StockActionsDialogs,
  type StockDrawerKind,
  type StockInitialLine,
} from '@/pages/products/StockActionsDialogs'
import {
  PREPARE_ASSIGNED,
  PREPARE_AUTO,
  PREPARE_NO_CARRIER,
  PREPARE_RESUME_KEY,
  RECONNECT_APPS_HREF,
  aggregatePrepareShortages,
  assignedWarehouseChips,
  defaultCarrierId,
  groupPrepareFailures,
  initialWarehouseChoice,
  previewMatchesWarehouse,
  isCarrierPrepareFailure,
  isCompanyPrepareFailure,
  isReconnectPrepareFailure,
  isWarehousePrepareFailure,
  prepareCarrierAccountIdForApi,
  prepareWarehouseOptions,
  missingGovernorateRefs,
  readPreparePrintPrefs,
  summarizePreview,
  writePreparePrintPrefs,
  type PreparePrintPrefs,
  type PrepareResumeState,
} from '@/pages/orders/prepare-dialog-logic'
import { appDateLocale, formatAppDateTime } from '@/lib/date-format'
import { formatOrderListDate } from '@/lib/order-list-date'
import { localizeStoredReason } from '@/lib/movement-reasons'
import { cn } from '@/lib/utils'
import { fulfillmentProviderName } from '@/lib/wms-warehouse'
import { FilterSelect, FilterSelectItem } from '@afterlead/ui'

type Status =
  | 'pending'
  | 'confirmed'
  | 'fulfillment'
  | 'stock'
  | 'parcel'
  | 'packing'
  | 'ready'
  | 'rescheduled'
  | 'shipped'
  | 'delivering'
  | 'deliveryFailed'
  | 'delivered'
  | 'returnPending'
  | 'cancelled'
  | 'returnReceived'
  | 'paid'
  | 'unreachable'
  | 'storePickup'
  | 'returnRequested'
  | 'exchangeRequested'
  | 'returnQc'
  | 'onHold'
  | 'partiallyDelivered'
  | 'lost'

type Stage = Status | 'all' | 'returns' | OrderFlowTabId
type Scope = 'all' | 'phone' | 'ref'
type DatePreset = 'all' | 'today' | '7d' | '30d'

type ProductLine = {
  name: string
  variant?: string
  qty: number
  /** Formatted unit price (articles popover). */
  price: string
  /** Raw unit price for pack/qty badge helper. */
  unitPrice?: number
  imageUrl?: string
  variantId?: string
  /** Non physique (carte cadeau / digital) : hors stock et hors expédition. */
  nonPhysical?: boolean
  unitsPerItem?: number
  discountPct?: number
}

type Attempt = {
  at: string
  agent: string
  result: string
  callbackAt?: string | null
}

type OrderRow = {
  id: string
  internalId: string
  /** « Livrer plus tard »: delivery day (YYYY-MM-DD). */
  deliveryNotBefore?: string | null
  scheduleHeld?: boolean
  customer: string
  phone: string
  email: string
  city: string
  governorate?: string | null
  address: string
  status: Status
  cancelReason?: string | null
  cancelMeta?: OrderListItem['cancelMeta']
  total: string
  /** Amount to collect, as a number (for the COD total of a lot). */
  codValue?: number
  fee: string
  /** Pre-discount lines subtotal, channel discount (0 = none) and its channel name — for drawer / hover breakdown. */
  subtotalLabel: string
  discountAmount: number
  discountLabel: string | null
  discountText: string
  date: string
  createdAt: string
  agoUnit: 'minutes' | 'hours' | 'days'
  agoCount: number
  sort: number
  carrier: string
  carrierKey?: string | null
  carrierAccountId?: string | null
  lotId?: string | null
  lotRef?: string | null
  /** Tunis day of the lot (« 2026-11-30 »): a lot = one livreur + one day. */
  lotDay?: string | null
  brand: string
  channelName?: string | null
  boutiqueName?: string | null
  source: string
  /** Source technique (manual, shopify…) pour le registre d’actions. */
  sourceRaw?: string | null
  /** Canal pour le logo à côté de la ref. */
  channelKind?: 'shopify' | 'woocommerce' | 'manual' | 'pos' | 'other'
  products: ProductLine[]
  /** Total units (sum of line quantities) for the Articles cell. */
  unitsCount: number
  /** Paiement à la livraison (sinon déjà payée en ligne). */
  isCod?: boolean
  /** Appels sans contact (confirmation). */
  attemptCount?: number
  probableDuplicate?: boolean
  /** Probable kit without composition — blocked for prep/stock. */
  hasUndefinedKit?: boolean
  isFree?: boolean
  isLead?: boolean
  leadCampaign?: string | null
  origin?: OrderListItem['origin']
  freeReason?: string | null
  unreleasedReason?: 'address' | 'carrier' | 'stock' | null
  releasedToWarehouseAt?: string | null
  /** Au moins un produit non physique (carte cadeau…) dans la commande. */
  hasNonPhysical?: boolean
  /** Tous les produits sont non physiques : rien à expédier. */
  nonPhysicalOnly?: boolean
  attempts: Attempt[]
  /** Remarque livreur (imprimée). */
  notes: string
  internalNote?: string
  packageOpen?: boolean | null
  createdBy: string
  /** Présent si la boutique a modifié la commande après confirmation After Lead. */
  externalChangedAt?: string | null
  warehouseName?: string | null
  warehouseId?: string | null
  externalChangeSummary?: Record<string, unknown> | null
  /** Attente stock : confirmée (appel) vs non appelée. */
  confirmedAt?: string | null
  trackingNumber?: string | null
  /** When the order entered its current status (Âge column); falls back to its creation. */
  statusEnteredAt?: string | null
  carrierStatusRaw?: string | null
  deliveryAttempts?: number
  districtFallback?: string | null
  deliveryFee?: number | null
  shipmentSyncedAt?: string | null
  shipmentLastError?: string | null
  fulfillmentProvider?: string | null
  fulfillmentError?: string | null
  fulfillmentExternalId?: string | null
  fulfillmentStatusRaw?: string | null
  labelPrintedAt?: string | null
  printCount?: number
  stockHoldReason?: string | null
  scanLock?: { by: string | null; status: string } | null
  assignedCarrier?: { id: string; name: string; carrierKey: string } | null
  labelStale?: boolean
  afterLeadLabelOnIntigo?: boolean
  parcelWait?: Array<{
    templateId: string | null
    name: string
    qty: number
    reason: string | null
    variantId?: string | null
  }> | null
  blockReasons?: Array<'no_template' | 'carrier'>
  blockVariantId?: string | null
  stageId?: string | null
  stageName?: string | null
  stageNameI18n?: StageNameI18n | null
  stageStatus?: string | null
  stageColor?: string | null
  shortages?: Array<{
    variantId: string
    title: string
    sku: string | null
    need: number
    available: number
  }> | null
}

const LS_PAGE = 'orders.pageSize'
/** v4 : colonnes mockup Polaris (réf / date / client / téléphone / articles…). */
const LS_COLS_PREFIX = 'orders.visibleCols.v4.'
const LS_COLS_PREFIX_V3 = 'orders.visibleCols.v3.'
/** v2 : colonne Téléphone séparée, sans colonne Alertes (migré en v3). */
const LS_COLS_PREFIX_V2 = 'orders.visibleCols.v2.'
const PREF_TABS = 'orders.tabs'
const LS_COLLAPSED_LOTS = 'orders.collapsedLotKeys'
const LS_LOT_COLLAPSE_SEEN = 'orders.lotCollapseSeen'
const PAGE_SIZES = [25, 50, 100] as const
const HIGHLIGHT_MS = 4000
/** Poll only when SSE is down — keep ≥ 60s to limit idle DB egress. */
const REFRESH_MS = 90_000
/** A row that left the tab fades out for this long (the shared `lot-row-exit` motion lasts 150 ms). */
const ROW_LEAVE_MS = 200
/** Hover a tab this long before its first page is prefetched. */
const TAB_PREFETCH_DELAY_MS = 120
/** Per-order 409s arriving within this window share one "skipped" toast. */
const SKIPPED_TOAST_BATCH_MS = 300
const Q_DEBOUNCE_MS = 300

const STEPS_BASE: Array<{ id: Stage; key: MessageKey }> = [
  { id: 'all', key: 'orders.all' },
  { id: 'pending', key: 'orders.pending' },
  { id: 'rescheduled', key: 'orders.rescheduled' },
  { id: 'confirmed', key: 'orders.confirmed' },
  { id: 'fulfillment', key: 'orders.atFulfillment' },
  { id: 'stock', key: 'orders.stockShort' },
  { id: 'parcel', key: 'orders.parcelShort' },
  { id: 'packing', key: 'orders.packing' },
  { id: 'ready', key: 'orders.ready' },
  { id: 'shipped', key: 'orders.shipped' },
  { id: 'delivering', key: 'orders.inDeliveryNow' },
  { id: 'deliveryFailed', key: 'orders.deliveryFailed' },
  { id: 'delivered', key: 'orders.delivered' },
  { id: 'paid', key: 'orders.paidTab' },
  { id: 'returns', key: 'orders.returns' },
  { id: 'cancelled', key: 'orders.cancelled' },
]

const STATUS_KEY: Record<Status, MessageKey> = ORDER_UI_STATUS_LABEL_KEY

const STAGE_SET = new Set<string>([
  ...STEPS_BASE.map((s) => s.id),
  'unreachable',
  ...FLOW_TAB_IDS,
])

type ToggleColId =
  | 'client'
  | 'ref'
  | 'phone'
  | 'flags'
  | 'stockHold'
  | 'label'
  | 'assignedCarrier'
  | 'gov'
  | 'total'
  | 'products'
  | 'productNames'
  | 'status'
  | 'carrier'
  | 'lot'
  | 'brand'
  | 'created'
  | 'source'
  | 'createdBy'
  | 'updatedAt'
  | 'confirmedBy'
  | 'country'
  | 'paid'
  | 'paidAt'
  | 'discount'
  | 'transportCode'
  | 'comment'
  | 'email'
  | 'vat'
  | 'deliverAt'
  | 'tracking'
  | 'age'

/** Columns that stretch with the screen (weight) and the least width they keep (px). The rest keep their own width. */
const FLEX_COLUMNS: Record<string, { weight: number; min: number }> = {
  // Client holds name (+ nested phone ≤1600); phone is nowrap so min ≥ 170.
  client: { weight: 18, min: 170 },
  products: { weight: 22, min: 220 },
}

const MOCKUP_DEFAULT_COLS: ToggleColId[] = [
  'ref',
  'created',
  'client',
  'phone',
  'products',
  'gov',
  'total',
  'status',
  'flags',
]

/**
 * Pixel widths of the stretching columns for a table area of `boxW` px
 * (`reservedPx` = select + actions columns). Never goes below each column's
 * `min` — if the box is too narrow the table scrolls horizontally instead of
 * crushing Articles / Client.
 */
function flexibleColumnWidths(cols: Array<{ id: string; width: string }>, boxW: number, reservedPx: number): Map<string, string> {
  const out = new Map<string, string>()
  if (boxW <= 0) return out
  const flex = cols.filter((c) => FLEX_COLUMNS[c.id])
  if (!flex.length) return out
  const fixed = cols.filter((c) => !FLEX_COLUMNS[c.id]).reduce((n, c) => n + (c.width.endsWith('px') ? Number.parseInt(c.width, 10) : 0), 0)
  const room = Math.max(0, boxW - fixed - reservedPx)
  const weights = flex.reduce((n, c) => n + FLEX_COLUMNS[c.id]!.weight, 0)
  const minSum = flex.reduce((n, c) => n + FLEX_COLUMNS[c.id]!.min, 0)
  if (room <= minSum || weights <= 0) {
    for (const c of flex) out.set(c.id, `${FLEX_COLUMNS[c.id]!.min}px`)
    return out
  }
  const extra = room - minSum
  for (const c of flex) {
    const { weight, min } = FLEX_COLUMNS[c.id]!
    out.set(c.id, `${min + Math.floor((extra * weight) / weights)}px`)
  }
  return out
}

/** Statut of a cancelled row: « Annulée · <raison> » (the only place the list says « Annulée »). */
function cancelledStatusLabel(
  order: { status: string; cancelReason?: string | null },
  t: (key: MessageKey, params?: Record<string, string | number>) => string,
): string | null {
  if (!isDeadOrderStatus(order.status)) return null
  const key = cancelReasonLabelKey(order.cancelReason)
  return key ? t('ordersUi.cancelledWithReason', { reason: t(key) }) : t('ordersUi.cancelledChip')
}

const TOGGLE_COLS: Array<{
  id: ToggleColId
  key: MessageKey
  width: string
  align?: 'end'
  sticky?: boolean
  defaultOn: boolean
}> = [
  { id: 'ref', key: 'orders.col.order', width: '96px', sticky: true, defaultOn: true },
  { id: 'created', key: 'orders.col.date', width: '115px', defaultOn: true },
  { id: 'client', key: 'orders.col.client', width: '170px', defaultOn: true },
  { id: 'phone', key: 'orders.col.phone', width: '120px', defaultOn: true },
  { id: 'products', key: 'orders.col.articles', width: '220px', defaultOn: true },
  { id: 'productNames', key: 'orders.col.productNames', width: '140px', defaultOn: false },
  { id: 'gov', key: 'orders.col.governorate', width: '110px', defaultOn: true },
  { id: 'total', key: 'orders.col.total', width: '120px', align: 'end', defaultOn: true },
  { id: 'status', key: 'orders.col.status', width: '150px', defaultOn: true },
  { id: 'flags', key: 'ordersUi.col.flags', width: '128px', defaultOn: true },
  { id: 'stockHold', key: 'orders.col.stockHold', width: '136px', defaultOn: false },
  { id: 'assignedCarrier', key: 'livreur.col', width: '188px', defaultOn: false },
  { id: 'label', key: 'ship.col.label', width: '130px', defaultOn: false },
  { id: 'carrier', key: 'orders.col.carrier', width: '150px', defaultOn: false },
  { id: 'lot', key: 'orders.col.lot', width: '120px', defaultOn: false },
  { id: 'brand', key: 'orders.col.brand', width: '110px', defaultOn: false },
  { id: 'source', key: 'orders.col.source', width: '100px', defaultOn: false },
  { id: 'createdBy', key: 'orders.col.createdBy', width: '110px', defaultOn: false },
  { id: 'updatedAt', key: 'orders.col.updatedAt', width: '90px', defaultOn: false },
  { id: 'confirmedBy', key: 'orders.col.confirmedBy', width: '110px', defaultOn: false },
  { id: 'country', key: 'orders.col.country', width: '90px', defaultOn: false },
  { id: 'paid', key: 'orders.col.paid', width: '70px', defaultOn: false },
  { id: 'paidAt', key: 'orders.col.paidAt', width: '90px', defaultOn: false },
  { id: 'discount', key: 'orders.col.discount', width: '90px', align: 'end', defaultOn: false },
  { id: 'transportCode', key: 'orders.col.transportCode', width: '110px', defaultOn: false },
  { id: 'comment', key: 'orders.col.comment', width: '140px', defaultOn: false },
  { id: 'email', key: 'orders.col.email', width: '160px', defaultOn: false },
  { id: 'vat', key: 'orders.col.vat', width: '90px', defaultOn: false },
  { id: 'deliverAt', key: 'orders.col.deliverAt', width: '90px', defaultOn: false },
  { id: 'tracking', key: 'orders.col.tracking', width: '144px', defaultOn: false },
  { id: 'age', key: 'orders.col.age', width: '92px', defaultOn: false },
]

/** Statuses where the livreur can still be changed (before the parcel leaves). */
const LIVREUR_EDITABLE_STATUSES = new Set(['confirmed', 'stock', 'parcel', 'packing', 'ready', 'rescheduled', 'onHold'])

/** Sent to the carrier (« Prêt à expédier » with a tracking number): the livreur is fixed until the send is cancelled. */
function livreurSentLocked(order: { status: string; trackingNumber?: string | null }): boolean {
  return order.status === 'ready' && Boolean(order.trackingNumber)
}

const DEFAULT_VISIBLE = new Set(TOGGLE_COLS.filter((c) => c.defaultOn).map((c) => c.id))

function csvEscape(value: string | number | null | undefined): string {
  const s = value == null ? '' : String(value)
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

/** Flat cell value for CSV export (same columns as the visible table). */
function orderCsvCell(
  order: OrderRow,
  colId: ToggleColId,
  helpers: {
    statusLabel: string
    gov: string
    deadTotal: string
  },
): string {
  switch (colId) {
    case 'ref':
      return order.id
    case 'created':
      return order.date
    case 'client':
      return order.customer
    case 'phone':
      return order.phone
    case 'products':
      return String(order.unitsCount)
    case 'productNames':
      return order.products
        .filter((p) => p.name !== '…')
        .map((p) => (p.qty > 1 ? `${p.name} ×${p.qty}` : p.name))
        .join('; ')
    case 'gov':
      return helpers.gov || order.city
    case 'total':
      return isDeadOrderStatus(order.status) ? helpers.deadTotal : order.total
    case 'status':
      return helpers.statusLabel
    case 'flags':
      if (isDeadOrderStatus(order.status)) return ''
      return [
        order.probableDuplicate ? 'duplicate' : null,
        order.hasUndefinedKit ? 'kit' : null,
        order.scheduleHeld ? 'held' : null,
      ]
        .filter(Boolean)
        .join('; ')
    case 'stockHold':
      return (
        order.stockHoldReason ??
        (order.parcelWait?.length ? `parcel:${order.parcelWait.length}` : '')
      )
    case 'assignedCarrier':
      return order.assignedCarrier?.name ?? ''
    case 'label':
      return order.labelPrintedAt ? 'printed' : order.labelStale ? 'stale' : ''
    case 'carrier':
      return order.carrier
    case 'lot':
      return order.lotRef ?? order.lotId ?? ''
    case 'brand':
      return order.brand
    case 'source':
      return order.source
    case 'createdBy':
      return order.createdBy
    case 'updatedAt':
      return order.statusEnteredAt ?? ''
    case 'confirmedBy':
      return order.confirmedAt ?? ''
    case 'country':
      return 'TN'
    case 'paid':
      return order.isCod === false ? 'paid' : 'cod'
    case 'paidAt':
      return ''
    case 'discount':
      return order.discountLabel ?? String(order.discountAmount || '')
    case 'transportCode':
      return order.trackingNumber ?? ''
    case 'comment':
      return order.notes
    case 'email':
      return order.email
    case 'vat':
      return ''
    case 'deliverAt':
      return order.deliveryNotBefore ?? ''
    case 'tracking':
      return order.trackingNumber ?? ''
    case 'age':
      return `${order.agoCount} ${order.agoUnit}`
    default:
      return ''
  }
}

/**
 * Colonnes par défaut par onglet (simplifiées). Each set fits a 1366px screen with the sidebar open
 * (no horizontal scroll); tabs showing the Colis column drop Gouvernorat to make room.
 */
const STAGE_DEFAULT_COLS: Partial<Record<Stage, ToggleColId[]>> = {
  ready: ['ref', 'client', 'stockHold', 'assignedCarrier', 'gov', 'total', 'tracking', 'age'],
  packing: ['ref', 'client', 'stockHold', 'assignedCarrier', 'gov', 'total', 'age'],
  toPack: ['ref', 'client', 'stockHold', 'assignedCarrier', 'gov', 'total', 'age'],
  confirmed: ['ref', 'created', 'client', 'phone', 'assignedCarrier', 'total', 'stockHold', 'flags'],
  stock: ['ref', 'created', 'client', 'phone', 'products', 'total', 'stockHold', 'assignedCarrier', 'flags'],
  parcel: ['ref', 'created', 'client', 'phone', 'products', 'total', 'stockHold', 'assignedCarrier', 'flags'],
  awaitingStock: ['ref', 'created', 'client', 'phone', 'products', 'total', 'stockHold', 'assignedCarrier', 'flags'],
  awaitingParcel: ['ref', 'created', 'client', 'phone', 'products', 'total', 'stockHold', 'assignedCarrier', 'flags'],
  toPrepare: ['ref', 'created', 'client', 'phone', 'products', 'total', 'stockHold', 'assignedCarrier', 'flags'],
  notReleased: ['ref', 'created', 'client', 'phone', 'products', 'total', 'stockHold', 'assignedCarrier', 'flags'],
  releaseBlocked: ['ref', 'created', 'client', 'phone', 'products', 'total', 'stockHold', 'assignedCarrier', 'flags'],
  scheduled: ['ref', 'deliverAt', 'client', 'phone', 'products', 'total', 'assignedCarrier', 'flags'],
  toLabel: ['ref', 'created', 'client', 'phone', 'assignedCarrier', 'total', 'stockHold', 'flags'],
  toConfirm: [...MOCKUP_DEFAULT_COLS],
  inDelivery: ['ref', 'created', 'client', 'phone', 'gov', 'total', 'carrier', 'status', 'flags', 'age'],
  pending: [...MOCKUP_DEFAULT_COLS],
  rescheduled: [...MOCKUP_DEFAULT_COLS],
  shipped: ['ref', 'created', 'client', 'phone', 'gov', 'total', 'carrier', 'status', 'flags', 'age'],
  delivering: ['ref', 'created', 'client', 'phone', 'gov', 'total', 'carrier', 'status', 'flags', 'age'],
  deliveryFailed: ['ref', 'created', 'client', 'phone', 'gov', 'total', 'carrier', 'status', 'flags', 'age'],
  returns: ['ref', 'created', 'client', 'phone', 'gov', 'total', 'status', 'flags'],
}

/** Former defaults that overflowed at 1366px: a tab still saved with exactly these moves to the new default. */
const PREVIOUS_PRODUCTS_DEFAULT = ['client', 'products', 'total', 'stockHold', 'status', 'flags', 'created']
const PREVIOUS_WIDE_DEFAULT = ['client', 'products', 'gov', 'total', 'stockHold', 'status', 'flags', 'created']
const PREVIOUS_STAGE_DEFAULT_COLS: Partial<Record<Stage, string[][]>> = {
  ready: [
    ['client', 'products', 'stockHold', 'gov', 'total', 'status', 'flags', 'created'],
    ['client', 'total', 'lot', 'assignedCarrier', 'status', 'flags', 'created'],
    ['client', 'gov', 'total', 'lot', 'stockHold', 'status', 'flags', 'created'],
    ['client', 'total', 'lot', 'stockHold', 'status', 'flags', 'created'],
  ],
  packing: [['client', 'gov', 'total', 'lot', 'status', 'flags', 'created'], ['client', 'gov', 'total', 'lot', 'assignedCarrier', 'status', 'flags', 'created']],
  toPack: [['client', 'gov', 'total', 'lot', 'status', 'flags', 'created'], ['client', 'gov', 'total', 'lot', 'assignedCarrier', 'status', 'flags', 'created']],
  confirmed: [[...PREVIOUS_WIDE_DEFAULT, 'assignedCarrier']],
  toLabel: [[...PREVIOUS_WIDE_DEFAULT, 'assignedCarrier']],
  stock: [PREVIOUS_WIDE_DEFAULT, PREVIOUS_PRODUCTS_DEFAULT],
  parcel: [PREVIOUS_WIDE_DEFAULT, PREVIOUS_PRODUCTS_DEFAULT],
  awaitingStock: [PREVIOUS_WIDE_DEFAULT, PREVIOUS_PRODUCTS_DEFAULT],
  awaitingParcel: [PREVIOUS_WIDE_DEFAULT, PREVIOUS_PRODUCTS_DEFAULT],
  toPrepare: [PREVIOUS_WIDE_DEFAULT, PREVIOUS_PRODUCTS_DEFAULT],
  notReleased: [PREVIOUS_WIDE_DEFAULT, PREVIOUS_PRODUCTS_DEFAULT],
  releaseBlocked: [PREVIOUS_WIDE_DEFAULT, PREVIOUS_PRODUCTS_DEFAULT],
  inDelivery: [['client', 'gov', 'total', 'carrier', 'flags', 'created']],
  shipped: [['client', 'gov', 'total', 'carrier', 'flags', 'created']],
  delivering: [['client', 'gov', 'total', 'carrier', 'flags', 'created']],
  deliveryFailed: [['client', 'gov', 'total', 'carrier', 'flags', 'created']],
}

function isPreviousStageDefault(stage: Stage, cols: ReadonlySet<string>): boolean {
  const same = (previous: readonly string[], saved: ReadonlySet<string>) =>
    previous.length === saved.size && previous.every((id) => saved.has(id))
  if ((PREVIOUS_STAGE_DEFAULT_COLS[stage] ?? []).some((previous) => same(previous, cols))) return true
  // The Statut column used to be part of every default; it now shows in « Toutes » only.
  const current = STAGE_DEFAULT_COLS[stage]
  if (same(MOCKUP_DEFAULT_COLS, cols)) return true
  if (current && cols.has('status')) {
    const withoutStatus = new Set([...cols].filter((id) => id !== 'status'))
    if (same(current, withoutStatus)) return true
  }
  return false
}

function defaultColsForStage(stage: Stage): Set<ToggleColId> {
  const ids = STAGE_DEFAULT_COLS[stage]
  if (!ids?.length) return new Set(DEFAULT_VISIBLE)
  const next = new Set<ToggleColId>(ids)
  next.add('client')
  return next
}

function readLs<T>(key: string, fallback: T): T {
  try {
    if (key === LS_PAGE) {
      return (storageGet<number>('ordersPageSize') ?? fallback) as T
    }
    if (key === LS_COLLAPSED_LOTS) {
      return (storageGet<string[]>('ordersCollapsedLotKeys') ?? fallback) as T
    }
    if (key === LS_LOT_COLLAPSE_SEEN) {
      return (storageGet<string[]>('ordersLotCollapseSeen') ?? fallback) as T
    }
    if (key.startsWith(LS_COLS_PREFIX)) {
      const stage = key.slice(LS_COLS_PREFIX.length)
      return (storageGet<ToggleColId[]>('ordersVisibleCols', { suffix: stage }) ?? fallback) as T
    }
    return fallback
  } catch {
    return fallback
  }
}

function splitMoney(value: string) {
  const parts = value.split(' ')
  const currency = parts.length > 1 ? parts.pop() : undefined
  const amount = parts.join(' ')
  return { amount, currency, zero: amount === '0' || amount.startsWith('0.000') || amount.startsWith('0,000') }
}

function resolveChannelKind(item: {
  source?: string | null
  connection?: { provider?: string } | null
  salesChannel?: { integration?: string } | null
}): OrderRow['channelKind'] {
  return resolveOrderChannelKind(item)
}

function ChannelMark({ kind, origin }: { kind?: OrderRow['channelKind']; origin?: OrderRow['origin'] }) {
  const { t, locale } = useI18n()
  const originTitle = formatOrderOriginLine(origin, t, locale)
  const title =
    originTitle ||
    (kind === 'shopify'
      ? 'Shopify'
      : kind === 'woocommerce'
        ? 'WooCommerce'
        : kind === 'pos'
          ? 'POS'
          : kind === 'manual'
            ? t('orders.source.manual')
            : t('orders.filterChannel'))
  if (kind === 'shopify') {
    return (
      <span title={title} className="inline-flex size-3.5 shrink-0 items-center justify-center" aria-hidden>
        <svg viewBox="0 0 24 24" className="size-3.5" fill="#95BF47">
          <path d="M15.34 3.3c-.1-.04-.2-.04-.3 0-.02 0-2.9 2.12-2.9 2.12s-1.94-.62-2.07-.66c-.13-.04-.27-.02-.38.06L4.1 9.1c-.1.08-.16.2-.16.33l.9 10.7c.02.2.16.36.35.4l7.8 1.5c.1.02.2 0 .28-.06l6.4-4.7c.12-.09.19-.23.18-.38l-.9-12.2c0-.14-.08-.26-.2-.32-.7-.35-2.9-1.47-3.4-1.77zm-1.1 3.3 1.02 3.3s-.9-.3-1.95-.3c-1.55 0-1.63.1-1.63.1l-.55-1.88c.6-.4 1.9-1.22 3.1-1.22z" />
        </svg>
      </span>
    )
  }
  if (kind === 'woocommerce') {
    return (
      <span title={title} className="inline-flex size-3.5 shrink-0 items-center justify-center text-[#7F54B3]" aria-hidden>
        <svg viewBox="0 0 24 24" className="size-3.5" fill="currentColor">
          <path d="M2.5 6.5h2.1l2.4 9.3 2.5-9.3h2.2l2.5 9.3 2.4-9.3h2.1L14.8 18H12.5l-2.4-8.6L7.7 18H5.4L2.5 6.5zm15.2 0h2.1v11.5h-2.1V6.5z" />
        </svg>
      </span>
    )
  }
  if (kind === 'pos') {
    return (
      <span
        title={title}
        // typography-ignore: icon/badge glyph size
        className="inline-flex size-3.5 shrink-0 items-center justify-center rounded-[3px] bg-inverse text-[7px] font-medium leading-none text-on-inverse"
        aria-hidden
      >
        P
      </span>
    )
  }
  return (
    <span
      title={title}
      // typography-ignore: icon/badge glyph size
      className="inline-flex size-3.5 shrink-0 items-center justify-center rounded-[3px] bg-fill text-[7px] font-medium leading-none text-content-secondary"
      aria-hidden
    >
      M
    </span>
  )
}

function agoFrom(iso: string): Pick<OrderRow, 'agoUnit' | 'agoCount'> {
  const ms = Math.max(0, Date.now() - new Date(iso).getTime())
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 60) return { agoUnit: 'minutes', agoCount: minutes }
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return { agoUnit: 'hours', agoCount: hours }
  return { agoUnit: 'days', agoCount: Math.floor(hours / 24) }
}

function formatListDate(iso: string) {
  try {
    return new Date(iso).toLocaleString(appDateLocale('fr'), {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

function displayOrderId(item: OrderListItem) {
  /** Sans préfixe # — l’UI ajoute `#` à l’affichage. */
  const raw = item.externalNumber?.replace(/^#+/, '').trim()
  return raw || item.id
}

function unblockLinesOf(order: OrderRow | null): UnblockLine[] {
  if (!order) return []
  return order.products
    .filter((p) => Boolean(p.variantId) && p.name !== '…')
    .map((p) => ({
      variantId: p.variantId!,
      qty: p.qty || 1,
      name: p.variant ? `${p.name} · ${p.variant}` : p.name,
    }))
}

function mapListItem(item: OrderListItem): OrderRow {
  const ago = agoFrom(item.createdAt)
  const products: ProductLine[] = productsFromLinesSummary(item, moneyLabel)
  const unitsCount =
    item.linesSummary.qty ||
    products.reduce((sum, p) => sum + (p.name === '…' ? 0 : p.qty || 0), 0)
  return {
    id: displayOrderId(item),
    internalId: item.id,
    customer: item.customerName || '—',
    phone: item.phone || '',
    email: '',
    city: item.city || '—',
    governorate: item.governorate || null,
    address: item.address || '',
    status: (API_TO_UI_STATUS[item.status] as Status) || 'pending',
    cancelReason: item.cancelReason ?? null,
    cancelMeta: item.cancelMeta ?? null,
    codValue: resolveCodTotal({ total: item.total, shippingFee: item.shippingFee }).total,
    total: moneyLabel(
      resolveCodTotal({ total: item.total, shippingFee: item.shippingFee }).total,
      item.currency,
    ),
    fee: moneyLabel(
      resolveCodTotal({ total: item.total, shippingFee: item.shippingFee }).fee,
      item.currency,
    ),
    subtotalLabel: moneyLabel(item.linesSubtotal ?? 0, item.currency),
    discountAmount: item.discount ?? 0,
    discountLabel: item.discountLabel ?? null,
    discountText: (item.discount ?? 0) > 0 ? `−${moneyLabel(item.discount ?? 0, item.currency)}` : '—',
    date: formatListDate(item.createdAt),
    createdAt: item.createdAt,
    ...ago,
    sort: new Date(item.createdAt).getTime(),
    carrier: orderCarrierName(item, '') || '—',
    carrierKey: item.assignedCarrier?.carrierKey ?? item.carrierAccount?.carrierKey ?? item.carrier ?? null,
    carrierAccountId: item.carrierAccountId ?? item.carrierAccount?.id ?? null,
    lotId: item.lotId ?? item.lot?.id ?? null,
    lotRef: item.lot?.ref ?? null,
    lotDay: item.lot?.day ?? null,
    brand: item.salesChannel?.name ?? item.connection?.name ?? '—',
    channelName: item.salesChannel?.name ?? null,
    boutiqueName: item.boutique?.name ?? null,
    source: item.connection?.name || item.source || '—',
    sourceRaw: item.source || null,
    channelKind: resolveChannelKind(item),
    products,
    unitsCount,
    isCod: item.isCod,
    attemptCount: item.attemptCount ?? 0,
    deliveryNotBefore: item.deliveryNotBefore ?? null,
    scheduleHeld: Boolean(item.scheduleHeld),
    probableDuplicate: Boolean(item.probableDuplicate),
    hasUndefinedKit: Boolean(item.hasUndefinedKit),
    isFree: Boolean(item.isFree),
    isLead: Boolean(item.isLead),
    leadCampaign: item.leadCampaign ?? null,
    origin: item.origin ?? null,
    freeReason: item.freeReason ?? null,
    unreleasedReason: item.unreleasedReason ?? null,
    releasedToWarehouseAt: item.releasedToWarehouseAt ?? null,
    hasNonPhysical: Boolean(item.linesSummary.hasNonPhysical),
    nonPhysicalOnly: Boolean(item.linesSummary.nonPhysicalOnly),
    attempts: [],
    notes: item.deliveryNote?.trim() || '',
    internalNote: item.internalNote?.trim() || '',
    packageOpen: item.packageOpen ?? null,
    createdBy: '—',
    externalChangedAt: item.externalChangedAt,
    warehouseName: item.warehouse?.name ?? null,
    warehouseId: item.warehouse?.id ?? null,
    confirmedAt: item.confirmedAt ?? null,
    trackingNumber: item.trackingNumber ?? null,
    statusEnteredAt: item.statusEnteredAt ?? null,
    carrierStatusRaw: item.carrierStatusRaw ?? null,
    deliveryAttempts: item.deliveryAttempts ?? 0,
    districtFallback: item.carrierDistrictFallback ?? null,
    deliveryFee: item.deliveryFee ?? null,
    shipmentSyncedAt: item.shipmentSyncedAt ?? null,
    shipmentLastError: item.shipmentLastError ?? null,
    fulfillmentProvider: item.fulfillmentProvider ?? null,
    fulfillmentError: item.fulfillmentError ?? null,
    fulfillmentExternalId: item.fulfillmentExternalId ?? null,
    fulfillmentStatusRaw: item.fulfillmentStatusRaw ?? null,
    labelPrintedAt: item.labelPrintedAt ?? null,
    printCount: item.printCount ?? 0,
    stockHoldReason: item.stockHoldReason ?? null,
    scanLock: item.scanLock ?? null,
    assignedCarrier: item.assignedCarrier ?? null,
    labelStale: Boolean(item.labelStale),
    afterLeadLabelOnIntigo: Boolean(item.afterLeadLabelOnIntigo),
    parcelWait: item.parcelWait ?? null,
    blockReasons: item.blockReasons ?? [],
    blockVariantId: item.blockVariantId ?? item.parcelWait?.find((w) => w.reason === 'NO_TEMPLATE')?.variantId ?? null,
    shortages: item.shortages ?? null,
    stageId: item.stageId ?? null,
    stageName: item.stageName ?? null,
    stageNameI18n: item.stageNameI18n ?? null,
    stageStatus: item.stageStatus ?? item.status,
    stageColor: item.stageColor ?? null,
  }
}

function createdFromForPreset(preset: DatePreset): string | undefined {
  if (preset === 'all') return undefined
  const now = new Date()
  if (preset === 'today') {
    now.setHours(0, 0, 0, 0)
    return now.toISOString()
  }
  const days = preset === '7d' ? 7 : 30
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()
}

function parseStage(raw: string | null): Stage {
  if (raw && STAGE_SET.has(raw)) return raw as Stage
  return 'all'
}

function parseDatePreset(raw: string | null): DatePreset {
  if (raw === 'today' || raw === '7d' || raw === '30d') return raw
  return 'all'
}

function parsePageSize(raw: string | null, fallback: (typeof PAGE_SIZES)[number]): (typeof PAGE_SIZES)[number] {
  const n = Number(raw)
  if ((PAGE_SIZES as readonly number[]).includes(n)) return n as (typeof PAGE_SIZES)[number]
  return fallback
}

function emptyCounts(): Record<Stage, number> {
  return {
    all: 0,
    pending: 0,
    confirmed: 0,
    fulfillment: 0,
    stock: 0,
    parcel: 0,
    packing: 0,
    ready: 0,
    rescheduled: 0,
    shipped: 0,
    delivering: 0,
    deliveryFailed: 0,
    delivered: 0,
    returnPending: 0,
    cancelled: 0,
    returnReceived: 0,
    paid: 0,
    returns: 0,
    unreachable: 0,
    storePickup: 0,
    returnRequested: 0,
    exchangeRequested: 0,
    returnQc: 0,
    onHold: 0,
    partiallyDelivered: 0,
    lost: 0,
    toConfirm: 0,
    awaitingStock: 0,
    awaitingParcel: 0,
    toPrepare: 0,
    notReleased: 0,
    releaseBlocked: 0,
    scheduled: 0,
    toPack: 0,
    toLabel: 0,
    inDelivery: 0,
  }
}

function mapCounts(res: OrdersCountsResponse): Record<Stage, number> {
  const counts = emptyCounts()
  counts.all = res.all
  counts.returns = res.returns
  counts.notReleased = res.confirmedUnreleased ?? 0
  counts.toPrepare = res.confirmedReleased ?? counts.toPrepare
  counts.releaseBlocked = res.releaseBlocked ?? 0
  counts.scheduled = res.scheduled ?? 0
  for (const [api, n] of Object.entries(res.byStatus) as Array<[OrderStatusApi, number]>) {
    const ui = API_TO_UI_STATUS[api] as Status | undefined
    if (ui) counts[ui] = n
  }
  return counts
}

function stageToApiStatus(
  stage: Stage,
  flowDefs: readonly OrderFlowTabDef[],
): string | undefined {
  if (stage === 'all') return undefined
  if (stage === 'returns') return 'returns'
  const flow = flowDefs.find((tab) => tab.id === stage)
  if (flow) return flow.statuses.join(',')
  return UI_TO_API_STATUS[stage as Status]
}

/** Tooltip around a tab chip (only when the tab has something to explain). */
function TabTip({ tip, children }: { tip: string | null; children: ReactElement }) {
  if (!tip) return children
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{tip}</TooltipContent>
    </Tooltip>
  )
}

/** Compteur d’onglet : badge `formatBadgeCount` ; `null` tant que les compteurs du filtre arrivent. */
function PulseCount({
  value,
  exactLabel,
  className,
}: {
  value: number | null
  /** Full locale count for title (e.g. « 1 248 ») when the badge is capped. */
  exactLabel?: string
  className?: string
}) {
  if (value === null) {
    return (
      <span className={className} aria-hidden>
        <Skeleton className="h-2 w-2.5 rounded-sm" />
      </span>
    )
  }
  const badge = formatBadgeCount(value)
  if (!badge) return null
  return (
    <span title={exactLabel} aria-hidden>
      <RollingNumber value={badge} className={className} />
    </span>
  )
}

/** Orange badge: the printed label no longer matches the order's carrier. */
function StaleLabelBadge({ label }: { label: string }) {
  return (
    <span
      className="inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-warning-soft px-1.5 text-body-xs text-warning-strong"
      title={label}
    >
      <Printer className="size-3" aria-hidden />
      {label}
    </span>
  )
}

/** Estimated height of an order row before it is measured (density « list » = 48 px). */
const ORDER_ROW_ESTIMATE_PX = 48

/** Row handlers: stable identities (they read the page's latest closures through a ref). */
type OrderRowApi = {
  armHoverPreview: (order: OrderRow, event: React.MouseEvent<HTMLTableRowElement>) => void
  clearHoverPreview: () => void
  openOrderDrawer: (internalId: string) => void
  toggleOne: (id: string, shiftKey: boolean) => void
  reload: () => void
  selectNextStatus: (order: OrderRow, entry: NextStatusEntry) => void
  executeOrderAction: (action: OrderAction, orderId: string) => void
  removeParcelFromLot: (order: OrderRow) => void
}

/** Display values the page derives per order; cached per order object until settings/locale change. */
type OrderRowDerived = {
  actions: OrderAction[]
  quickActions: OrderAction[]
  nextStatuses: NextStatusEntry[]
  flags: OrderFlag[]
  age: { label: string; tone: OrderAgeTone; title: string }
  dateLabel: string
}

/** Table-wide values shared by every row (memoised by the page). */
type OrderRowEnv = {
  activeCols: ReadonlyArray<(typeof TOGGLE_COLS)[number]>
  showRef: boolean
  /** ≤1600: phone nests under the client name (Tél. column hidden). */
  phoneUnderClient: boolean
  rowsStale: boolean
  motionEnabled: boolean
  parcelOnly: boolean
  token: string | null
  carrierEditable: boolean
  selectColWidthPx: number
  t: ReturnType<typeof useI18n>['t']
  stageLabel: ReturnType<typeof useStageLabel>
  govLabel: ReturnType<typeof useGovernorateLabel>
}

function OrderMobileCard({
  order,
  derived,
  govLabel,
  stageLabel,
  t,
  onOpen,
}: {
  order: OrderRow
  derived: OrderRowDerived
  govLabel: ReturnType<typeof useGovernorateLabel>
  stageLabel: ReturnType<typeof useStageLabel>
  t: ReturnType<typeof useI18n>['t']
  onOpen: () => void
}) {
  const money = splitMoney(order.total)
  const statusLabel = cancelledStatusLabel(order, t) ?? orderListStatusLabel(order, t, stageLabel, UI_TO_API_STATUS)
  const firstProduct = order.products.find((p) => p.name !== '…')
  return (
    <button
      type="button"
      role="listitem"
      onClick={onOpen}
      className="flex w-full flex-col gap-1 border-b border-surface-border-subtle px-3 py-3 text-start transition-colors hover:bg-surface-hover active:bg-surface-hover"
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className={cn('min-w-0 truncate text-heading-md', dt.primary)}>#{order.id}</span>
        <span className="max-w-[45%] shrink">
          <OrderStatusPill
            label={statusLabel}
            tone={orderRowStatusTone(order)}
            color={order.stageColor}
            status={UI_TO_API_STATUS[order.status] ?? 'PENDING'}
            next={[]}
            title={isDeadOrderStatus(order.status) ? cancelledListTooltip(order.cancelMeta, order.cancelReason, t) : undefined}
          />
        </span>
        <span className="ms-auto shrink-0">
          <OrderTotalCell
            amount={money.amount}
            currency={money.currency}
            zero={money.zero}
            cod={order.isCod !== false}
            dead={isDeadOrderStatus(order.status)}
            original={order.total}
          />
        </span>
      </div>
      <p className="flex min-w-0 items-center gap-1.5 text-body-sm text-content-secondary">
        <span className="truncate">{order.customer}</span>
        <span aria-hidden>·</span>
        <span className="truncate">{govLabel(order.governorate) || (order.city !== '—' ? order.city : '')}</span>
        <span aria-hidden>·</span>
        <span className="shrink-0 tabular-nums">{derived.dateLabel}</span>
      </p>
      {firstProduct ? (
        <div className="min-w-0">
          <OrderLineSummary
            density="compact"
            product={
              splitLineTitle(firstProduct.name, firstProduct.variant, t('orders.productLine')).product
            }
            variant={
              firstProduct.variant && !/^default(\s*title)?$/i.test(firstProduct.variant.trim())
                ? firstProduct.variant
                : splitLineTitle(firstProduct.name, firstProduct.variant, t('orders.productLine')).variant
            }
            qty={firstProduct.qty}
            packDisplay={linePackDisplay({
              quantity: firstProduct.qty,
              unitPrice: firstProduct.unitPrice ?? 0,
              discountPct: firstProduct.discountPct,
              unitsPerItem: firstProduct.unitsPerItem,
            })}
            imageUrl={firstProduct.imageUrl}
            trailing={
              order.products.filter((p) => p.name !== '…').length > 1 ? (
                <span className="inline-flex h-5 items-center rounded-md bg-surface-secondary px-1.5 text-body-xs font-medium text-content-secondary tabular-nums">
                  +{order.products.filter((p) => p.name !== '…').length - 1}
                </span>
              ) : null
            }
          />
        </div>
      ) : null}
    </button>
  )
}

const OrderListRow = memo(function OrderListRow({
  order,
  derived,
  selected,
  highlighted,
  fresh,
  leaving,
  exiting,
  groupKey,
  rowIndex,
  prepack,
  livreurTargets,
  env,
  api,
}: {
  order: OrderRow
  derived: OrderRowDerived
  selected: boolean
  highlighted: boolean
  fresh: boolean
  leaving: boolean
  exiting: boolean
  groupKey: string | null
  rowIndex: number
  prepack: Parameters<typeof buildColisChip>[0]['prepack']
  /** Multi-selection the livreur popover edits when this row is part of it (null otherwise). */
  livreurTargets: { ids: string[]; orders: OrderRow[] } | null
  env: OrderRowEnv
  api: OrderRowApi
}) {
  const { t, stageLabel, govLabel, motionEnabled } = env
  const money = splitMoney(order.total)
  const productItems = order.products
    .filter((p) => p.name !== '…')
    .map((p) => ({
      name: p.name,
      qty: p.qty,
      imageUrl: p.imageUrl,
      variant: p.variant,
      unitPrice: p.price || undefined,
      unitPriceNum: p.unitPrice,
      nonPhysical: p.nonPhysical,
      unitsPerItem: p.unitsPerItem,
      discountPct: p.discountPct,
    }))
  const articlesMixed = Boolean(order.hasNonPhysical && !order.nonPhysicalOnly)
  const rowExiting = exiting || leaving
  return (
    <DataTableRow
      selected={selected}
      onMouseEnter={(event) => api.armHoverPreview(order, event)}
      onMouseLeave={api.clearHoverPreview}
      onMouseOver={(event) => {
        if (
          event.target instanceof Element &&
          event.target.closest('button,a,input,[role=img],[data-slot=hover-card-content]')
        ) {
          api.clearHoverPreview()
        }
      }}
      onOpen={() => {
        api.clearHoverPreview()
        api.openOrderDrawer(order.internalId)
      }}
      className={cn(
        highlighted && 'bg-warning-soft',
        fresh && ['motion-row-enter', 'motion-row-highlight'],
        groupKey && !rowExiting && motionEnabled && 'lot-row-enter',
        rowExiting && motionEnabled && 'lot-row-exit',
        leaving && !motionEnabled && 'pointer-events-none opacity-40',
        'data-[state=selected]:bg-[var(--dt-selected)] data-[state=selected]:[&>td]:!bg-[var(--dt-selected)]',
      )}
      style={
        groupKey && !rowExiting && motionEnabled
          ? { animationDelay: `${Math.min(rowIndex, 10) * 18}ms` }
          : undefined
      }
    >
      <DataTableCell sticky stickyLeft={0}>
        <div className={cn('flex items-center', groupKey ? 'justify-start ps-3' : 'justify-center')}>
          <input
            type="checkbox"
            checked={selected}
            disabled={env.rowsStale}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) =>
              api.toggleOne(order.internalId, e.nativeEvent instanceof MouseEvent ? e.nativeEvent.shiftKey : false)
            }
            aria-label={order.id}
            data-order-status={order.status}
            className="size-3.5 shrink-0 accent-inverse disabled:opacity-40 dark:accent-neutral-100"
          />
        </div>
      </DataTableCell>
      {env.activeCols.map((col) => (
        <DataTableCell
          key={col.id}
          align={col.align}
          sticky={col.sticky}
          stickyLeft={col.sticky ? env.selectColWidthPx : undefined}
        >
          {col.id === 'client' ? (
            <OrderClientCell
              name={order.customer}
              orderNumber={env.showRef ? undefined : order.id}
              channel={env.showRef ? undefined : <ChannelMark kind={order.channelKind} origin={order.origin} />}
              phone={env.phoneUnderClient ? order.phone || undefined : undefined}
              className={cn(groupKey && 'ps-6')}
              onOpen={() => api.openOrderDrawer(order.internalId)}
            />
          ) : col.id === 'ref' ? (
            <OrderRefCell
              id={order.id}
              channel={<ChannelMark kind={order.channelKind} origin={order.origin} />}
              onOpen={() => api.openOrderDrawer(order.internalId)}
            />
          ) : col.id === 'phone' ? (
            <OrderPhoneCell phone={order.phone} />
          ) : col.id === 'flags' ? (
            <OrderFlagsCell flags={derived.flags} />
          ) : col.id === 'stockHold' ? (
            <div className="flex flex-col items-start gap-1">
              <OrderColisStockChip
                chip={buildColisChip({
                  parcelOnly: env.parcelOnly,
                  status: order.status,
                  parcelWait: order.parcelWait,
                  shortages: order.shortages,
                  stockHoldReason: order.stockHoldReason,
                  prepack,
                  t,
                })}
              />
              {order.scanLock ? (
                <span
                  className="inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-warning-soft px-1.5 text-body-xs text-warning-strong"
                  title={scanLockText(t, order.scanLock)}
                >
                  <Lock className="size-3" aria-hidden />
                  {scanLockText(t, order.scanLock)}
                </span>
              ) : null}
              {order.labelStale ? <StaleLabelBadge label={t('orderCarrier.stale')} /> : null}
              {order.afterLeadLabelOnIntigo ? <StaleLabelBadge label={t('orderCarrier.afterLeadOnIntigo')} /> : null}
            </div>
          ) : col.id === 'label' ? (
            <span
              className={cn(
                'inline-flex h-5 items-center rounded-full px-2 text-body-xs',
                order.labelStale
                  ? 'bg-warning-soft text-warning-strong'
                  : order.labelPrintedAt
                    ? 'bg-success-soft text-success-strong'
                    : 'bg-fill text-content',
              )}
            >
              {order.labelStale
                ? t('ship.col.label.reprint')
                : order.labelPrintedAt
                  ? t('ship.col.label.printed')
                  : t('ship.col.label.todo')}
            </span>
          ) : col.id === 'assignedCarrier' ? (
            (() => {
              const sentLocked = livreurSentLocked(order)
              const editable = LIVREUR_EDITABLE_STATUSES.has(order.status) && !sentLocked
              if (!order.assignedCarrier) {
                return (
                  <span className={cn('text-heading-md', dt.secondary)} title={t('livreur.col.pending')}>
                    —
                  </span>
                )
              }
              const targets = livreurTargets ? livreurTargets.orders : [order]
              return (
                <div className="flex min-w-0 flex-col items-start gap-1">
                  {editable && env.token && env.carrierEditable ? (
                    <LivreurPopover
                      token={env.token}
                      orderIds={livreurTargets ? livreurTargets.ids : [order.internalId]}
                      currentId={order.assignedCarrier.id}
                      governorates={targets.map((o) => o.governorate)}
                      labelPrinted={Boolean(order.labelPrintedAt)}
                      ariaLabel={t('orderCarrier.edit.aria', { ref: order.id })}
                      onChanged={api.reload}
                      triggerClassName="max-w-full rounded-full"
                    >
                      <LivreurChip carrier={order.assignedCarrier} editable />
                    </LivreurPopover>
                  ) : sentLocked ? (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="inline-flex max-w-full cursor-default">
                          <LivreurChip carrier={order.assignedCarrier} />
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>
                        {t('lot.sentLocked', { carrier: order.assignedCarrier.name })}
                      </TooltipContent>
                    </Tooltip>
                  ) : (
                    <LivreurChip carrier={order.assignedCarrier} />
                  )}
                  <span className={cn('text-body-xs', dt.secondary)}>
                    {order.assignedCarrier.carrierKey === 'intigo'
                      ? t('orderDrawer.bordereauIntigo')
                      : t('orderDrawer.bordereauAfterLead')}
                  </span>
                  <IntigoParcelChip
                    carrierKey={order.assignedCarrier.carrierKey}
                    trackingNumber={order.trackingNumber}
                    shipmentLastError={order.shipmentLastError}
                    onRetry={
                      order.shipmentLastError
                        ? () => {
                            if (!env.token) return
                            void retryIntigoCreate(env.token, order.internalId).then(() => api.reload())
                          }
                        : undefined
                    }
                  />
                  {order.labelStale ? <StaleLabelBadge label={t('orderCarrier.stale')} /> : null}
                  {order.afterLeadLabelOnIntigo ? <StaleLabelBadge label={t('orderCarrier.afterLeadOnIntigo')} /> : null}
                </div>
              )
            })()
          ) : col.id === 'gov' ? (
            <span
              className={cn('block max-w-full truncate text-body-md font-normal', dt.secondary)}
              title={[govLabel(order.governorate), order.city !== '—' ? order.city : null].filter(Boolean).join(' · ')}
            >
              {govLabel(order.governorate) || order.city}
            </span>
          ) : col.id === 'total' ? (
            <OrderTotalCell
              amount={money.amount}
              currency={money.currency}
              zero={money.zero}
              cod={order.isCod !== false}
              dead={isDeadOrderStatus(order.status)}
              original={order.total}
            />
          ) : col.id === 'products' ? (
            articlesMixed ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex min-w-0 max-w-full">
                    <OrderArticlesCell
                      items={productItems}
                      count={order.unitsCount}
                      lineCount={order.products.length}
                      totalAmount={money.amount}
                      currency={money.currency || 'TND'}
                    />
                  </span>
                </TooltipTrigger>
                <TooltipContent>{t('ordersUi.list.mixedPhysical')}</TooltipContent>
              </Tooltip>
            ) : (
              <OrderArticlesCell
                items={productItems}
                count={order.unitsCount}
                lineCount={order.products.length}
                totalAmount={money.amount}
                currency={money.currency || 'TND'}
              />
            )
          ) : col.id === 'productNames' ? (
            <span className={cn('text-body-md font-normal', dt.truncate, order.products.length ? dt.primary : dt.tertiary)} title={order.products.map((p) => p.name).join(', ')}>
              {order.products.length ? order.products.filter((p) => p.name !== '…').map((p) => p.name).join(', ') : '—'}
            </span>
          ) : col.id === 'status' ? (
            <div className="flex flex-wrap items-center gap-1">
              <OrderStatusPill
                label={cancelledStatusLabel(order, t) ?? orderListStatusLabel(order, t, stageLabel, UI_TO_API_STATUS)}
                tone={orderRowStatusTone(order)}
                status={UI_TO_API_STATUS[order.status] ?? 'PENDING'}
                next={derived.nextStatuses}
                onSelect={(entry) => api.selectNextStatus(order, entry)}
                title={isDeadOrderStatus(order.status) ? cancelledListTooltip(order.cancelMeta, order.cancelReason, t) : undefined}
              />
            </div>
          ) : col.id === 'carrier' ? (
            order.status === 'fulfillment' ? (
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="w-fit rounded bg-info-soft px-1.5 py-0.5 text-body-xs text-info-strong">
                  Shipper
                </span>
                <span className={cn('truncate text-body-sm', dt.secondary)}>
                  {order.fulfillmentExternalId ? `#${order.fulfillmentExternalId}` : '—'}
                  {order.fulfillmentStatusRaw ? ` · ${order.fulfillmentStatusRaw}` : ''}
                </span>
              </span>
            ) : (
              <span className={cn('text-heading-md', dt.truncate, dt.secondary)} title={carrierDisplay(order.carrier, t('lots.noCarrier'))}>{carrierDisplay(order.carrier, t('lots.noCarrier'))}</span>
            )
          ) : col.id === 'lot' ? (
            order.lotRef ? (
              <span className={cn('text-body-md', dt.truncate, dt.secondary)}>{order.lotRef}</span>
            ) : (
              <span className={cn('text-body-md', dt.secondary)}>—</span>
            )
          ) : col.id === 'brand' ? (
            <span className={cn('text-heading-md', dt.truncate, dt.secondary)} title={order.brand}>{order.brand}</span>
          ) : col.id === 'created' || col.id === 'updatedAt' ? (
            <CellDate
              label={col.id === 'created' ? derived.dateLabel : order.date}
              title={col.id === 'created' ? formatAppDateTime(order.createdAt) : order.date}
            />
          ) : col.id === 'source' ? (
            <span className={cn('text-body-md', dt.truncate, dt.secondary)}>{order.source}</span>
          ) : col.id === 'createdBy' ? (
            <span className={cn('text-body-md', dt.truncate, dt.secondary)}>{order.createdBy}</span>
          ) : col.id === 'confirmedBy' ? (
            <span className={cn('text-body-md', dt.tertiary)}>—</span>
          ) : col.id === 'country' ? (
            <span className={cn('text-body-md', dt.secondary)}>{t('orders.col.tunisia')}</span>
          ) : col.id === 'paid' ? (
            <span className={cn('text-body-md', dt.secondary)}>
              {order.status === 'paid' ? t('orders.col.yes') : t('orders.col.no')}
            </span>
          ) : col.id === 'paidAt' ? (
            <span className={cn('text-body-md', dt.tertiary)}>{order.status === 'paid' ? order.date : '—'}</span>
          ) : col.id === 'discount' ? (
            <span className={cn('text-body-md', order.discountAmount > 0 ? dt.secondary : dt.tertiary, dt.nums)}>{order.discountText}</span>
          ) : col.id === 'transportCode' ? (
            <span className={cn('font-mono text-body-sm', dt.tertiary)}>—</span>
          ) : col.id === 'tracking' ? (
            <OrderTrackingCell value={order.trackingNumber} />
          ) : col.id === 'age' ? (
            <OrderAgeCell {...derived.age} />
          ) : col.id === 'comment' ? (
            <span className={cn('text-heading-md', dt.truncate, order.notes ? dt.secondary : dt.tertiary)} title={order.notes || undefined}>
              {order.notes || '—'}
            </span>
          ) : col.id === 'email' ? (
            <span className={cn('text-heading-md', dt.truncate, dt.secondary)} title={order.email}>{order.email}</span>
          ) : col.id === 'deliverAt' ? (
            order.deliveryNotBefore ? (
              <span className={cn('text-body-md', dt.nums, order.scheduleHeld ? dt.primary : dt.secondary)}>
                {shortDate(order.deliveryNotBefore)}
              </span>
            ) : (
              <span className={cn('text-body-md', dt.tertiary)}>—</span>
            )
          ) : col.id === 'vat' ? (
            <span className={cn('text-body-md', dt.tertiary)}>—</span>
          ) : null}
        </DataTableCell>
      ))}
      <DataTableCell
        stickyEnd
        className="z-[4] w-9 min-w-9 max-w-9 overflow-visible px-0 text-end align-middle"
      >
        <div className="relative inline-flex w-full justify-center">
          <RowQuickActions
            actions={derived.quickActions}
            onRun={(a) => api.executeOrderAction(a, order.internalId)}
          />
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={t('orders.actions')}
              className="inline-flex size-8 items-center justify-center rounded-lg text-content-secondary hover:bg-fill-hover hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 data-[state=open]:bg-fill"
            >
              <MoreHorizontal className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[200px]">
              {derived.actions.map((a) => {
                const Icon = ORDER_ACTION_ICON[a.icon]
                return (
                  <DropdownMenuItem
                    key={a.id}
                    variant={a.destructive ? 'destructive' : undefined}
                    onSelect={() => api.executeOrderAction(a, order.internalId)}
                  >
                    <Icon aria-hidden />
                    {a.label}
                  </DropdownMenuItem>
                )
              })}
              {order.lotId && order.status === 'ready' ? (
                <DropdownMenuItem onSelect={() => api.removeParcelFromLot(order)} title={t('lot.removeFromLotHint')}>
                  <Undo2 aria-hidden />
                  {t('lot.removeFromLot')}
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </DataTableCell>
    </DataTableRow>
  )
})

export function OrdersRichPage() {
  const { t, locale } = useI18n()
  const govLabel = useGovernorateLabel()
  const stageLabel = useStageLabel()
  const { token, user } = useAuth()
  const navigate = useNavigate()
  /** Tablet only: strip = Toutes + active; rest in « Plus ». Phone: horizontal scroller, all tabs. */
  const belowMd = useBelowMd()
  const below1280 = useBelow1280()
  const atMost1600 = useAtMost1600()
  const compactTabs = useBelowLg() && !belowMd
  const manageApps = hasUiPermission('orders.edit')
  const { can } = useMyAccess(token)
  const orderAccess = orderAccessFromCan(can)
  const canForcePrepare = can('warehouse.prep.manual_confirm')
  const canCreateOrder = can('orders.create')
  const canExportOrders = can('orders.export')
  const canImportLeads = can('orders.import_leads')
  const canPickTemplate = can('warehouse.ready.plan')
  const canShelfRelease = can('warehouse.ready.plan') || can('inventory.adjust')
  const canShippingUnblock = can('shipping.scan') || can('orders.edit')
  const carrierEditable = can('orders.change_carrier')
  const [searchParams, setSearchParams] = useSearchParams()

  const savedPageSize = (() => {
    const saved = readLs<number>(LS_PAGE, 25)
    return (PAGE_SIZES as readonly number[]).includes(saved) ? (saved as (typeof PAGE_SIZES)[number]) : 25
  })()

  const stageParam = parseStage(searchParams.get('status') ?? searchParams.get('stage'))
  const stockKindRaw = searchParams.get('stockKind')
  const stockKind =
    stockKindRaw === 'confirmed' || stockKindRaw === 'uncalled' ? stockKindRaw : 'all'
  const query = searchParams.get('q') ?? ''
  const pageIndex = Math.max(0, (Number(searchParams.get('page')) || 1) - 1)
  const pageSize = parsePageSize(searchParams.get('pageSize'), savedPageSize)
  const brandFilter = useStoreScope()
  const boutiqueId = brandFilter.boutiqueId ?? searchParams.get('boutiqueId') ?? 'all'
  const salesChannelId = searchParams.get('salesChannelId') ?? 'all'
  const city = searchParams.get('governorate') ?? 'all'
  const lotRefFilter = searchParams.get('lotRef') ?? ''
  const leadImportBatchId = searchParams.get('leadImportBatchId') ?? ''
  const leadCampaign = searchParams.get('leadCampaign') ?? ''
  const confirmationFilter = searchParams.get('tag') === 'confirmation:shipper' ? 'shipper' : 'all'
  const freeFilter = searchParams.get('free') === '1'
  const newestFirst = (searchParams.get('sortDir') ?? 'desc') !== 'asc'
  const datePreset = parseDatePreset(searchParams.get('datePreset'))
  const queryScope = useQueryScope()
  const [kpiRange, setKpiRange] = useDateRangeUrl('today')
  const kpiPeriod = kpiRange.preset
  const [kpiSource, setKpiSource] = useState<'all' | 'shop' | 'leads'>('all')
  const kpiDashFilters = useMemo(
    () => ({
      preset: kpiRange.preset,
      from: kpiRange.from,
      to: kpiRange.to,
      dateBase: 'created' as const,
      memberIds: [] as string[],
      connectionId: null as string | null,
      provider: null as string | null,
      orderSource: kpiSource,
    }),
    [kpiRange, kpiSource],
  )
  const kpiDashQ = useDashboardOverviewQuery(token, queryScope, kpiDashFilters)
  const kpiRefreshing = kpiDashQ.isFetching && kpiDashQ.isPlaceholderData
  /** No numbers yet: the strip keeps its layout with value bars (never zeros). */
  const kpiFirstLoad = kpiDashQ.isPending && !kpiDashQ.data
  const sourcesQ = useOrderSourcesQuery(token, queryScope)
  const confSettingsQ = useConfirmationSettingsQuery(token, queryScope)
  const channelsQ = useChannelOptionsQuery(token, queryScope)
  const shippingQ = useShippingSettingsQuery(token, queryScope)
  const workflowQ = useWorkflowQuery(token, queryScope)
  const inventorySettingsQ = useInventorySettingsQuery(token, queryScope)
  const packStation =
    inventorySettingsQ.data?.wmsEnabled === true || inventorySettingsQ.data?.wmsPackVerify === true
  const parcelOnly = inventorySettingsQ.data?.reservationMode === 'PARCEL_ONLY'
  // Old « ?scan=1 » link (and toast shortcut): the scan modal is now the page « Expédition › Expédier ».
  const legacyScanLink = parcelOnly && searchParams.get('scan') === '1'
  useEffect(() => {
    if (legacyScanLink) navigate('/app/orders/expedition', { replace: true })
  }, [legacyScanLink, navigate])
  const reservationMode = parcelOnly ? 'PARCEL_ONLY' : 'SHELF'
  const warehouseReleaseMode =
    inventorySettingsQ.data?.warehouseReleaseMode === 'AUTO_ON_CONFIRM' ||
    inventorySettingsQ.data?.warehouseReleaseMode === 'BATCH_SCHEDULE' ||
    inventorySettingsQ.data?.warehouseReleaseMode === 'MANUAL'
      ? inventorySettingsQ.data.warehouseReleaseMode
      : 'MANUAL'

  const showUnreachableTab = (confSettingsQ.data?.callOutcomeRules ?? []).some(
    (r) => r.countsAsNoContact && r.failureStatus !== 'CANCELLED',
  )
  const governorates = sourcesQ.data?.governorates ?? []
  const channelOptions: ChannelOptions = channelsQ.data ?? { boutiques: [], channels: [] }
  /** Manual-order store: the active store, else the default one, else the first allowed store. */
  const defaultStoreId =
    brandFilter.boutiqueId ??
    channelOptions.boutiques.find((b) => b.isDefault)?.id ??
    channelOptions.boutiques[0]?.id
  const workflowStages: WorkflowStage[] = workflowQ.data?.stages ?? []

  const [orders, setOrders] = useState<OrderRow[]>([])
  const [total, setTotal] = useState(0)
  const [pageCount, setPageCount] = useState(1)
  const [purchaseNeeds, setPurchaseNeeds] = useState<
    Array<{ variantId: string; title: string; sku: string | null; need: number; available: number }>
  >([])
  const [stageCounts, setStageCounts] = useState<Record<Stage, number>>(emptyCounts)
  const [byStage, setByStage] = useState<Record<string, number>>({})
  const [scope, setScope] = useState<Scope>('all')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [visibleCols, setVisibleCols] = useState<Set<ToggleColId>>(() => new Set(DEFAULT_VISIBLE))
  const [tabPrefs, setTabPrefs] = useUserPref<TabPrefs>(PREF_TABS, queryScope, EMPTY_TAB_PREFS)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const colsStageRef = useRef<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(() => searchParams.get('order'))
  const [detail, setDetail] = useState<OrderDetail | null>(null)
  const orderCrumb =
    openId && detail
      ? `#${String(detail.externalNumber ?? detail.id).replace(/^#/, '')}`
      : openId
        ? `#${openId.slice(-6)}`
        : null
  usePageLocationDetail(orderCrumb)
  const [whDialogOrderId, setWhDialogOrderId] = useState<string | null>(null)
  const [unblockDraft, setUnblockDraft] = useState<{ kind: UnblockDialogKind; ids: string[] } | null>(null)
  const [unblockBusy, setUnblockBusy] = useState(false)
  const [carrierDialog, setCarrierDialog] = useState<{ ids: string[]; currentId: string | null } | null>(null)
  /** « N commandes sans livreur »: asked before printing, then the print goes on with those ids. */
  const [assignDialog, setAssignDialog] = useState<{ orders: Array<{ orderId: string; ref: string }>; ids: string[] } | null>(null)
  const openCarrierDialog = (ids: string[], currentId: string | null) => setCarrierDialog({ ids, currentId })
  const [stockPreview, setStockPreview] = useState<StockPreviewResult | null>(null)
  const [stockPreviewLoading, setStockPreviewLoading] = useState(false)
  const [detailLoading, setDetailLoading] = useState(false)
  const [reloading, setReloading] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<string[] | null>(null)
  const [cancelDraft, setCancelDraft] = useState<{
    ids: string[]
    source: 'table' | 'drawer' | 'bulk'
  } | null>(null)
  const [cancelBusy, setCancelBusy] = useState(false)
  const [codDraft, setCodDraft] = useState<{
    internalId: string
    source: 'table' | 'drawer' | 'bulk'
  } | null>(null)
  const [codBusy, setCodBusy] = useState(false)
  const confirm = useConfirm()
  const alert = useAlert()
  /** Reporter sheet: one or many order ids + list/drawer/bulk source. */
  const [postponeDraft, setPostponeDraft] = useState<{
    ids: string[]
    source: 'table' | 'drawer' | 'bulk'
  } | null>(null)
  const [postponeBusy, setPostponeBusy] = useState(false)
  const [postponeUsed, setPostponeUsed] = useState(false)
  if (postponeDraft && !postponeUsed) setPostponeUsed(true)
  const [updatedAtMs, setUpdatedAtMs] = useState(() => Date.now())
  const [autoAdvance] = useState(true)
  const [drawerNotes, setDrawerNotes] = useState('')
  const [drawerInternalNote, setDrawerInternalNote] = useState('')
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(new Set())
  const [hoverPreview, setHoverPreview] = useState<{
    order: OrderRow
    top: number
    left: number
  } | null>(null)
  const hoverTimer = useRef<number | null>(null)

  const detailPrefetchTimer = useRef<number | null>(null)
  function armHoverPreview(order: OrderRow, event: React.MouseEvent<HTMLTableRowElement>) {
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current)
    if (detailPrefetchTimer.current) window.clearTimeout(detailPrefetchTimer.current)
    const rect = event.currentTarget.getBoundingClientRect()
    hoverTimer.current = window.setTimeout(() => {
      setHoverPreview({
        order,
        top: Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - 250)),
        left: Math.max(8, Math.min(rect.left + 56, window.innerWidth - 308)),
      })
    }, 400)
    // 150 ms intent delay — warm GET /orders/:id so the drawer opens from cache.
    if (token && queryScope) {
      const id = order.internalId
      detailPrefetchTimer.current = window.setTimeout(() => {
        void queryClient.prefetchQuery({
          queryKey: queryKeys.orders.detail(queryScope, id),
          queryFn: () => fetchOrderDetail(token, id),
          staleTime: 30_000,
        })
      }, 150)
    }
  }
  function clearHoverPreview() {
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current)
    hoverTimer.current = null
    if (detailPrefetchTimer.current) {
      window.clearTimeout(detailPrefetchTimer.current)
      detailPrefetchTimer.current = null
    }
    setHoverPreview(null)
  }
  const [createOpen, setCreateOpen] = useState(false)
  const [leadsOpen, setLeadsOpen] = useState(false)
  function setBulkNotice(
    message: string | null,
    retryIds?: string[] | null,
    action?: 'retry-print' | 'prepare' | null,
  ) {
    if (!message) return
    const ids = retryIds?.length ? retryIds : null
    if (!ids) {
      toast.info(message)
      return
    }
    toast.warning(message, {
      durationMs: 12000,
      action:
        (action ?? 'retry-print') === 'prepare'
          ? { label: t('ordersUi.sendToPrepare'), onClick: () => void openPrepareDialog(ids) }
          : { label: t('ordersUi.retry'), onClick: () => retryLabelPrint(ids) },
    })
  }
  function retryLabelPrint(ids: string[]) {
    if (!token || ids.length === 0) return
    if (senderAddress.missing) {
      setSenderOpen(true)
      return
    }
    setShipBusy(true)
    void printLabelsFromClick(token, ids)
      .then((labelRes) => {
        if (labelRes.kind === 'carrier_pdf' || labelRes.kind === 'pdf') {
          setBulkNotice(labelRes.message || t('ordersUi.labelReady'))
        } else {
          setBulkNotice(t('ordersUi.labelsCount', { count: labelRes.count ?? ids.length }))
        }
        void loadOrders({ silent: true })
      })
      .catch((err) => {
        const raw = err instanceof Error ? err.message : ''
        if (isNoShipmentLabelError(raw)) {
          setBulkNotice(
            t(parcelOnly ? 'ordersUi.noShipmentLabelParcel' : 'ordersUi.noShipmentLabel'),
            parcelOnly ? ids : ids,
            parcelOnly ? undefined : 'prepare',
          )
        } else {
          setBulkNotice(raw || t('ordersUi.labelGenerateFailed'), ids)
        }
      })
      .finally(() => setShipBusy(false))
  }

  /** Status each order had on screen: the API skips orders that moved since. */
  function expectedStatusFor(ids: string[]): ExpectedStatusMap | undefined {
    const rows = new Map(pageRows.map((o) => [o.internalId, o]))
    const tabStatus =
      listFilters.status && listFilters.status in API_TO_UI_STATUS
        ? (listFilters.status as OrderStatusApi)
        : undefined
    const out: ExpectedStatusMap = {}
    for (const id of ids) {
      const row = rows.get(id)
      const status = row ? (UI_TO_API_STATUS[row.status] as OrderStatusApi | undefined) : tabStatus
      if (status) out[id] = status
    }
    return Object.keys(out).length ? out : undefined
  }
  function skippedRef(s: SkippedOrder) {
    const row = orders.find((o) => o.internalId === s.orderId)
    if (row) return row.id
    return s.externalNumber ? `#${s.externalNumber.replace(/^#/, '')}` : s.orderId.slice(-6)
  }
  function skippedReason(s: SkippedOrder) {
    return s.currentStatus
      ? t('ordersUi.skippedNow', { status: t(orderStatusLabelKey(s.currentStatus)) })
      : t('ordersUi.skippedDeleted')
  }
  function skippedSummary(skipped: SkippedOrder[]): string | null {
    if (!skipped.length) return null
    const refs = skipped.slice(0, 5).map(skippedRef).join(', ')
    return t('ordersUi.skippedStatusChanged', {
      count: skipped.length,
      refs: skipped.length > 5 ? `${refs}…` : refs,
    })
  }
  /** Per-order requests (status, cancel, delete) report their 409s together in one toast. */
  /** Statuses captured when the prepare dialog opened (it can stay open while orders move). */
  const prepareExpected = useRef<ExpectedStatusMap | undefined>(undefined)
  const pendingSkipped = useRef<SkippedOrder[]>([])
  const pendingSkippedTimer = useRef<number | null>(null)
  function reportSkipped(skipped: SkippedOrder[]) {
    if (!skipped.length) return
    pendingSkipped.current.push(...skipped)
    if (pendingSkippedTimer.current != null) return
    pendingSkippedTimer.current = window.setTimeout(() => {
      pendingSkippedTimer.current = null
      const all = pendingSkipped.current
      pendingSkipped.current = []
      const message = skippedSummary(all)
      if (message) toast.warning(message, { durationMs: 12000 })
      void loadOrders({ silent: true })
    }, SKIPPED_TOAST_BATCH_MS)
  }
  const [shipBusy, setShipBusy] = useState(false)
  const [selectAllMatching, setSelectAllMatching] = useState(false)
  const [matchingTotal, setMatchingTotal] = useState(0)
  const [shippingSettingsOverride, setShippingSettings] = useState<ShippingSettings | null>(null)
  const shippingSettings = shippingSettingsOverride ?? shippingQ.data ?? null
  const [carrierAccounts, setCarrierAccounts] = useState<CarrierAccount[]>([])
  const [prepareOpen, setPrepareOpen] = useState(false)
  const [prepareCarrierId, setPrepareCarrierId] = useState<string>('')
  const [prepareEstimates, setPrepareEstimates] = useState<
    Array<{ carrierAccountId: string; deliveryFee: number }>
  >([])
  const [prepareWarehouses, setPrepareWarehouses] = useState<WarehouseRow[]>([])
  /** 'assigned' = entrepôt assigné à chaque commande, sinon id d’entrepôt. */
  const [prepareWarehouseChoice, setPrepareWarehouseChoice] = useState<string>(PREPARE_ASSIGNED)
  const [preparePreview, setPreparePreview] = useState<PreparePreviewOrderRow[]>([])
  const [preparePreviewLoading, setPreparePreviewLoading] = useState(false)
  const [prepareInitLoading, setPrepareInitLoading] = useState(false)
  const [prepareIds, setPrepareIds] = useState<string[]>([])
  const prepareCarrierTouched = useRef(false)
  const [preparePrintLabels, setPreparePrintLabels] = useState(true)
  const [preparePrintPicking, setPreparePrintPicking] = useState(true)
  const [prepareGovAck, setPrepareGovAck] = useState(false)
  const setPreparePrintPref = (key: keyof PreparePrintPrefs, value: boolean) => {
    const next = { printLabels: preparePrintLabels, printPicking: preparePrintPicking, [key]: value }
    setPreparePrintLabels(next.printLabels)
    setPreparePrintPicking(next.printPicking)
    writePreparePrintPrefs(user?.id, next)
  }
  const [scanModalOpen, setScanModalOpen] = useState(false)
  const [scanBatchRows, setScanBatchRows] = useState<ScanBatchRow[]>([])
  /** « Remis au livreur » waiting for the confirmation (the parcels are counted by the server). */
  const [handOverAsk, setHandOverAsk] = useState<{ lotId: string; carrier: string; count: number } | null>(null)
  /** Lot whose manifest is printing / whose hand over is running. */
  const [lotBusy, setLotBusy] = useState<{ lotId: string; action: 'print' | 'handOver' } | null>(null)
  const [collapsedLotKeys, setCollapsedLotKeys] = useState<Set<string>>(() => {
    const saved = readLs<string[]>(LS_COLLAPSED_LOTS, [])
    return new Set(Array.isArray(saved) ? saved : [])
  })
  /** Clés en cours de repli (garde les lignes le temps de l’exit animé). */
  const [exitingLotKeys, setExitingLotKeys] = useState<Set<string>>(() => new Set())
  /** Rows that just left the tab (status changed here or elsewhere): shown fading out for a moment, then gone. */
  const [leavingRows, setLeavingRows] = useState<Array<{ row: OrderRow; index: number }>>([])
  const leavingTimer = useRef<number | null>(null)
  const lotCollapseTimers = useRef<Map<string, number>>(new Map())
  /** Clés déjà initialisées pour le défaut « > 10 → replié » (persistant). */
  const lotCollapseDefaultsApplied = useRef<Set<string>>(
    new Set(readLs<string[]>(LS_LOT_COLLAPSE_SEEN, [])),
  )
  const [confirmMarkPacked, setConfirmMarkPacked] = useState(false)
  const [prepareProgress, setPrepareProgress] = useState<null | {
    done: number
    total: number
    ok: number
    failed: Array<{ orderId: string; reason: string; externalNumber?: string | null }>
    phase?: 'checking' | 'sending' | 'done'
    /** Background job id (poll until COMPLETED). */
    jobId?: string | null
    /** A prepare request failed or was cut: statuses below were re-read from the server. */
    interrupted?: string
  }>(null)
  const [prepareBlockers, setPrepareBlockers] = useState<PreparePrerequisiteBlocker[]>([])
  const [senderOpen, setSenderOpen] = useState(false)
  const senderAddress = useSenderAddressStatus()
  const prepareMissingGov = useMemo(() => missingGovernorateRefs(preparePreview), [preparePreview])
  const prepareGovBlocked = prepareMissingGov.length > 0 && !prepareGovAck
  const [preparePrereqLoading, setPreparePrereqLoading] = useState(false)
  const [prepareForceOpen, setPrepareForceOpen] = useState(false)
  const [prepareForceReason, setPrepareForceReason] = useState('')
  const [stockReceiveOpen, setStockReceiveOpen] = useState<StockDrawerKind | null>(null)
  const [stockReceiveLines, setStockReceiveLines] = useState<StockInitialLine[]>([])
  const [stockReceiveWarehouseId, setStockReceiveWarehouseId] = useState<string | null>(null)
  const [returnDialog, setReturnDialog] = useState<null | {
    mode: 'single' | 'bulk'
    orders: Array<{
      internalId: string
      label: string
      lines: Array<{
        lineIndex: number
        title: string
        qty: number
        variantId?: string
        isBundle?: boolean
        bundleComponents?: Array<{ variantId: string; qty: number; title?: string }>
      }>
    }>
  }>(null)
  const [returnModes, setReturnModes] = useState<Record<string, 'RETURN_IN' | 'DAMAGED'>>({})
  const [returnPackModes, setReturnPackModes] = useState<Record<string, 'whole' | 'partial'>>({})
  const [returnPackSelected, setReturnPackSelected] = useState<
    Record<string, Record<string, number>>
  >({})
  const [returnSaving, setReturnSaving] = useState(false)
  const [qDraft, setQDraft] = useState(query)
  const searchRef = useRef<HTMLInputElement>(null)
  const tabScroll = useRef<HTMLDivElement>(null)
  const lastChecked = useRef<string | null>(null)
  const updatedAt = useRef(Date.now())
  const knownIds = useRef<Set<string>>(new Set())
  const highlightTimers = useRef<Map<string, number>>(new Map())
  function patchParams(patch: Record<string, string | null | undefined>, resetPage = false) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      for (const [key, value] of Object.entries(patch)) {
        if (value == null || value === '' || value === 'all') next.delete(key)
        else next.set(key, value)
      }
      if (resetPage) {
        next.delete('page')
      }
      // Normalise aliases
      if (next.has('stage')) {
        const s = next.get('stage')
        next.delete('stage')
        if (s && s !== 'all') next.set('status', s)
      }
      // Anciens liens « source » / « connectionId » : remplacés par
      // boutiqueId / salesChannelId.
      next.delete('source')
      next.delete('connectionId')
      if (next.get('status') === 'all') next.delete('status')
      if (next.get('sortDir') === 'desc') next.delete('sortDir')
      if (next.get('page') === '1') next.delete('page')
      if (next.get('pageSize') === '25') next.delete('pageSize')
      if (next.get('datePreset') === 'all') next.delete('datePreset')
      return next
    }, { replace: true })
  }

  useEffect(() => {
    setQDraft(query)
  }, [query])

  useEffect(() => {
    const handle = window.setTimeout(() => {
      if (qDraft === query) return
      patchParams({ q: qDraft.trim() || null }, true)
    }, Q_DEBOUNCE_MS)
    return () => window.clearTimeout(handle)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- debounce draft only
  }, [qDraft])

  useEffect(() => {
    storageSet('ordersPageSize', pageSize)
  }, [pageSize])


  const STEPS = useMemo(() => {
    const steps = [...STEPS_BASE]
    if (showUnreachableTab) {
      steps.push({ id: 'unreachable', key: 'orders.unreachable' })
    }
    return steps
  }, [showUnreachableTab])

  const selectedWorkflow = workflowStages.find((row) => row.id === searchParams.get('stageId'))
  const stage: Stage = selectedWorkflow
    ? ((API_TO_UI_STATUS[selectedWorkflow.globalStatus] as Stage) || stageParam)
    : stageParam
  // Tabs are generated from the stage list (Settings › Order workflow): shown flag + canonical flow order.
  const flowModel = useMemo(
    () =>
      workflowStages.length
        ? buildStageFlow({
            stages: workflowStages,
            parcelOnly,
            releaseMode: warehouseReleaseMode,
            showUnreachable: showUnreachableTab,
            labelOf: stageLabel,
            labels: {
              inDelivery: t('orders.flow.inDelivery'),
              notReleased: t('orders.flow.notReleased'),
              releaseBlocked: t('orders.flow.releaseBlocked'),
              scheduled: t('orders.flow.scheduled'),
            },
          })
        : null,
    [workflowStages, parcelOnly, warehouseReleaseMode, showUnreachableTab, stageLabel, t],
  )
  // Static fallback until the stage list has loaded.
  const flowDefs: readonly OrderFlowTabDef[] = useMemo(
    () => flowModel?.defs ?? flowTabsForMode(parcelOnly, warehouseReleaseMode),
    [flowModel, parcelOnly, warehouseReleaseMode],
  )
  const tabSteps: FlowStep[] = useMemo(() => {
    const allTab: FlowStep = {
      id: 'all',
      label: t('orders.all'),
      stageId: null,
      ui: 'all',
      color: '',
      flow: null,
      group: 'other',
      stageIds: [],
    }
    const rest = flowModel
      ? [...flowModel.strip, ...flowModel.filters]
      : flowTabsForMode(parcelOnly, warehouseReleaseMode).map((tab) => ({
          id: tab.id,
          label: t(tab.labelKey!),
          stageId: null,
          ui: tab.id,
          color: '',
          flow: tab,
          group: 'other' as const,
          stageIds: [],
          isFilter: tab.releaseBlocked === true || tab.scheduled === '1',
        }))
    // Mockup: « Toutes » is always the first status pill.
    return [allTab, ...rest.filter((s) => s.id !== 'all')]
  }, [flowModel, parcelOnly, warehouseReleaseMode, t])
  const plusTabSteps: FlowStep[] = useMemo(() => {
    if (flowModel) return flowModel.more
    const stripIds = new Set<string>(['pending', 'ready', 'shipped', 'delivering', 'confirmed'])
    for (const tab of flowTabsForMode(parcelOnly, warehouseReleaseMode)) stripIds.add(tab.id)
    return STEPS.filter((step) => {
      if (step.id === 'all') return false
      if (stripIds.has(step.id)) return false
      if (parcelOnly && (step.id === 'stock' || step.id === 'confirmed' || step.id === 'packing')) return false
      if (!parcelOnly && step.id === 'parcel') return false
      return true
    }).map((step) => ({
      id: step.id,
      label: t(step.key),
      stageId: null,
      ui: step.id,
      color: '',
      flow: null,
      group: 'other' as const,
      stageIds: [],
    }))
  }, [STEPS, flowModel, parcelOnly, warehouseReleaseMode, t])

  const queryClient = useQueryClient()
  const countFilters = useMemo(
    () => ({
      boutiqueId: boutiqueId !== 'all' ? boutiqueId : undefined,
      salesChannelId: salesChannelId !== 'all' ? salesChannelId : undefined,
      governorate: city !== 'all' ? city : undefined,
      lotRef: lotRefFilter.trim() || undefined,
      leadImportBatchId: leadImportBatchId.trim() || undefined,
      tag: confirmationFilter === 'shipper' ? 'confirmation:shipper' : undefined,
      free: freeFilter ? ('1' as const) : undefined,
      q: query.trim() || undefined,
      createdFrom: createdFromForPreset(datePreset),
    }),
    [boutiqueId, salesChannelId, city, lotRefFilter, leadImportBatchId, confirmationFilter, freeFilter, query, datePreset],
  )
  const activeFlowTab = useMemo(
    () => flowDefs.find((tab) => tab.id === stage) ?? null,
    [flowDefs, stage],
  )
  const listFilters = useMemo(
    () => ({
      ...countFilters,
      status: stageToApiStatus(stage, flowDefs),
      stageId: searchParams.get('stageId') || undefined,
      stockKind:
        (stage === 'stock' || stage === 'awaitingStock') && stockKind !== 'all'
          ? (stockKind as 'confirmed' | 'uncalled')
          : undefined,
      released: activeFlowTab?.released,
      releaseBlocked: activeFlowTab?.releaseBlocked ? ('1' as const) : undefined,
      scheduled: activeFlowTab?.scheduled,
      page: pageIndex + 1,
      pageSize,
      sort: 'createdAt' as const,
      sortDir: (newestFirst ? 'desc' : 'asc') as 'asc' | 'desc',
    }),
    [
      countFilters,
      stage,
      stockKind,
      pageIndex,
      pageSize,
      newestFirst,
      searchParams,
      flowDefs,
      activeFlowTab,
    ],
  )
  // The list filters depend on the stock mode (settings) and, for a custom stage, on the workflow:
  // wait for them (instant when restored from the persisted cache) instead of fetching twice.
  const listInputsReady =
    !inventorySettingsQ.isPending && (!searchParams.get('stageId') || !workflowQ.isPending)
  const listQ = useOrdersListQuery(token, queryScope, listFilters, listInputsReady)
  useEffect(() => {
    if (listInputsReady) rememberOrdersListFilters(queryScope, listFilters)
  }, [queryScope, listFilters, listInputsReady])
  const countsQ = useOrderCountsQuery(token, queryScope, countFilters)
  // A terminal tab (Livrée, Annulée, Retournée…) shows its whole-history figure; the shared counts only look at 30 days.
  const exactStatuses = useMemo(
    () => (stageToApiStatus(stage, flowDefs) ?? '').split(',').filter((st) => TERMINAL_API_STATUSES.has(st)),
    [stage, flowDefs],
  )
  const exactQ = useOrderExactCountQuery(token, queryScope, countFilters, exactStatuses)
  useOrdersSse(token, queryScope, { pollMs: REFRESH_MS })
  usePrefetchOrdersNextPage(token, queryScope, listFilters, listQ.data?.pageCount ?? 1)

  /** Tab + filters + search the rows belong to (page and sort excluded). */
  const rowScope = useMemo(() => listRowScope(listFilters), [listFilters])
  const countsScope = useMemo(() => listRowScope(countFilters), [countFilters])
  /** Previous page/sort of this tab shown while the requested one loads: dimmed, not selectable. */
  const rowsStale = listQ.isPlaceholderData
  /** Cached rows being refetched (another tab's cache may be outdated). */
  const rowsRefetching = listQ.isFetching && listQ.isStale
  const [ordersScope, setOrdersScope] = useState<string | null>(null)
  const [countsFor, setCountsFor] = useState<string | null>(null)
  const rowsReady = ordersScope === rowScope
  const countsReady = countsFor === countsScope

  // Tab, filter or search change: the selection never carries over (adjusted during render, no stale frame).
  const [selectionScope, setSelectionScope] = useState(rowScope)
  if (selectionScope !== rowScope) {
    setSelectionScope(rowScope)
    setSelected(new Set())
    setSelectAllMatching(false)
    setMatchingTotal(0)
  }
  const freshPage = useRef<{ key: string; ids: Set<string> }>({ key: '', ids: new Set() })

  /** Colonnes mémorisées par onglet (défauts allégés). */
  useEffect(() => {
    const key = `${LS_COLS_PREFIX}${stage}`
    if (colsStageRef.current === key) return
    colsStageRef.current = key
    const saved = readLs<ToggleColId[] | null>(key, null)
    if (saved?.length) {
      const valid = saved.filter((id) => TOGGLE_COLS.some((c) => c.id === id))
      const next = new Set(valid)
      next.add('client')
      next.add('ref')
      setVisibleCols(isPreviousStageDefault(stage, next) ? defaultColsForStage(stage) : next)
      return
    }
    // v4: ignore v2/v3 prefs so Polaris mockup column defaults apply once.
    void LS_COLS_PREFIX_V2
    void LS_COLS_PREFIX_V3
    setVisibleCols(defaultColsForStage(stage))
  }, [stage])

  useEffect(() => {
    if (!colsStageRef.current) return
    const stageSuffix = colsStageRef.current.slice(LS_COLS_PREFIX.length)
    storageSet('ordersVisibleCols', [...visibleCols], { suffix: stageSuffix })
  }, [visibleCols])

  const tabIds = tabSteps.map((s) => s.id)
  const tabIdsKey = tabIds.join('|')
  const tabById = new Map<string, (typeof tabSteps)[number]>(tabSteps.map((s) => [s.id, s]))
  const orderedTabs = applyTabPrefs(tabIds, tabPrefs).flatMap((id) => {
    const step = tabById.get(id)
    return step ? [step] : []
  })
  const [dragTabId, setDragTabId] = useState<string | null>(null)
  const [dropTabId, setDropTabId] = useState<string | null>(null)
  const tabMeasureRef = useRef<HTMLDivElement>(null)
  const [stripTabIds, setStripTabIds] = useState<string[] | null>(null)

  // Sync TanStack list → local rows (keeps highlight / optimistic helpers working).
  useEffect(() => {
    const listRes = listQ.data
    if (!listRes) return
    const scopeChanged = ordersScope !== rowScope
    // Another tab's cached page that is being refetched may be outdated: wait for fresh rows.
    // On first display (reload, coming back to Commandes) the cached rows show and refresh in place.
    if (scopeChanged && (rowsStale || (rowsRefetching && ordersScope !== null))) return
    const mapped = listRes.items.map(mapListItem)
    const nextIds = new Set(mapped.map((o) => o.internalId))
    if (!rowsStale && !rowsRefetching) {
      const pageKey = JSON.stringify([rowScope, listFilters.page, listFilters.pageSize, listFilters.sortDir])
      if (freshPage.current.key === pageKey) {
        const previousIds = freshPage.current.ids
        // Same tab, same page: whatever disappeared left the tab — fade it out instead of cutting it.
        const leaving = orders.flatMap((row, index) => (nextIds.has(row.internalId) ? [] : [{ row, index }]))
        if (leaving.length > 0 && leaving.length <= 30) {
          setLeavingRows(leaving)
          if (leavingTimer.current != null) window.clearTimeout(leavingTimer.current)
          leavingTimer.current = window.setTimeout(() => {
            leavingTimer.current = null
            setLeavingRows([])
          }, ROW_LEAVE_MS)
        }
        // They no longer need the « Afficher » banner either.
        dropPendingArrivals(rowScope, nextIds)
        // Orders that left this tab (status changed elsewhere) are dropped from the selection.
        setSelected((current) => {
          const gone = idsGoneFromPage(previousIds, nextIds, current)
          if (gone.length === 0) return current
          const next = new Set(current)
          for (const id of gone) next.delete(id)
          return next
        })
      }
      freshPage.current = { key: pageKey, ids: nextIds }
    }
    if (!scopeChanged && knownIds.current.size > 0) {
      const fresh: string[] = []
      for (const id of nextIds) {
        if (!knownIds.current.has(id)) fresh.push(id)
      }
      if (fresh.length > 0) {
        setHighlightedIds((prev) => {
          const n = new Set(prev)
          for (const id of fresh) n.add(id)
          return n
        })
        for (const id of fresh) {
          const prevTimer = highlightTimers.current.get(id)
          if (prevTimer) window.clearTimeout(prevTimer)
          const timer = window.setTimeout(() => {
            setHighlightedIds((prev) => {
              const n = new Set(prev)
              n.delete(id)
              return n
            })
            highlightTimers.current.delete(id)
          }, HIGHLIGHT_MS)
          highlightTimers.current.set(id, timer)
        }
      }
    }
    knownIds.current = nextIds
    updatedAt.current = Date.now()
    const listUpdatedAt = updatedAt.current
    // Rendering a fresh page of rows is the heavy part: keep it interruptible by input.
    startTransition(() => {
      setOrders(mapped)
      setOrdersScope(rowScope)
      setTotal(listRes.total)
      setPageCount(listRes.pageCount)
      setPurchaseNeeds(stage === 'stock' ? listRes.purchaseNeeds ?? [] : [])
      setUpdatedAtMs(listUpdatedAt)
    })
    if (listRes.pageCount > 0 && pageIndex >= listRes.pageCount) {
      patchParams({ page: String(listRes.pageCount) })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listQ.data, rowsStale, rowsRefetching, rowScope, stage, pageIndex])

  useEffect(() => {
    const countsRes = countsQ.data
    if (!countsRes) return
    const mapped = mapCounts(countsRes)
    const exactRes = exactQ.data
    if (exactRes) {
      for (const st of exactStatuses) {
        const ui = API_TO_UI_STATUS[st as OrderStatusApi] as Status | undefined
        const whole = exactRes.byStatus[st as OrderStatusApi]
        if (ui && whole != null) mapped[ui] = whole
      }
      if (exactStatuses.includes('RETURNED')) mapped.returns = exactRes.returns
    }
    setStageCounts(mapped)
    setByStage(countsRes.byStage ?? {})
    setCountsFor(countsScope)
    // « Mis à jour il y a … » also counts a fresh recount, not only fresh rows.
    if (countsQ.dataUpdatedAt > updatedAt.current) {
      updatedAt.current = countsQ.dataUpdatedAt
      setUpdatedAtMs(updatedAt.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countsQ.data, exactQ.data, exactStatuses, countsScope])

  // Tab badges follow the rows: fresh rows newer than the counts refresh the counts too.
  useEffect(() => {
    if (!listQ.dataUpdatedAt || !countsQ.dataUpdatedAt || countsQ.isFetching || !countsQ.isStale) return
    if (listQ.dataUpdatedAt - countsQ.dataUpdatedAt > 2_000) void countsQ.refetch()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listQ.dataUpdatedAt])

  const loadOrders = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!token || !queryScope) return
      // Explicit refresh: spin only when caller is not silent / no cache yet.
      const showSpin = !opts?.silent && !listQ.data
      if (showSpin) setReloading(true)
      try {
        await queryClient.refetchQueries({
          queryKey: queryKeys.orders.all(queryScope),
          type: 'active',
        })
      } catch {
        /* keep previous rows — background refetch never toasts */
      } finally {
        if (showSpin) setReloading(false)
      }
    },
    [token, queryScope, queryClient, listQ.data],
  )

  // Skeleton until this tab's own rows are in (never another tab's rows).
  const listBusy = reloading || !listInputsReady || (!rowsReady && !listQ.isError)

  useEffect(() => {
    const fromUrl = searchParams.get('order')
    if (fromUrl && fromUrl !== openId) setOpenId(fromUrl)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  /** Deep-link scan (GlobalScanner) → ouvrir le modal batch, sans transition auto. */
  useEffect(() => {
    const scanAction = searchParams.get('scanAction')
    if (scanAction !== 'pack') return
    setScanModalOpen(true)
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.delete('scanAction')
      return next
    }, { replace: true })
  }, [searchParams, setSearchParams])

  /** Legacy deep-link ?scanAction=pickup: pickup validation now lives on the Manifestes screen. */
  useEffect(() => {
    if (searchParams.get('scanAction') !== 'pickup') return
    navigate('/app/orders/expedition', { replace: true })
  }, [searchParams, navigate])

  /** Retour depuis Réglages → Entreprise (ou autre prérequis) : rouvre le dialogue. */
  useEffect(() => {
    if (!token) return
    if (searchParams.get('reopenPrepare') !== '1') return
    let resume: PrepareResumeState | null = null
    try {
      resume = storageGet<PrepareResumeState>('prepareResume')
    } catch {
      resume = null
    }
    storageRemove('prepareResume')
    void PREPARE_RESUME_KEY
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.delete('reopenPrepare')
      return next
    }, { replace: true })
    if (resume?.ids?.length) {
      void openPrepareDialog(resume.ids, resume)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, searchParams])

  useEffect(() => {
    if (!token || !openId) {
      setDetail(null)
      setStockPreview(null)
      setStockPreviewLoading(false)
      return
    }
    let cancelled = false
    // Prefer TanStack cache (row-hover prefetch) so the drawer paints instantly.
    const cached =
      queryScope != null
        ? queryClient.getQueryData<OrderDetail>(queryKeys.orders.detail(queryScope, openId))
        : undefined
    if (cached?.id === openId) {
      setDetail(cached)
      setStockPreview(cached.stockPreview ?? null)
      setStockPreviewLoading(false)
      setDetailLoading(false)
      setDrawerNotes(cached.deliveryNote?.trim() || cached.shippingNotes?.trim() || '')
      setDrawerInternalNote(cached.internalNote?.trim() || '')
    } else {
      setDetailLoading(true)
      setStockPreviewLoading(true)
    }
    const applyDetail = (res: OrderDetail) => {
      if (cancelled) return
      setDetail(res)
      setStockPreview(res.stockPreview ?? null)
      setStockPreviewLoading(false)
      setDrawerNotes(res.deliveryNote?.trim() || res.shippingNotes?.trim() || '')
      setDrawerInternalNote(res.internalNote?.trim() || '')
      if (queryScope) {
        queryClient.setQueryData(queryKeys.orders.detail(queryScope, openId), res)
        if (res.timelineCounts) {
          queryClient.setQueryData(
            queryKeys.orders.timelineCounts(queryScope, openId),
            res.timelineCounts,
          )
        }
        if (res.phoneStats && res.phone) {
          const digits = res.phone.replace(/\D/g, '')
          if (digits) {
            queryClient.setQueryData(queryKeys.orders.phoneStats(queryScope, digits), res.phoneStats)
          }
        }
        if (res.prepack !== undefined) {
          queryClient.setQueryData(queryKeys.orders.wmsHandouts(queryScope, 'orders', openId), {
            items: res.prepack ? { [openId]: res.prepack } : {},
          })
        }
      }
      setOrders((current) =>
        current.map((item) => {
          if (item.internalId !== res.id) return item
          return {
            ...item,
            email: res.customerEmail ?? '',
            notes: res.deliveryNote?.trim() || res.shippingNotes?.trim() || '',
            internalNote: res.internalNote?.trim() || '',
            packageOpen: res.packageOpen ?? null,
            products: res.lines.map((line) => ({
              name: line.title,
              variant:
                line.variantTitle &&
                !/^default(\s*title)?$/i.test(line.variantTitle.trim())
                  ? line.variantTitle
                  : undefined,
              qty: line.quantity,
              price: moneyLabel(line.unitPrice, res.currency).replace(` ${res.currency}`, ''),
              imageUrl: line.imageUrl ?? undefined,
              variantId: line.variantId ?? undefined,
            })),
            attempts: (res.confirmationAttempts?.length
              ? res.confirmationAttempts.map((a) => ({
                  at: formatListDate(a.createdAt),
                  agent: a.agentName,
                  result: a.reason
                    ? `${a.outcome}${a.reason ? ` (${a.reason})` : ''}`
                    : a.outcome,
                  callbackAt: a.callbackAt,
                }))
              : res.statusHistory.map((h) => {
                  const ui = API_TO_UI_STATUS[h.toStatus] as Status | undefined
                  return {
                    at: formatListDate(h.createdAt),
                    agent: h.actorUserId ? h.actorUserId.slice(0, 8) : '—',
                    result: ui ? t(STATUS_KEY[ui]) : h.toStatus,
                  }
                })),
            externalChangeSummary:
              res.externalChangeSummary && typeof res.externalChangeSummary === 'object'
                ? (res.externalChangeSummary as Record<string, unknown>)
                : null,
          }
        }),
      )
    }
    fetchOrderDetail(token, openId)
      .then(applyDetail)
      .catch(() => {
        if (!cancelled && !cached) setDetail(null)
      })
      .finally(() => {
        if (!cancelled) {
          setDetailLoading(false)
          setStockPreviewLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [token, openId, queryScope, queryClient, t])

  const pageRows = useMemo(() => (rowsReady ? orders : []), [orders, rowsReady])
  /** The page rows plus the ones fading out, at the place they were. */
  const leavingIds = useMemo(() => new Set(leavingRows.map((l) => l.row.internalId)), [leavingRows])
  const renderedRows = useMemo(() => {
    if (leavingRows.length === 0) return pageRows
    const merged = pageRows.slice()
    for (const { row, index } of [...leavingRows].sort((a, b) => a.index - b.index)) {
      merged.splice(Math.min(index, merged.length), 0, row)
    }
    return merged
  }, [pageRows, leavingRows])

  /**
   * « Prêt à expédier »: one group per lot (= one livreur + one day), newest day first. A parcel without a lot (sent
   * before lots were automatic) sits under the groups, with no header.
   */
  const readyLotGroups = useMemo(() => {
    if (stage !== 'ready') return null
    const map = new Map<
      string,
      {
        key: string
        lotId: string | null
        day: string
        carrierName: string | null
        carrierKey: string | null
        orders: OrderRow[]
        codSum: number
      }
    >()
    for (const o of renderedRows) {
      const key = o.lotId || '__none__'
      let g = map.get(key)
      if (!g) {
        g = {
          key,
          lotId: o.lotId ?? null,
          day: o.lotDay ?? '',
          carrierName: o.assignedCarrier?.name ?? (o.carrier && o.carrier !== '—' ? o.carrier : null),
          carrierKey: o.assignedCarrier?.carrierKey ?? null,
          orders: [],
          codSum: 0,
        }
        map.set(key, g)
      }
      g.orders.push(o)
      if (o.codValue != null && Number.isFinite(o.codValue)) g.codSum += o.codValue
    }
    const groups = [...map.values()]
    groups.sort((a, b) => {
      if (a.key === '__none__') return 1
      if (b.key === '__none__') return -1
      return b.day.localeCompare(a.day) || (a.carrierName ?? a.key).localeCompare(b.carrierName ?? b.key)
    })
    return groups
  }, [stage, renderedRows])

  useEffect(() => {
    storageSet('ordersCollapsedLotKeys', [...collapsedLotKeys])
  }, [collapsedLotKeys])

  /** Replié par défaut si > 10 colis (une fois par clé de groupe ; préférence utilisateur conservée). */
  useEffect(() => {
    if (!readyLotGroups?.length) return
    let seenChanged = false
    setCollapsedLotKeys((prev) => {
      let changed = false
      const next = new Set(prev)
      for (const g of readyLotGroups) {
        if (lotCollapseDefaultsApplied.current.has(g.key)) continue
        lotCollapseDefaultsApplied.current.add(g.key)
        seenChanged = true
        if (g.orders.length > 10 && !next.has(g.key)) {
          next.add(g.key)
          changed = true
        }
      }
      return changed ? next : prev
    })
    if (seenChanged) {
      storageSet('ordersLotCollapseSeen', [...lotCollapseDefaultsApplied.current])
    }
  }, [readyLotGroups])
  // Nouvelles commandes arrivées via le flux SSE : entrée + pulsation.
  const freshRowIds = useFreshIds(pageRows.map((o) => o.internalId))
  const motionEnabled = useMotionEnabled()

  const toggleLotGroup = useCallback(
    (key: string) => {
      const closing = !collapsedLotKeys.has(key)
      if (!closing) {
        const tmr = lotCollapseTimers.current.get(key)
        if (tmr) window.clearTimeout(tmr)
        lotCollapseTimers.current.delete(key)
        setExitingLotKeys((prev) => {
          if (!prev.has(key)) return prev
          const next = new Set(prev)
          next.delete(key)
          return next
        })
        setCollapsedLotKeys((prev) => {
          const next = new Set(prev)
          next.delete(key)
          return next
        })
        return
      }
      if (!motionEnabled) {
        setCollapsedLotKeys((prev) => new Set(prev).add(key))
        return
      }
      setExitingLotKeys((prev) => new Set(prev).add(key))
      const tmr = window.setTimeout(() => {
        lotCollapseTimers.current.delete(key)
        setCollapsedLotKeys((prev) => new Set(prev).add(key))
        setExitingLotKeys((prev) => {
          const next = new Set(prev)
          next.delete(key)
          return next
        })
      }, 160)
      lotCollapseTimers.current.set(key, tmr)
    },
    [collapsedLotKeys, motionEnabled],
  )

  /** The lot's manifest (kept equal to its parcels) opens as a PDF; its print is written to the orders' history. */
  const printLotManifest = useCallback(
    async (lotId: string) => {
      if (!token) return
      const tab = openPendingPdfTab()
      setLotBusy({ lotId, action: 'print' })
      try {
        const { manifestId } = await lotManifest(token, lotId)
        await openManifestsPdf(token, [manifestId], tab)
        void postManifestPrinted(token, manifestId).catch(() => undefined)
      } catch (e) {
        tab?.close()
        toast.error(e instanceof Error && e.message ? e.message : t('lot.printError'))
      } finally {
        setLotBusy(null)
      }
    },
    [token, t],
  )

  /** « Remis au livreur »: ask first, with the exact number of parcels of the lot. */
  const askLotHandOver = useCallback(
    async (lotId: string, carrier: string) => {
      if (!token) return
      setLotBusy({ lotId, action: 'handOver' })
      try {
        const lot = await getShipmentLot(token, lotId)
        setHandOverAsk({ lotId, carrier, count: lot.orderCount })
      } catch (e) {
        toast.error(e instanceof Error && e.message ? e.message : t('lot.handOverError'))
      } finally {
        setLotBusy(null)
      }
    },
    [token, t],
  )

  const confirmLotHandOver = useCallback(async () => {
    if (!token || !handOverAsk) return
    const ask = handOverAsk
    setLotBusy({ lotId: ask.lotId, action: 'handOver' })
    try {
      const res = await handOverLot(token, ask.lotId)
      if (res.failed.length) toast.warning(t('lot.handOverFailed', { count: res.failed.length }))
      if (res.handedOver > 0) toast.success(t('lot.handOverDone', { count: res.handedOver, carrier: ask.carrier }))
      setHandOverAsk(null)
      setSelected(new Set())
      await loadOrders({ silent: true })
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t('lot.handOverError'))
    } finally {
      setLotBusy(null)
    }
  }, [token, handOverAsk, t, loadOrders])

  /** A parcel missing at pickup leaves the lot: still « Prêt à expédier », in the next lot of its livreur. */
  const removeParcelFromLot = useCallback(
    async (order: OrderRow) => {
      if (!token || !order.lotId) return
      try {
        await removeOrdersFromLot(token, order.lotId, { orderIds: [order.internalId] })
        toast.success(t('lot.removed'))
        await loadOrders({ silent: true })
      } catch (e) {
        toast.error(e instanceof Error && e.message ? e.message : t('lot.removeError'))
      }
    },
    [token, t, loadOrders],
  )

  const page = Math.min(pageIndex, Math.max(0, pageCount - 1))
  const rangeFrom = total === 0 ? 0 : page * pageSize + 1
  const rangeTo = page * pageSize + pageRows.length
  const visibleIds = pageRows.map((o) => o.internalId)
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id))
  const openOrder = openId ? orders.find((o) => o.internalId === openId) ?? null : null
  // Colis-prêt list chips: no /prepack/orders on Commandes (drawer embeds; Préparation owns polling).
  const prepackByOrderId: Record<string, import('@/lib/wms-handout-api').OrderPrepack | null> = {}

  function toActionContext(order: OrderRow): OrderActionContext {
    return {
      status: order.status,
      source: order.sourceRaw ?? order.source,
      phone: order.phone,
      shipmentSyncedAt: order.shipmentSyncedAt,
      printCount: order.printCount,
      fulfillmentProvider: order.fulfillmentProvider,
      packStation,
      reservationMode,
      scheduleHeld: order.scheduleHeld,
      confirmedAt: order.confirmedAt,
      trackingNumber: order.trackingNumber,
      carrierStatusRaw: order.carrierStatusRaw,
      carrierKey: order.carrierKey,
      releaseBlocked: stage === 'releaseBlocked' || Boolean(order.blockReasons?.length),
      blockReasons: order.blockReasons ?? [],
      blockVariantId: order.blockVariantId ?? null,
      canPickTemplate,
      canShelfRelease,
      canShippingUnblock,
    }
  }

  function nextStatuses(order: OrderRow): NextStatusEntry[] {
    return buildNextStatuses({
      current: UI_TO_API_STATUS[order.status],
      currentStageId: order.stageId,
      actions: getOrderActions(toActionContext(order), orderAccess),
      stages: workflowStages,
      stageLabel,
      statusLabel: (status) => t(orderStatusLabelKey(status)),
      reservationMode,
    })
  }

  function selectNextStatus(order: OrderRow, entry: NextStatusEntry) {
    if (entry.kind === 'action') {
      executeOrderAction(entry.action, order.internalId)
      return
    }
    if (!token) return
    void moveOrderToStage(token, order.internalId, entry.stageId)
      .then(() => loadOrders({ silent: true }))
      .catch((err) => {
        setBulkNotice(
          isPermissionDenied(err)
            ? t('ordersUi.noPermissionMove')
            : err instanceof Error
              ? err.message
              : t('ordersUi.moveFailed'),
        )
      })
  }

  async function sendShipper(ids: string[]) {
    if (!token || !ids.length) return
    try {
      const res = await sendOrdersToShipper(token, ids, expectedStatusFor(ids))
      const failed = res.results.filter((row) => !row.ok)
      const sent = failed.length
        ? failed.map((row) => row.error || t('ordersUi.shipperError')).join(' · ')
        : res.results.length
          ? t('ordersUi.shipperSent')
          : null
      setBulkNotice([sent, skippedSummary(res.skipped ?? [])].filter(Boolean).join(' — ') || null)
      await loadOrders({ silent: true })
    } catch (err) {
      setBulkNotice(err instanceof Error ? err.message : t('ordersUi.shipperError'))
    }
  }

  async function cancelShipper(orderId: string) {
    if (!token) return
    try {
      await cancelShipperOrder(token, orderId)
      setBulkNotice(t('ordersUi.shipperCancelled'))
      await loadOrders({ silent: true })
    } catch (err) {
      setBulkNotice(err instanceof Error ? err.message : t('ordersUi.shipperError'))
    }
  }

  const selectedOrders = useMemo(
    () => pageRows.filter((o) => selected.has(o.internalId)),
    [pageRows, selected],
  )
  const bulkActions = useMemo(
    () =>
      intersectOrderActions(
        selectedOrders.map(toActionContext),
        orderAccess,
      ).filter((a) => a.id !== 'view' && a.id !== 'call' && a.id !== 'whatsapp'),
    [selectedOrders, orderAccess, stage, canPickTemplate, canShelfRelease, canShippingUnblock],
  )

  const hasActiveFilters =
    stage !== 'all' ||
    Boolean(query.trim()) ||
    city !== 'all' ||
    Boolean(lotRefFilter.trim()) ||
    Boolean(leadImportBatchId.trim()) ||
    boutiqueId !== 'all' ||
    salesChannelId !== 'all' ||
    confirmationFilter !== 'all' ||
    freeFilter ||
    datePreset !== 'all'

  const showConnectEmpty = !listBusy && total === 0 && !hasActiveFilters

  const boutiqueLabel =
    boutiqueId === 'all'
      ? null
      : channelOptions.boutiques.find((b) => b.id === boutiqueId)?.name ?? boutiqueId
  const channelLabel =
    salesChannelId === 'all'
      ? null
      : channelOptions.channels.find((c) => c.id === salesChannelId)?.name ?? salesChannelId

  const filterChips: Array<{ id: string; label: string; clear: () => void }> = []
  if (city !== 'all') filterChips.push({ id: 'city', label: govLabel(city), clear: () => patchParams({ governorate: null }, true) })
  if (lotRefFilter.trim()) {
    filterChips.push({
      id: 'lot',
      label: lotRefFilter.trim(),
      clear: () => patchParams({ lotRef: null }, true),
    })
  }
  if (leadImportBatchId.trim()) {
    filterChips.push({
      id: 'leadCampaign',
      label: leadCampaign.trim() || t('leads.campaign'),
      clear: () => patchParams({ leadImportBatchId: null, leadCampaign: null }, true),
    })
  }
  if (boutiqueId !== 'all' && boutiqueLabel) {
    filterChips.push({
      id: 'boutique',
      label: boutiqueLabel,
      clear: () => patchParams({ boutiqueId: null, salesChannelId: null }, true),
    })
  }
  if (salesChannelId !== 'all' && channelLabel) {
    filterChips.push({
      id: 'channel',
      label: channelLabel,
      clear: () => patchParams({ salesChannelId: null }, true),
    })
  }
  if (confirmationFilter === 'shipper') {
    filterChips.push({
      id: 'confirmationShipper',
      label: t('orders.filterConfirmationShipper'),
      clear: () => patchParams({ tag: null }, true),
    })
  }
  if (freeFilter) {
    filterChips.push({
      id: 'free',
      label: t('orders.filterFreeOnly'),
      clear: () => patchParams({ free: null }, true),
    })
  }
  if (datePreset !== 'all') {
    const dateLabel =
      datePreset === 'today' ? t('orders.dateToday') : datePreset === '7d' ? t('orders.date7') : t('orders.date30')
    filterChips.push({ id: 'date', label: dateLabel, clear: () => patchParams({ datePreset: null }, true) })
  }
  if (scope !== 'all') {
    filterChips.push({
      id: 'scope',
      label: scope === 'phone' ? t('orders.searchPhone') : t('orders.searchRef'),
      clear: () => setScope('all'),
    })
  }

  // « À étiqueter »: only what the packer needs, in this order, so the table fits a 1366 px screen with no sideways
  // scroll. The livreur column is always there: every confirmed order has one.
  const toLabelTab = parcelOnly && (stage === 'toLabel' || stage === 'confirmed')
  // ≤1600: nest Tél. under client. <1280: also drop Gouvernorat (row drawer).
  const hidePhoneCol = atMost1600
  const hideGovCol = below1280
  const activeCols = (
    toLabelTab
      ? (['client', 'stockHold', 'gov', 'total', 'label', 'assignedCarrier'] as ToggleColId[])
          .map((id) => TOGGLE_COLS.find((c) => c.id === id)!)
      : TOGGLE_COLS.filter((c) => visibleCols.has(c.id))
  ).filter((c) => !(hidePhoneCol && c.id === 'phone') && !(hideGovCol && c.id === 'gov'))
  // Width of the table area: the flexible columns share what the fixed ones leave, never below their minimum
  // (more columns than fit = horizontal scroll, never a crushed client or product column).
  const tableBoxRef = useRef<HTMLDivElement | null>(null)
  const stickyChromeRef = useRef<HTMLDivElement | null>(null)
  const toolbarRowRef = useRef<HTMLDivElement | null>(null)
  const columnHeaderRef = useRef<HTMLElement | null>(null)
  const toolbarSentinelRef = useRef<HTMLDivElement | null>(null)
  const scrollRootRef = useRef<HTMLElement | null>(null)
  const [tableBoxW, setTableBoxW] = useState(0)
  const [toolbarStuck, setToolbarStuck] = useState(false)
  useEffect(() => {
    const el = tableBoxRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setTableBoxW(Math.round(entry?.contentRect.width ?? 0)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useStickyStack({ toolbarRef: stickyChromeRef })
  useLayoutEffect(() => {
    scrollRootRef.current =
      (stickyChromeRef.current?.closest('[data-orders-scroll]') as HTMLElement | null) ?? null
    columnHeaderRef.current =
      (stickyChromeRef.current?.querySelector('[data-dt-column-header]') as HTMLElement | null) ?? null
  })
  useStickyGapDevCheck({
    enabled: true,
    scrollRoot: scrollRootRef,
    toolbar: toolbarRowRef,
    chrome: stickyChromeRef,
    columnHeader: columnHeaderRef,
  })
  // Stuck chrome: divider + light shadow once the unified block pins under the page header.
  useEffect(() => {
    const sentinel = toolbarSentinelRef.current
    const root =
      scrollRootRef.current ?? (sentinel?.closest('[data-orders-scroll]') as HTMLElement | null)
    if (!sentinel || !root) return
    const headerH = () => {
      const raw = getComputedStyle(root).getPropertyValue('--sticky-header-h').trim()
      const n = Number.parseFloat(raw)
      return Number.isFinite(n) ? n : 0
    }
    const io = new IntersectionObserver(
      ([entry]) => setToolbarStuck(!(entry?.isIntersecting ?? true)),
      { root, threshold: 0, rootMargin: `-${headerH()}px 0px 0px 0px` },
    )
    io.observe(sentinel)
    return () => io.disconnect()
  }, [])
  const columnPx = flexibleColumnWidths(activeCols, tableBoxW, 52 + 36)
  /** Colonne select un peu plus large quand groupé, pour décaler les checkboxes enfant sans clip. */
  const selectColWidthPx = readyLotGroups ? 52 : 40
  const columns: DataColumn[] = [
    { id: 'select', width: `${selectColWidthPx}px`, sticky: true, header: (
      <input type="checkbox" checked={allVisibleSelected} disabled={rowsStale || !rowsReady} onChange={toggleAll} aria-label={t('orders.all')} className="size-3.5 accent-inverse disabled:opacity-40 dark:accent-neutral-100" />
    ) },
    ...activeCols.map((c) => ({
      id: c.id,
      width: columnPx.get(c.id) ?? c.width,
      align: c.align,
      sticky: c.sticky,
      header:
        c.id === 'total' &&
        (stage === 'ready' ||
          stage === 'packing' ||
          stage === 'toPack' ||
          stage === 'shipped' ||
          stage === 'delivering' ||
          stage === 'inDelivery')
          ? t('orders.col.cod')
          : c.id === 'stockHold'
            ? t(toLabelTab || stage === 'ready' || stage === 'packing' || stage === 'toPack' ? 'ship.col.pack' : parcelOnly ? 'orders.col.colis' : 'orders.col.stockHold')
            : t(c.key),
    })),
    {
      id: 'actions',
      width: '36px',
      stickyEnd: true,
      header: <span className="sr-only">{t('orders.actionsCol')}</span>,
    },
  ]

  function toggleAll() {
    if (rowsStale || !rowsReady) return
    setSelectAllMatching(false)
    setSelected((current) => {
      const next = new Set(current)
      if (allVisibleSelected) for (const id of visibleIds) next.delete(id)
      else for (const id of visibleIds) next.add(id)
      return next
    })
  }

  function toggleOne(id: string, shiftKey: boolean) {
    if (rowsStale || !rowsReady) return
    setSelectAllMatching(false)
    setSelected((current) => {
      const next = new Set(current)
      if (shiftKey && lastChecked.current) {
        const ids = pageRows.map((o) => o.internalId)
        const a = ids.indexOf(lastChecked.current)
        const b = ids.indexOf(id)
        if (a >= 0 && b >= 0) {
          const [from, to] = a < b ? [a, b] : [b, a]
          for (let i = from; i <= to; i++) next.add(ids[i]!)
          lastChecked.current = id
          return next
        }
      }
      if (next.has(id)) next.delete(id)
      else next.add(id)
      lastChecked.current = id
      return next
    })
  }

  function linesForReturn(order: OrderRow): Array<{
    lineIndex: number
    title: string
    qty: number
    variantId?: string
    isBundle?: boolean
    bundleComponents?: Array<{ variantId: string; qty: number; title?: string }>
  }> {
    if (detail?.id === order.internalId && detail.lines?.length) {
      return detail.lines.map((line, i) => ({
        lineIndex: i,
        title:
          line.variantTitle && !/^default(\s*title)?$/i.test(line.variantTitle.trim())
            ? `${line.title} · ${line.variantTitle}`
            : line.title,
        qty: line.quantity,
        variantId: line.variantId ?? undefined,
        isBundle: line.isBundle,
        bundleComponents: line.bundleComponents,
      }))
    }
    return order.products
      .filter((p) => p.name !== '…')
      .map((p, i) => ({
        lineIndex: i,
        title:
          p.variant && !/^default(\s*title)?$/i.test(p.variant.trim())
            ? `${p.name} · ${p.variant}`
            : p.name,
        qty: p.qty,
        variantId: p.variantId,
      }))
  }

  function openReturnDialog(
    targets: Array<{ order: OrderRow }>,
    mode: 'single' | 'bulk',
  ) {
    const payload = targets.map(({ order }) => ({
      internalId: order.internalId,
      label: `#${order.id} · ${order.customer}`,
      lines: linesForReturn(order),
    }))
    const modes: Record<string, 'RETURN_IN' | 'DAMAGED'> = {}
    const packModes: Record<string, 'whole' | 'partial'> = {}
    const packSelected: Record<string, Record<string, number>> = {}
    for (const o of payload) {
      for (const line of o.lines) {
        const key = `${o.internalId}:${line.lineIndex}`
        modes[key] = 'RETURN_IN'
        if (line.isBundle && line.bundleComponents?.length) {
          packModes[key] = 'whole'
          packSelected[key] = Object.fromEntries(
            line.bundleComponents.map((c) => [c.variantId, c.qty * line.qty]),
          )
        }
      }
    }
    setReturnModes(modes)
    setReturnPackModes(packModes)
    setReturnPackSelected(packSelected)
    setReturnDialog({ mode, orders: payload })
  }

  /**
   * Optimistic status change: the rows leave the tab they no longer belong to and the tab counts move at once
   * (old −1, new +1). Returns what to put back if the server refuses.
   */
  function moveRowsOptimistic(moves: Array<{ id: string; from: Status | null; to: OrderStatusApi }>) {
    if (!queryScope) return []
    return applyStatusMoves(
      queryClient,
      queryScope,
      moves.map((m) => ({
        id: m.id,
        from: m.from ? ((UI_TO_API_STATUS[m.from] as OrderStatusApi | undefined) ?? null) : null,
        to: m.to,
      })),
      { countsMatch: (filters) => listRowScope(filters) === countsScope },
    )
  }

  /** Bulk status: rows leave the tab at once, one request, one list refresh; rollback + toast on error. */
  async function runBulkStatus(
    ids: string[],
    apiStatus: OrderStatusApi,
    callbackAt?: string | null,
    reason?: string,
  ) {
    if (!token || ids.length === 0) return
    if (apiStatus === 'POSTPONED' && !callbackAt) {
      setPostponeDraft({ ids, source: 'bulk' })
      return
    }
    const ui = API_TO_UI_STATUS[apiStatus] as Status | undefined
    if (!ui) return
    const previous = new Map(
      orders.filter((o) => ids.includes(o.internalId)).map((o) => [o.internalId, o.status] as const),
    )
    const snapshot = moveRowsOptimistic(ids.map((id) => ({ id, from: previous.get(id) ?? null, to: apiStatus })))
    const toastId = toast.loading(t('ordersUi.bulkStatusRunning', { count: ids.length }))
    try {
      const res = await bulkPatchOrderStatus(token, ids, apiStatus, reason, {
        callbackAt: callbackAt ?? undefined,
      })
      const applied = new Map<string, Status>()
      const refused: string[] = []
      for (const r of res.results) {
        if (!r.ok) refused.push(r.id)
        else if (r.appliedStatus !== apiStatus) {
          const actual = API_TO_UI_STATUS[r.appliedStatus] as Status | undefined
          if (actual) applied.set(r.id, actual)
        }
      }
      // Refused rows come back to their tab with the counts; a row the server moved elsewhere (« En attente de
      // stock ») goes to where it really is. The recount below settles anything else.
      if (refused.length || applied.size) {
        rollbackSnapshot(queryClient, snapshot)
        const appliedTo = new Map(res.results.flatMap((r) => (r.ok ? [[r.id, r.appliedStatus] as const] : [])))
        moveRowsOptimistic(
          ids
            .filter((id) => !refused.includes(id))
            .map((id) => ({ id, from: previous.get(id) ?? null, to: appliedTo.get(id) ?? apiStatus })),
        )
      }
      const firstFailure = res.results.find((r) => !r.ok)
      const failureText =
        firstFailure && !firstFailure.ok
          ? apiMessageText(
              {
                message: firstFailure.reason,
                messageCode: firstFailure.reasonCode,
                messageParams: firstFailure.reasonParams,
              },
              locale,
              t,
            ) || firstFailure.reason
          : ''
      const parts = [
        res.ok ? t('ordersUi.bulkStatusDone', { count: res.ok }) : null,
        res.failed ? `${t('ordersUi.failuresCount', { count: res.failed })} — ${failureText}` : null,
        applied.size ? t('ordersUi.movedToAwaitingStock') : null,
      ].filter(Boolean)
      toast.update(toastId, {
        tone: res.failed ? (res.ok ? 'warning' : 'error') : 'success',
        message: parts.join(' — ') || t('ordersUi.nothingToProcess'),
      })
      if (res.ok) {
        setSelected(new Set())
        setSelectAllMatching(false)
      }
    } catch (err) {
      rollbackSnapshot(queryClient, snapshot)
      toast.update(toastId, {
        tone: 'error',
        message: isPermissionDenied(err)
          ? t('ordersUi.noPermissionEdit')
          : err instanceof Error
            ? err.message
            : t('ordersUi.bulkStatusFailed'),
      })
    } finally {
      void loadOrders({ silent: true })
    }
  }

  async function setStatus(
    internalId: string,
    status: Status,
    source: 'table' | 'drawer' | 'bulk' = 'table',
    reason?: string,
    callbackAt?: string | null,
    cod?: { codAmount: number; codReference: string; paymentMethod?: string },
  ) {
    if (!token) return
    const apiStatus = UI_TO_API_STATUS[status] as OrderStatusApi | undefined
    if (!apiStatus) return
    if (status === 'returnReceived') {
      const order = orders.find((o) => o.internalId === internalId)
      if (!order) return
      openReturnDialog([{ order }], 'single')
      return
    }
    if (status === 'rescheduled' && !callbackAt) {
      setPostponeDraft({ ids: [internalId], source })
      return
    }
    const shown = source === 'drawer' ? undefined : orders.find((o) => o.internalId === internalId)
    const expectedStatus = shown ? (UI_TO_API_STATUS[shown.status] as OrderStatusApi | undefined) : undefined
    const fromStatus = (orders.find((o) => o.internalId === internalId)?.status ?? null) as Status | null
    {
      const row = orders.find((o) => o.internalId === internalId)
      const block = listConfirmClientBlock(row, apiStatus)
      if (block === 'zone') {
        toast.error(t('confirmationQueue.zoneRequired'))
        return
      }
      if (block === 'kit') {
        toast.error(t('confirmationQueue.undefinedKit'))
        return
      }
    }
    if (apiStatus === 'PAID' && !cod) {
      setCodDraft({ internalId, source })
      return
    }
    if (apiStatus === 'CANCELLED' && !reason) {
      setCancelDraft({ ids: [internalId], source })
      return
    }
    // The row leaves its tab and the counts move at once; a refusal puts everything back.
    const snapshot = moveRowsOptimistic([{ id: internalId, from: fromStatus, to: apiStatus }])
    try {
      const res = await patchOrderStatus(token, internalId, apiStatus, reason, {
        source,
        ...cod,
        expectedStatus,
        callbackAt: callbackAt ?? undefined,
      })
      if (res.appliedStatus && res.appliedStatus !== apiStatus) {
        // The server put the order elsewhere (« En attente de stock »): move it where it really is.
        rollbackSnapshot(queryClient, snapshot)
        moveRowsOptimistic([{ id: internalId, from: fromStatus, to: res.appliedStatus }])
      }
      if (res.appliedStatus === 'AWAITING_STOCK' && status === 'confirmed') {
        setBulkNotice(t('ordersUi.movedToAwaitingStock'))
      }
      if (status === 'cancelled' && res.appliedStatus === 'RETURN_IN_TRANSIT') {
        setBulkNotice(t('ordersUi.cancelIntigoReturnKept'))
      }
      if (status === 'cancelled' && res.appliedStatus && res.appliedStatus !== 'CANCELLED' && res.appliedStatus !== 'RETURN_IN_TRANSIT') {
        setBulkNotice(t('ordersUi.cancelIntigoTransitKept'))
      }
      void loadOrders({ silent: true })
    } catch (err) {
      rollbackSnapshot(queryClient, snapshot)
      const skipped = skippedFromError(err)
      if (isPermissionDenied(err)) {
        setBulkNotice(t('ordersUi.noPermissionEdit'))
      } else if (!skipped.length) {
        toast.error(err instanceof Error && err.message ? err.message : t('ordersUi.bulkStatusFailed'))
      }
      reportSkipped(skipped)
    }
  }

  async function applyApiStatus(
    internalId: string,
    apiStatus: OrderStatusApi,
    source: 'table' | 'drawer' | 'bulk' = 'table',
    reason?: string,
    callbackAt?: string | null,
  ) {
    const ui = API_TO_UI_STATUS[apiStatus] as Status | undefined
    if (!ui) return
    await setStatus(internalId, ui, source, reason, callbackAt)
  }

  async function confirmPostpone(callbackAtIso: string) {
    if (!token || !postponeDraft?.ids.length) return
    const { ids, source } = postponeDraft
    setPostponeBusy(true)
    try {
      if (ids.length === 1) {
        await applyApiStatus(ids[0]!, 'POSTPONED', source, undefined, callbackAtIso)
      } else {
        await runBulkStatus(ids, 'POSTPONED', callbackAtIso)
      }
      setPostponeDraft(null)
    } finally {
      setPostponeBusy(false)
    }
  }

  async function runUnblockAction(ids: string[], fn: (id: string) => Promise<OrderUnblockResult>) {
    if (!token || !ids.length) return
    setUnblockBusy(true)
    try {
      for (const id of ids) {
        try {
          const res = await fn(id)
          if (res.unblocked) {
            toast.success(t('orders.unblock.done', { ref: res.ref }))
          } else {
            const reason = res.remainingReason
              ? t(res.remainingReason === 'no_template' ? 'orders.unblock.reason.no_template' : 'orders.unblock.reason.carrier')
              : t('orders.unblock.failed')
            toast.warning(t('orders.unblock.still', { reason }))
          }
        } catch (err) {
          toast.error(err instanceof Error && err.message ? err.message : t('orders.unblock.failed'))
        }
      }
      await loadOrders({ silent: true })
    } finally {
      setUnblockBusy(false)
    }
  }

  function executeOrderAction(
    action: OrderAction,
    orderId: string,
    source: 'table' | 'drawer' | 'bulk' = 'table',
  ) {
    const order = orders.find((o) => o.internalId === orderId)
    if (!order) return
    const digits = order.phone.replace(/\D/g, '')

    switch (action.id) {
      case 'view':
        openOrderDrawer(orderId)
        return
      case 'open_call_queue':
        navigate(`/app/orders/confirmation?order=${encodeURIComponent(orderId)}`)
        return
      case 'open_delivery_retry':
        navigate(`/app/orders?status=deliveryFailed&order=${encodeURIComponent(orderId)}`)
        return
      case 'confirm':
        void applyApiStatus(orderId, 'CONFIRMED', source)
        if (source !== 'bulk' && autoAdvance) advancePending(orderId)
        return
      case 'postpone': {
        setPostponeDraft({ ids: [orderId], source })
        return
      }
      case 'cancel': {
        setCancelDraft({ ids: [orderId], source })
        return
      }
      case 'mark_unreachable':
        void applyApiStatus(orderId, 'UNREACHABLE', source)
        if (source !== 'bulk' && autoAdvance) advancePending(orderId)
        return
      case 'reactivate':
        void applyApiStatus(orderId, 'PENDING', source)
        return
      case 'send_packing':
        if (parcelOnly) return
        void openPrepareDialog([orderId])
        return
      case 'view_pack_demand':
        navigate('/app/wms/preparation?tab=colis-prets')
        return
      case 'send_shipper':
        void sendShipper([orderId])
        return
      case 'cancel_shipper':
        void cancelShipper(orderId)
        return
      case 'change_warehouse':
        setWhDialogOrderId(orderId)
        return
      case 'change_carrier':
        openCarrierDialog([orderId], order.assignedCarrier?.id ?? null)
        return
      case 'reprint':
        void shipPrintSelected([orderId])
        return
      case 'cancel_shipment':
        void confirm({
          title: t('ordersUi.cancelShipmentConfirm'),
          tone: 'danger',
          confirmLabel: t('orderActions.cancelShipment'),
          cancelLabel: t('common.cancel'),
        }).then((ok) => {
          if (ok) void shipCancelSelected([orderId])
        })
        return
      case 'add_manifest':
        void addOrderToManifest(orderId)
        return
      case 'start_pack':
        if (parcelOnly) {
          navigate('/app/orders/expedition')
          return
        }
        navigate(`/app/wms/pack?orderId=${encodeURIComponent(orderId)}`)
        return
      case 'open_ship':
        navigate('/app/orders/expedition')
        return
      case 'mark_packed':
        if (parcelOnly) return
        void shipMarkPacked([orderId])
        return
      case 'receive_return':
        openReturnDialog([{ order }], 'single')
        return
      case 'delete':
        setPendingDelete([orderId])
        return
      case 'call':
        if (digits) window.open(`tel:+216${digits}`, '_self')
        return
      case 'whatsapp':
        if (digits) window.open(`https://wa.me/216${digits}`, '_blank')
        return
      case 'identify':
        window.dispatchEvent(
          new CustomEvent('erp:open-package-lookup', {
            detail: { code: order.trackingNumber || order.id },
          }),
        )
        return
      case 'pick_pack_template':
        setUnblockDraft({ kind: 'pick_template', ids: [orderId] })
        return
      case 'create_pack_template':
        setUnblockDraft({ kind: 'create_template', ids: [orderId] })
        return
      case 'shelf_release':
        setUnblockDraft({ kind: 'shelf_release', ids: [orderId] })
        return
      case 'retry_intigo':
        if (token) void runUnblockAction([orderId], (id) => retryOrderCarrier(token, id))
        return
      case 'unblock_order':
        if (token) void runUnblockAction([orderId], (id) => recheckOrderUnblock(token, id))
        return
      default:
        if (action.toStatus === 'POSTPONED') {
          setPostponeDraft({ ids: [orderId], source })
          return
        }
        if (action.toStatus) void applyApiStatus(orderId, action.toStatus, source)
        return
    }
  }

  function executeBulkAction(action: OrderAction) {
    const ids = [...selected]
    if (ids.length === 0) return
    if (action.id === 'delete') {
      setPendingDelete(ids)
      return
    }
    if (action.id === 'cancel') {
      setCancelDraft({ ids, source: 'bulk' })
      return
    }
    if (action.id === 'cancel_shipment') {
      void confirm({
        title: t('ordersUi.cancelShipmentsConfirm', { count: ids.length }),
        tone: 'danger',
        confirmLabel: t('orderActions.cancelShipment'),
        cancelLabel: t('common.cancel'),
      }).then((ok) => {
        if (ok) void shipCancelSelected()
      })
      return
    }
    if (action.id === 'send_packing') {
      if (parcelOnly) return
      const shipperIds = selectedOrders.filter((o) => o.fulfillmentProvider === 'shipper').map((o) => o.internalId)
      const localIds = ids.filter((id) => !shipperIds.includes(id))
      if (shipperIds.length) void sendShipper(shipperIds)
      if (localIds.length) void openPrepareDialog(localIds)
      return
    }
    if (action.id === 'view_pack_demand') {
      navigate('/app/wms/preparation?tab=colis-prets')
      return
    }
    if (action.id === 'send_shipper') {
      void sendShipper(ids)
      return
    }
    if (action.id === 'change_carrier') {
      const carrierIds = new Set(selectedOrders.map((o) => o.assignedCarrier?.id ?? ''))
      openCarrierDialog(ids, carrierIds.size === 1 ? ([...carrierIds][0] || null) : null)
      return
    }
    if (action.id === 'reprint') {
      void shipPrintSelected()
      return
    }
    if (action.id === 'add_manifest') {
      void shipCreateManifest()
      return
    }
    if (action.id === 'receive_return') {
      if (selectedOrders.length) openReturnDialog(selectedOrders.map((order) => ({ order })), 'bulk')
      return
    }
    if (action.id === 'mark_packed') {
      void shipMarkPacked()
      return
    }
    if (action.id === 'start_pack') {
      navigate(parcelOnly ? '/app/orders/expedition' : '/app/wms/pack')
      return
    }
    if (action.id === 'open_ship') {
      navigate('/app/orders/expedition')
      return
    }
    if (action.id === 'postpone') {
      setPostponeDraft({ ids, source: 'bulk' })
      return
    }
    if (action.id === 'pick_pack_template' || action.id === 'create_pack_template' || action.id === 'shelf_release') {
      setUnblockDraft({
        kind: action.id === 'pick_pack_template' ? 'pick_template' : action.id === 'create_pack_template' ? 'create_template' : 'shelf_release',
        ids,
      })
      return
    }
    if (action.id === 'retry_intigo') {
      if (token) void runUnblockAction(ids, (id) => retryOrderCarrier(token, id))
      return
    }
    if (action.id === 'unblock_order') {
      if (token) void runUnblockAction(ids, (id) => recheckOrderUnblock(token, id))
      return
    }
    const bulkStatus = bulkStatusForAction(action, {
      apiToUi: API_TO_UI_STATUS,
      uiToApi: UI_TO_API_STATUS,
    })
    if (bulkStatus) {
      void runBulkStatus(ids, bulkStatus)
      return
    }
    for (const id of ids) {
      executeOrderAction(action, id, 'bulk')
    }
  }

  async function resolveSelectedIds(): Promise<string[]> {
    if (!token) return []
    if (
      selectAllMatching &&
      (stage === 'confirmed' ||
        stage === 'packing' ||
        stage === 'toPack' ||
        stage === 'ready' ||
        stage === 'toPrepare' ||
        stage === 'toLabel')
    ) {
      const statusParam = stageToApiStatus(stage, flowDefs)
      const res = await fetchOrderIds(token, {
        status: statusParam,
        boutiqueId: boutiqueId !== 'all' ? boutiqueId : undefined,
        salesChannelId: salesChannelId !== 'all' ? salesChannelId : undefined,
        governorate: city !== 'all' ? city : undefined,
        lotRef: lotRefFilter.trim() || undefined,
        leadImportBatchId: leadImportBatchId.trim() || undefined,
        q: query.trim() || undefined,
        createdFrom: createdFromForPreset(datePreset),
        sort: 'createdAt',
        sortDir: newestFirst ? 'desc' : 'asc',
      })
      setMatchingTotal(res.total)
      return res.ids
    }
    return [...selected]
  }

  async function refreshPreparePrerequisites(opts?: {
    warehouseChoice?: string
    carrierId?: string
  }) {
    if (!token) return [] as PreparePrerequisiteBlocker[]
    setPreparePrereqLoading(true)
    try {
      const whChoice = opts?.warehouseChoice ?? prepareWarehouseChoice
      const carrierId = opts?.carrierId ?? prepareCarrierId
      const warehouseId = whChoice !== PREPARE_ASSIGNED ? whChoice : null
      const res = await fetchPreparePrerequisites(token, {
        warehouseId,
        carrierAccountId: prepareCarrierAccountIdForApi(carrierId),
      })
      setPrepareBlockers(res.blockers)
      return res.blockers
    } catch {
      setPrepareBlockers([])
      return [] as PreparePrerequisiteBlocker[]
    } finally {
      setPreparePrereqLoading(false)
    }
  }

  function savePrepareResume() {
    const payload: PrepareResumeState = {
      ids: prepareIds,
      warehouseChoice: prepareWarehouseChoice,
      carrierId: prepareCarrierId,
      printLabels: preparePrintLabels,
      printPicking: preparePrintPicking,
      returnPath: `${window.location.pathname}${window.location.search}`,
    }
    try {
      storageSet('prepareResume', payload)
      __storageFlushPending()
    } catch {
      /* ignore quota */
    }
  }

  function goCompletePrerequisite(blocker: PreparePrerequisiteBlocker) {
    savePrepareResume()
    setPrepareOpen(false)
    const href = blocker.href || '/app/settings/entreprise'
    const sep = href.includes('?') ? '&' : '?'
    navigate(`${href}${sep}returnPrepare=1`)
  }

  async function openPrepareDialog(
    preselectedIds?: string[],
    resume?: Partial<PrepareResumeState> | null,
  ) {
    if (!token) return
    if (preselectedIds?.length) {
      setSelected(new Set(preselectedIds))
      setSelectAllMatching(false)
      setMatchingTotal(preselectedIds.length)
    } else if (selected.size === 0 && !resume?.ids?.length) {
      return
    }
    setShipBusy(true)
    setPrepareBlockers([])
    setPrepareProgress(null)
    setPreparePreview([])
    setPrepareEstimates([])
    setPrepareForceOpen(false)
    setPrepareForceReason('')
    setPrepareInitLoading(true)
    setPrepareOpen(true)
    try {
      const ids = preselectedIds?.length
        ? [...preselectedIds]
        : resume?.ids?.length
          ? [...resume.ids]
          : await resolveSelectedIds()
      if (ids.length === 0) {
        setPrepareOpen(false)
        return
      }
      setPrepareIds(ids)
      prepareExpected.current = expectedStatusFor(ids)
      setMatchingTotal(ids.length)
      const gov = orders.find((o) => ids.includes(o.internalId))?.governorate ?? null
      // Company / warehouse / carrier blockers load alongside; warehouse and carrier
      // choices below come from the active lists, so no second check is needed.
      setPreparePrereqLoading(true)
      void fetchPreparePrerequisites(token, {
        warehouseId: null,
        carrierAccountId: prepareCarrierAccountIdForApi(resume?.carrierId || PREPARE_AUTO),
      })
        .then((res) => setPrepareBlockers(res.blockers))
        .catch(() => setPrepareBlockers([]))
        .finally(() => setPreparePrereqLoading(false))
      const [settings, accounts, warehouses, base] = await Promise.all([
        shippingSettings
          ? Promise.resolve(shippingSettings)
          : fetchShippingSettings(token),
        carrierAccounts.length
          ? Promise.resolve({ items: carrierAccounts })
          : fetchCarrierAccounts(token),
        fetchWarehouses(token),
        // Pré-contrôle sur l’entrepôt assigné ; réutilisé si le choix initial est le même.
        previewPrepareWarehouses(token, ids, null),
      ])
      setShippingSettings(settings)
      setCarrierAccounts(accounts.items)
      void fetchCarrierEstimates(token, {
        governorate: gov,
        carrierAccountIds: accounts.items.map((a) => a.id),
      })
        .then((res) => setPrepareEstimates(res.items))
        .catch(() => setPrepareEstimates([]))
      const activeWarehouses = prepareWarehouseOptions(warehouses)
      setPrepareWarehouses(activeWarehouses)
      prepareCarrierTouched.current = Boolean(resume?.carrierId)

      const choice =
        resume?.warehouseChoice &&
        (resume.warehouseChoice === PREPARE_ASSIGNED ||
          activeWarehouses.some((w) => w.id === resume.warehouseChoice))
          ? resume.warehouseChoice
          : initialWarehouseChoice(activeWarehouses, base.orders)
      setPrepareWarehouseChoice(choice)
      const preview =
        choice === PREPARE_ASSIGNED || previewMatchesWarehouse(base.orders, choice)
          ? base.orders
          : (await previewPrepareWarehouses(token, ids, choice)).orders
      setPreparePreview(preview)
      const effectiveWarehouseId =
        choice !== PREPARE_ASSIGNED
          ? choice
          : (() => {
              const assigned = new Set(
                preview
                  .filter((o) => !o.shipperRouted)
                  .map((o) => o.assignedWarehouseId)
                  .filter(Boolean),
              )
              return assigned.size === 1 ? ([...assigned][0] as string) : null
            })()
      const carrierId =
        resume?.carrierId &&
        (resume.carrierId === PREPARE_NO_CARRIER ||
          resume.carrierId === PREPARE_AUTO ||
          accounts.items.some((a) => a.id === resume.carrierId))
          ? resume.carrierId
          : defaultCarrierId({
              accounts: accounts.items,
              settingsDefaultId: settings.defaultCarrierAccountId,
              warehouseId: effectiveWarehouseId,
            })
      setPrepareCarrierId(carrierId)
      const printPrefs = readPreparePrintPrefs(user?.id)
      setPrepareGovAck(false)
      setPreparePrintLabels(resume?.printLabels ?? printPrefs.printLabels)
      setPreparePrintPicking(resume?.printPicking ?? printPrefs.printPicking)
    } catch (e) {
      setPrepareOpen(false)
      setBulkNotice(e instanceof Error ? e.message : t('ordersUi.carriersLoadError'))
    } finally {
      setPrepareInitLoading(false)
      setShipBusy(false)
    }
  }

  /** Changement d’entrepôt dans le dialogue : re-pré-contrôle + défaut livreur. */
  async function changePrepareWarehouse(choice: string) {
    if (!token) return
    setPrepareWarehouseChoice(choice)
    setPreparePreviewLoading(true)
    try {
      const target = choice === PREPARE_ASSIGNED ? null : choice
      const res = await previewPrepareWarehouses(token, prepareIds, target)
      setPreparePreview(res.orders)
      let nextCarrier = prepareCarrierId
      if (!prepareCarrierTouched.current) {
        const effectiveWarehouseId =
          choice !== PREPARE_ASSIGNED
            ? choice
            : (() => {
                const assigned = new Set(
                  res.orders
                    .filter((o) => !o.shipperRouted)
                    .map((o) => o.assignedWarehouseId)
                    .filter(Boolean),
                )
                return assigned.size === 1 ? ([...assigned][0] as string) : null
              })()
        nextCarrier = defaultCarrierId({
          accounts: carrierAccounts,
          settingsDefaultId: shippingSettings?.defaultCarrierAccountId,
          warehouseId: effectiveWarehouseId,
        })
        setPrepareCarrierId(nextCarrier)
      }
      void refreshPreparePrerequisites({
        warehouseChoice: choice,
        carrierId: nextCarrier,
      })
    } catch {
      // Le pré-contrôle précédent reste affiché ; l’envoi revérifiera.
    } finally {
      setPreparePreviewLoading(false)
    }
  }

  async function runPrepareJob(overrideIds?: string[], opts?: { force?: boolean }) {
    if (!token) return
    const ids = overrideIds?.length
      ? overrideIds
      : prepareIds.length
        ? prepareIds
        : await resolveSelectedIds()
    if (ids.length === 0) return
    const staysLabel =
      stage === 'stock'
        ? t('orders.prepare.staysAwaiting')
        : t('orders.prepare.staysConfirmed')
    const expected = pickExpected(prepareExpected.current, ids) ?? expectedStatusFor(ids)
    setShipBusy(true)
    const allOk: string[] = []
    const printableIds: string[] = []
    const allFailed: Array<{ orderId: string; reason: string; externalNumber?: string | null }> = []
    const allSkipped: SkippedOrder[] = []

    setPrepareProgress({
      done: 0,
      total: ids.length,
      ok: 0,
      failed: [],
      phase: 'checking',
    })
    // Blockers shown in the dialog are current (refreshed on every choice change);
    // the server re-checks them on send.
    if (prepareBlockers.length) {
      setPrepareProgress(null)
      setShipBusy(false)
      return
    }

    // Pré-contrôle : Shipper exclues (autre action), sans-stock écartées
    // (sauf forçage admin), déplacements d’entrepôt.
    let previewRows = preparePreview
    const targetWarehouse =
      prepareWarehouseChoice !== PREPARE_ASSIGNED ? prepareWarehouseChoice : null

    if (opts?.force) {
      const forceReason = prepareForceReason.trim()
      if (!canForcePrepare || forceReason.length < 3) {
        setPrepareProgress(null)
        setShipBusy(false)
        setBulkNotice(t('orders.prepare.forceReason'))
        return
      }
      const forceWarehouseId =
        targetWarehouse ||
        previewRows.find((o) => !o.shipperRouted && o.effectiveWarehouseId)?.effectiveWarehouseId ||
        previewRows.find((o) => !o.shipperRouted && o.assignedWarehouseId)?.assignedWarehouseId
      if (!forceWarehouseId) {
        setPrepareProgress(null)
        setShipBusy(false)
        setBulkNotice(t('orders.prepare.completeWarehouse'))
        return
      }
      const blockedIds = previewRows
        .filter((o) => !o.shipperRouted && !o.stockOk)
        .map((o) => o.orderId)
      if (blockedIds.length) {
        try {
          await forcePrepareStock(token, {
            orderIds: blockedIds,
            warehouseId: forceWarehouseId,
            reason: forceReason,
          })
          // Forced stock may promote these orders out of AWAITING_STOCK: that move is ours.
          if (expected) for (const id of blockedIds) delete expected[id]
          const refreshed = await previewPrepareWarehouses(token, ids, targetWarehouse)
          previewRows = refreshed.orders
          setPreparePreview(previewRows)
          setPrepareForceOpen(false)
          setPrepareForceReason('')
        } catch (e) {
          setPrepareProgress(null)
          setShipBusy(false)
          setBulkNotice(e instanceof Error ? e.message : t('ordersUi.forceFailed'))
          return
        }
      }
    }

    const previewById = new Map(previewRows.map((o) => [o.orderId, o]))
    const toPrepare: string[] = []
    let preExcluded = 0
    setPrepareProgress({
      done: 0,
      total: ids.length,
      ok: 0,
      failed: [],
      phase: 'sending',
    })
    try {
      for (const id of ids) {
        const preview = previewById.get(id)
        if (preview?.shipperRouted) {
          preExcluded += 1
          continue
        }
        if (preview && !preview.stockOk) {
          allFailed.push({
            orderId: id,
            reason: `${preview.reason ?? t('ordersUi.insufficientStock')} — ${staysLabel}`,
            externalNumber: preview.externalNumber,
          })
          preExcluded += 1
          continue
        }
        toPrepare.push(id)
      }
      setPrepareProgress({
        done: preExcluded,
        total: ids.length,
        ok: 0,
        failed: [...allFailed],
        phase: 'sending',
      })

      if (!toPrepare.length) {
        setPrepareProgress({
          done: ids.length,
          total: ids.length,
          ok: 0,
          failed: [...allFailed],
          phase: 'done',
        })
        setBulkNotice(
          allFailed.length
            ? t('ordersUi.failuresCount', { count: allFailed.length })
            : t('ordersUi.nothingToProcess'),
        )
        return
      }

      const enqueued = await prepareShipments(
        token,
        toPrepare,
        prepareCarrierAccountIdForApi(prepareCarrierId),
        targetWarehouse,
        pickExpected(expected, toPrepare),
      )
      for (const s of enqueued.skipped ?? []) {
        allSkipped.push(s)
        allFailed.push({
          orderId: s.orderId,
          reason: skippedReason(s),
          externalNumber: s.externalNumber,
        })
      }

      if (!enqueued.jobId) {
        setPrepareProgress({
          done: ids.length,
          total: ids.length,
          ok: 0,
          failed: [...allFailed],
          phase: 'done',
        })
        setBulkNotice(skippedSummary(allSkipped) || t('ordersUi.nothingToProcess'))
        return
      }

      setPrepareProgress({
        done: preExcluded,
        total: ids.length,
        ok: 0,
        failed: [...allFailed],
        phase: 'sending',
        jobId: enqueued.jobId,
      })

      // Poll background job until terminal (no HTTP timeout on the batch itself).
      let job = await fetchPrepareJob(token, enqueued.jobId)
      while (job.status === 'PENDING' || job.status === 'RUNNING') {
        setPrepareProgress({
          done: Math.min(ids.length, preExcluded + job.done),
          total: ids.length,
          ok: job.okCount,
          failed: [
            ...allFailed,
            ...job.failures.map((f) => ({
              orderId: f.orderId,
              reason: f.reason,
              externalNumber: f.externalNumber,
            })),
          ],
          phase: 'sending',
          jobId: job.id,
        })
        await new Promise((r) => setTimeout(r, 1_000))
        job = await fetchPrepareJob(token, enqueued.jobId)
      }

      printableIds.push(...job.succeededOrderIds)
      allOk.push(...job.succeededOrderIds)
      moveRowsOptimistic(
        job.succeededOrderIds.map((id) => ({
          id,
          from: orders.find((o) => o.internalId === id)?.status ?? null,
          to: 'PACKING' as OrderStatusApi,
        })),
      )
      for (const f of job.failures) {
        if (!allFailed.some((x) => x.orderId === f.orderId)) {
          allFailed.push({
            orderId: f.orderId,
            reason: f.reason,
            externalNumber: f.externalNumber,
          })
        }
      }

      setPrepareProgress({
        done: ids.length,
        total: ids.length,
        ok: allOk.length,
        failed: [...allFailed],
        phase: 'done',
        jobId: job.id,
        interrupted: job.status === 'CANCELLED' ? t('orders.prepare.cancelled') : undefined,
      })
      if (allFailed.some((f) => isCompanyPrepareFailure(f.reason))) {
        void refreshPreparePrerequisites()
      }
      const failedCount = allFailed.length - allSkipped.length
      const parts = [
        allOk.length ? t('ordersUi.sentToPrepare', { count: allOk.length }) : null,
        failedCount ? t('ordersUi.failuresCount', { count: failedCount }) : null,
        skippedSummary(allSkipped),
      ].filter(Boolean)
      setBulkNotice(parts.join(' — ') || t('ordersUi.nothingToProcess'))
      if (allFailed.length === 0) {
        setPrepareOpen(false)
        setSelected(new Set())
        setSelectAllMatching(false)
      }
      void loadOrders({ silent: true })
      if (printableIds.length && (preparePrintPicking || preparePrintLabels)) {
        const printedIds = [...printableIds]
        void printAfterPrepare(token, printedIds, {
          picking: preparePrintPicking,
          labels: preparePrintLabels,
          printMode: shippingSettings ? (shippingSettings.printMode === 'PDF' ? 'PDF' : 'BROWSER') : undefined,
        }).then((outcome) => {
          if (outcome.pickingError) toast.error(outcome.pickingError)
          const raw = outcome.labelsError
          if (raw === undefined) return
          if (isNoShipmentLabelError(raw)) {
            setBulkNotice(
              t(parcelOnly ? 'ordersUi.noShipmentLabelParcel' : 'ordersUi.noShipmentLabel'),
              printedIds,
              parcelOnly ? undefined : 'prepare',
            )
          } else {
            const friendly = /étiquette|code-barres|QR/i.test(raw)
              ? raw.replace(/AL[0-9A-Za-z]+/g, '').replace(/\s+/g, ' ').trim()
              : ''
            setBulkNotice(friendly || raw || t('ordersUi.labelGenerateFailed'), printedIds)
          }
        })
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : t('ordersUi.prepareError')
      setBulkNotice(message)
      setPrepareProgress((p) => (p ? { ...p, phase: 'done', interrupted: p.interrupted ?? message } : p))
      void loadOrders({ silent: true })
    } finally {
      setShipBusy(false)
    }
  }

  async function shipMarkPacked(explicitIds?: string[]) {
    if (!token) return
    const ids = explicitIds ?? (await resolveSelectedIds())
    if (ids.length === 0) return
    setShipBusy(true)
    try {
      const res = await markOrdersPacked(token, ids, expectedStatusFor(ids))
      setBulkNotice(
        [
          res.ok.length ? t('ordersUi.packedCount', { count: res.ok.length }) : null,
          res.failed.length ? t('ordersUi.failuresCount', { count: res.failed.length }) : null,
          skippedSummary(res.skipped ?? []),
        ]
          .filter(Boolean)
          .join(' — ') || t('ordersUi.nothingToPack'),
      )
      setSelected(new Set())
      setSelectAllMatching(false)
      void loadOrders({ silent: true })
    } catch (e) {
      setBulkNotice(e instanceof Error ? e.message : t('ordersUi.packError'))
    } finally {
      setShipBusy(false)
    }
  }

  /**
   * « Imprimer les étiquettes » of the « À étiqueter » tab: prints right away — the ticked rows, otherwise every label
   * not printed yet (the server list, not just this page).
   */
  async function printToLabelFromToolbar() {
    if (!token) return
    if (selectAllMatching) return shipPrintSelected()
    if (selected.size > 0) return shipPrintSelected([...selected])
    try {
      const { orderIds, missingCarrier } = await fetchScanToPrint(token)
      if (orderIds.length === 0) {
        setBulkNotice(t('ship.print.nothing'))
        return
      }
      if (missingCarrier && missingCarrier.length > 0) {
        const acc = await fetchCarrierAccounts(token)
        const active = acc.items.filter(
          (a) => a.active && (a.hasCredentials || a.carrierKey === 'test' || a.carrierKey === 'internal'),
        )
        if (!active.length) {
          setBulkNotice(t('livreur.noActive'))
          return
        }
        setAssignDialog({ orders: missingCarrier, ids: orderIds })
        return
      }
      await shipPrintSelected(orderIds)
    } catch (e) {
      setBulkNotice(e instanceof Error ? e.message : t('ship.print.error'))
    }
  }

  async function shipPrintSelected(explicitIds?: string[], opts: { skipAssign?: boolean } = {}) {
    if (!token) return
    if (senderAddress.missing) {
      setSenderOpen(true)
      return
    }
    const ids = explicitIds ?? (await resolveSelectedIds())
    if (ids.length === 0) return
    // The label shows the livreur: orders without one are given one first (dialog), never a dead end.
    if (!opts.skipAssign) {
      const missing = orders
        .filter((o) => ids.includes(o.internalId) && LIVREUR_EDITABLE_STATUSES.has(o.status) && o.assignedCarrier == null)
        .map((o) => ({ orderId: o.internalId, ref: o.id }))
      if (missing.length > 0) {
        const acc = await fetchCarrierAccounts(token)
        const active = acc.items.filter(
          (a) => a.active && (a.hasCredentials || a.carrierKey === 'test' || a.carrierKey === 'internal'),
        )
        if (!active.length) {
          setBulkNotice(t('livreur.noActive'))
          return
        }
        setAssignDialog({ orders: missing, ids })
        return
      }
    }
    setShipBusy(true)
    /** Filet de sécurité UI — ne jamais laisser les boutons grisés indéfiniment. */
    const busyWatch = window.setTimeout(() => setShipBusy(false), 15_000)
    try {
      const labelRes = await printLabelsFromClick(token, ids, { expectedStatus: expectedStatusFor(ids) })
      const printed =
        labelRes.kind === 'carrier_pdf' || labelRes.kind === 'pdf'
          ? labelRes.message || t('ordersUi.labelsPrintedByCarrier')
          : t('ordersUi.labelsCount', { count: labelRes.count ?? ids.length - labelRes.skipped.length })
      setBulkNotice([printed, skippedSummary(labelRes.skipped)].filter(Boolean).join(' — '))
      void loadOrders({ silent: true })
    } catch (e) {
      const raw = e instanceof Error ? e.message : ''
      const skipped = skippedFromError(e)
      if (skipped.length) {
        reportSkipped(skipped)
      } else if (isNoShipmentLabelError(raw)) {
        setBulkNotice(
          t(parcelOnly ? 'ordersUi.noShipmentLabelParcel' : 'ordersUi.noShipmentLabel'),
          ids,
          parcelOnly ? undefined : 'prepare',
        )
      } else {
        const friendly = /étiquette|code-barres|QR/i.test(raw)
          ? raw.replace(/AL[0-9A-Za-z]+/g, '').replace(/\s+/g, ' ').trim()
          : ''
        setBulkNotice(friendly || raw || t('ordersUi.labelGenerateFailed'), ids)
      }
    } finally {
      window.clearTimeout(busyWatch)
      setShipBusy(false)
    }
  }

  async function shipDownloadLabelsPdf() {
    if (!token) return
    const ids = await resolveSelectedIds()
    if (ids.length === 0) return
    setShipBusy(true)
    try {
      const labelRes = await downloadLabelsPdf(token, ids, expectedStatusFor(ids))
      const skipped = skippedSummary(labelRes.skipped)
      if (labelRes.kind === 'json' && labelRes.data.printedByCarrier) {
        setBulkNotice(
          [labelRes.data.message || t('ordersUi.labelsPrintedByCarrier'), skipped].filter(Boolean).join(' — '),
        )
      } else if (labelRes.kind === 'pdf') {
        downloadPdfBlob(labelRes.blob, labelRes.zpl ? 'etiquettes.zpl' : 'etiquettes.pdf')
        setBulkNotice([t('ordersUi.pdfDownloaded'), skipped].filter(Boolean).join(' — '))
      }
    } catch (e) {
      const skipped = skippedFromError(e)
      if (skipped.length) reportSkipped(skipped)
      else setBulkNotice(e instanceof Error ? e.message : t('ordersUi.pdfDownloadError'))
    } finally {
      setShipBusy(false)
    }
  }

  async function shipPrintPickingSelected() {
    if (!token) return
    const ids = await resolveSelectedIds()
    if (ids.length === 0) return
    setShipBusy(true)
    const busyWatch = window.setTimeout(() => setShipBusy(false), 15_000)
    try {
      const res = await printPickingFromClick(token, {
        orderIds: ids,
        statuses: ['PACKING', 'READY_TO_SHIP', 'CONFIRMED'],
        expectedStatus: expectedStatusFor(ids),
      })
      reportSkipped(res.skipped)
    } catch (e) {
      const skipped = skippedFromError(e)
      if (skipped.length) reportSkipped(skipped)
      else setBulkNotice(e instanceof Error ? e.message : t('ordersUi.pickListError'))
    } finally {
      window.clearTimeout(busyWatch)
      setShipBusy(false)
    }
  }

  async function shipCancelSelected(explicitIds?: string[]) {
    if (!token) return
    const ids = explicitIds ?? (await resolveSelectedIds())
    if (ids.length === 0) return
    setShipBusy(true)
    const expected = expectedStatusFor(ids)
    try {
      let ok = 0
      let failed = 0
      const skipped: SkippedOrder[] = []
      for (const id of ids) {
        try {
          await cancelShipment(token, id, expected?.[id])
          ok++
        } catch (e) {
          const gone = skippedFromError(e)
          if (gone.length) skipped.push(...gone)
          else failed++
        }
      }
      setBulkNotice(
        [
          ok ? t('ordersUi.bulkCancelledCount', { count: ok }) : null,
          failed ? t('ordersUi.bulkFailedCount', { count: failed }) : null,
          skippedSummary(skipped),
        ]
          .filter(Boolean)
          .join(', '),
      )
      setSelected(new Set())
      setSelectAllMatching(false)
      void loadOrders({ silent: true })
    } finally {
      setShipBusy(false)
    }
  }

  async function shipCreateManifest(only?: string[]) {
    if (!token) return
    const ids = only ?? (await resolveSelectedIds())
    if (ids.length === 0) return
    setShipBusy(true)
    try {
      const res = await createManifest(token, { orderIds: ids, expectedStatus: expectedStatusFor(ids) })
      const skipped = res.skipped ?? []
      setSelected(new Set())
      setSelectAllMatching(false)
      if (skipped.length) {
        // Stay on the list so the skipped orders can be seen; the manifest has the others.
        setBulkNotice(
          [t('ordersUi.manifestCreated', { count: ids.length - skipped.length }), skippedSummary(skipped)].join(' — '),
        )
        void loadOrders({ silent: true })
        return
      }
      setBulkNotice(t('ordersUi.manifestCreated', { count: ids.length }))
      window.location.assign('/app/orders/expedition')
    } catch (e) {
      const skipped = skippedFromError(e)
      if (skipped.length) reportSkipped(skipped)
      else setBulkNotice(e instanceof Error ? e.message : t('ordersUi.manifestError'))
    } finally {
      setShipBusy(false)
    }
  }

  async function addOrderToManifest(orderId: string) {
    if (!token) return
    setShipBusy(true)
    try {
      const [manifests, pending] = await Promise.all([
        fetchManifests(token),
        fetchUnmanifestedOrders(token),
      ])
      const order = pending.items.find((o) => o.id === orderId)
      if (!order) {
        setBulkNotice(t('ordersUi.notManifestable'))
        return
      }
      const res = await addOrdersToManifests([order], {
        manifests: manifests.items,
        create: (o) => createManifestFor(token, o),
        add: (manifestId, id) => addManifestItem(token, manifestId, id),
      })
      const failure = res.failures[0]
      if (failure || !res.firstManifestId) {
        setBulkNotice(
          failure?.error instanceof Error ? failure.error.message : t('ordersUi.manifestError'),
        )
        return
      }
      navigate(`/app/orders/expedition?manifest=${encodeURIComponent(res.firstManifestId)}`)
    } catch (e) {
      setBulkNotice(e instanceof Error ? e.message : t('ordersUi.manifestError'))
    } finally {
      setShipBusy(false)
    }
  }

  async function selectAllMatchingFilters() {
    if (!token) return
    setShipBusy(true)
    try {
      const statusParam = stageToApiStatus(stage, flowDefs)
      const res = await fetchOrderIds(token, {
        status: statusParam,
        boutiqueId: boutiqueId !== 'all' ? boutiqueId : undefined,
        salesChannelId: salesChannelId !== 'all' ? salesChannelId : undefined,
        governorate: city !== 'all' ? city : undefined,
        lotRef: lotRefFilter.trim() || undefined,
        leadImportBatchId: leadImportBatchId.trim() || undefined,
        q: query.trim() || undefined,
        createdFrom: createdFromForPreset(datePreset),
      })
      setSelected(new Set(res.ids))
      setSelectAllMatching(true)
      setMatchingTotal(res.total)
    } catch (e) {
      setBulkNotice(e instanceof Error ? e.message : t('ordersUi.selectionError'))
    } finally {
      setShipBusy(false)
    }
  }

  async function confirmReturns() {
    if (!token || !returnDialog || returnSaving) return
    setReturnSaving(true)
    try {
      let ok = 0
      let failed = 0
      const skipped: SkippedOrder[] = []
      const bulk = returnDialog.mode === 'bulk'
      const expected = bulk ? expectedStatusFor(returnDialog.orders.map((o) => o.internalId)) : undefined
      for (const order of returnDialog.orders) {
        const returnDecisions = order.lines.map((line) => {
          const key = `${order.internalId}:${line.lineIndex}`
          const packMode = returnPackModes[key]
          const selected = returnPackSelected[key]
          return {
            lineIndex: line.lineIndex,
            variantId: line.variantId,
            mode: returnModes[key] ?? ('RETURN_IN' as const),
            ...(line.isBundle && line.bundleComponents?.length
              ? {
                  packMode: packMode ?? 'whole',
                  selectedComponents:
                    packMode === 'partial' && selected
                      ? Object.entries(selected)
                          .filter(([, qty]) => qty > 0)
                          .map(([variantId, qty]) => ({ variantId, qty }))
                      : undefined,
                }
              : {}),
          }
        })
        try {
          await patchOrderStatus(token, order.internalId, 'RETURNED', undefined, {
            source: bulk ? 'bulk' : 'drawer',
            returnDecisions,
            expectedStatus: expected?.[order.internalId],
          })
          ok++
        } catch (e) {
          const gone = skippedFromError(e)
          if (gone.length) skipped.push(...gone)
          else failed++
        }
      }
      setReturnDialog(null)
      if (bulk) {
        setSelected(new Set())
        setBulkNotice(
          [
            ok ? t('ordersUi.returnsSaved', { count: ok }) : null,
            failed ? t('ordersUi.failuresCount', { count: failed }) : null,
            skippedSummary(skipped),
          ]
            .filter(Boolean)
            .join(', '),
        )
      }
      void loadOrders({ silent: true })
    } finally {
      setReturnSaving(false)
    }
  }

  function reload() {
    if (listBusy) return
    void loadOrders()
  }

  async function removeIds(ids: string[]) {
    if (!token || !manageApps) {
      setPendingDelete(null)
      return
    }
    const drop = new Set(ids)
    const prev = orders
    const expected = expectedStatusFor(ids)
    setOrders((current) => current.filter((item) => !drop.has(item.internalId)))
    setSelected((current) => {
      const next = new Set(current)
      for (const id of ids) next.delete(id)
      return next
    })
    if (openId && drop.has(openId)) setOpenId(null)
    setPendingDelete(null)
    const results = await Promise.allSettled(ids.map((id) => deleteOrder(token, id, expected?.[id])))
    const skipped = results.flatMap((r) => (r.status === 'rejected' ? skippedFromError(r.reason) : []))
    if (results.some((r) => r.status === 'rejected')) {
      setOrders(prev)
      if (skipped.length) reportSkipped(skipped)
      else void loadOrders({ silent: true })
    } else {
      void loadOrders({ silent: true })
    }
  }

  function dateLabel(order: OrderRow) {
    return formatOrderListDate(order.createdAt, t)
  }

  function isUrgent(order: OrderRow) {
    return order.status === 'pending' && ((order.agoUnit === 'hours' && order.agoCount >= 24) || order.agoUnit === 'days')
  }

  /** Âge dans l’étape (« il y a 22 h »), orange au SLA de l’étape, rouge au double. */
  function ageCell(order: OrderRow): { label: string; tone: OrderAgeTone; title: string } {
    const since = order.statusEnteredAt ? new Date(order.statusEnteredAt).getTime() : order.sort
    const hours = Math.max(0, (Date.now() - since) / 3_600_000)
    const label =
      hours < 1
        ? t('orders.age.min', { count: Math.max(1, Math.round(hours * 60)) })
        : hours < 48
          ? t('orders.age.hour', { count: Math.floor(hours) })
          : t('orders.age.day', { count: Math.floor(hours / 24) })
    const sla = listQ.data?.statusSlaHours?.[UI_TO_API_STATUS[order.status] ?? ''] ?? null
    const tone: OrderAgeTone = sla == null ? 'ok' : hours >= sla * 2 ? 'late' : hours >= sla ? 'warn' : 'ok'
    const title = [new Date(since).toLocaleString(locale), sla != null ? t('orders.age.sla', { count: sla }) : null]
      .filter(Boolean)
      .join(' · ')
    return { label, tone, title }
  }

  /** Alertes de la ligne, triées par gravité (rouge → neutre). */
  function orderFlags(order: OrderRow): OrderFlag[] {
    // « Annulée · <raison> » lives in the Statut pill; a cancelled order has no actionable alert.
    if (isDeadOrderStatus(order.status)) return []
    const flags: OrderFlag[] = []
    const syncError =
      order.status === 'confirmed'
        ? order.shipmentLastError ||
          (order.fulfillmentError && order.fulfillmentError !== 'SENDING' ? order.fulfillmentError : null)
        : null
    if (syncError) {
      flags.push({
        id: 'sync',
        icon: CloudAlert,
        tone: 'red',
        label: t('ordersUi.flag.syncError', { error: localizeStoredReason({ reason: syncError }, t) }),
        short: t('ordersUi.flagShort.syncError'),
      })
    }
    if (
      LIVREUR_EDITABLE_STATUSES.has(order.status) &&
      !order.assignedCarrier &&
      !order.shipmentSyncedAt
    ) {
      flags.push({
        id: 'noCarrier',
        icon: Truck,
        tone: 'amber',
        showLabel: true,
        label: t('livreur.noActive'),
        short: t('livreur.noActive'),
      })
    }
    if (order.isLead) {
      flags.push({
        id: 'lead',
        icon: Phone,
        tone: 'violet',
        showLabel: true,
        label: t('leads.badge', { campaign: order.leadCampaign || '—' }),
        short: t('leads.badge', { campaign: order.leadCampaign || '—' }),
      })
    }
    if (order.isFree) {
      const code = (order.freeReason ?? '').split(':')[0]?.trim() || 'OTHER'
      const reasonKey = `orderForm.freeReason.${code}` as 'orderForm.freeReason.OTHER'
      const reason = code === 'OTHER' && order.freeReason?.includes(':')
        ? order.freeReason.slice(order.freeReason.indexOf(':') + 1).trim()
        : t(reasonKey)
      flags.push({
        id: 'free',
        icon: Gift,
        tone: 'violet',
        showLabel: true,
        label: t('ordersUi.flag.free', { reason }),
        short: t('ordersUi.flagShort.free'),
      })
    }
    if (order.hasUndefinedKit) {
      flags.push({
        id: 'undefinedKit',
        icon: Boxes,
        tone: 'red',
        showLabel: true,
        label: t('ordersUi.flag.undefinedKit'),
        short: t('ordersUi.flagShort.undefinedKit'),
      })
    }
    if (
      (order.status === 'confirmed' || order.status === 'stock') &&
      !order.releasedToWarehouseAt
    ) {
      const reason = order.unreleasedReason
      flags.push({
        id: 'unreleased',
        icon: Truck,
        tone: 'amber',
        showLabel: true,
        label: (() => {
          const base = reason
            ? `${t('orders.unreleased.chip')} · ${t(
                reason === 'address'
                  ? 'orders.unreleased.address'
                  : reason === 'carrier'
                    ? 'orders.unreleased.carrier'
                    : 'orders.unreleased.stock',
              )}`
            : t('orders.unreleased.chip')
          if (!order.shipmentLastError) return base
          return `${base} · ${localizeStoredReason({ reason: order.shipmentLastError }, t)}`
        })(),
        short: t('orders.unreleased.chip'),
      })
    }
    if (isUrgent(order)) {
      flags.push({ id: 'sla', icon: AlarmClock, tone: 'red', label: t('ordersUi.flag.slaLate'), short: t('ordersUi.flagShort.slaLate') })
    }
    if (order.probableDuplicate) {
      flags.push({ id: 'duplicate', icon: CopyX, tone: 'violet', label: t('ordersUi.flag.duplicate'), short: t('ordersUi.flagShort.duplicate') })
    }
    if (
      (order.status === 'pending' || order.status === 'rescheduled' || order.status === 'stock') &&
      !order.confirmedAt
    ) {
      flags.push(
        (order.attemptCount ?? 0) > 0
          ? {
              id: 'unanswered',
              icon: PhoneMissed,
              tone: 'amber',
              label: t('ordersUi.flag.unanswered', { count: order.attemptCount ?? 0 }),
              short: t('ordersUi.flagShort.unanswered', { count: order.attemptCount ?? 0 }),
            }
          : {
              id: 'notCalled',
              icon: PhoneOff,
              tone: 'blue',
              ghost: true,
              label: t('ordersUi.flag.notCalled'),
              short: t('ordersUi.flagShort.notCalled'),
            },
      )
    }
    if (order.districtFallback) {
      flags.push({
        id: 'address',
        icon: MapPinOff,
        tone: 'amber',
        label: t('ordersUi.flag.districtFallback', { district: order.districtFallback }),
        short: t('ordersUi.flagShort.districtFallback'),
      })
    } else if (!order.governorate || !order.city || order.city === '—') {
      flags.push({ id: 'address', icon: MapPinOff, tone: 'violet', label: t('ordersUi.flag.addressIncomplete'), short: t('ordersUi.flagShort.address') })
    }
    if ((order.status === 'packing' || order.status === 'ready') && order.shipmentSyncedAt && !order.labelPrintedAt) {
      flags.push({ id: 'notPrinted', icon: Printer, tone: 'violet', label: t('ordersUi.flag.notPrinted'), short: t('ordersUi.flagShort.notPrinted') })
    }
    if (order.status === 'confirmed' && (order.printCount ?? 0) > 0) {
      // « À étiqueter »: printing keeps the stage — the badge says the label was printed (×N = reprinted).
      const printedMany = (order.printCount ?? 0) > 1
      flags.push({
        id: 'printed',
        icon: PrinterCheck,
        tone: 'neutral',
        showLabel: true,
        label: printedMany
          ? t('orders.badge.printedMany', { count: order.printCount ?? 0 })
          : t('orders.badge.printed'),
      })
    } else if ((order.printCount ?? 0) > 1) {
      flags.push({
        id: 'reprinted',
        icon: PrinterCheck,
        tone: 'neutral',
        label: t('orders.badge.reprinted', { count: order.printCount ?? 0 }),
        short: t('orders.badge.reprinted', { count: order.printCount ?? 0 }),
      })
    }
    if (order.notes?.trim()) {
      flags.push({
        id: 'note',
        icon: StickyNote,
        tone: 'neutral',
        label: t('ordersUi.courierNoteWith', { note: order.notes.trim() }),
        short: t('ordersUi.flagShort.note'),
      })
    }
    if (order.nonPhysicalOnly) {
      flags.push({
        id: 'noShip',
        icon: Package,
        tone: 'neutral',
        showLabel: true,
        label: t('ordersUi.flag.noShip'),
        short: t('ordersUi.flagShort.noShip'),
      })
    }
    return flags
  }

  type TabStep = FlowStep
  function isTabActive(step: TabStep) {
    if (step.stageId) return searchParams.get('stageId') === step.stageId
    if (searchParams.get('stageId')) return false
    if (stage === step.id || stageParam === step.id) return true
    if ('flow' in step && step.flow) {
      const api = UI_TO_API_STATUS[stageParam as Status]
      if (api && step.flow.statuses.includes(api)) return true
      if (
        step.flow.id === 'toConfirm' &&
        (stageParam === 'pending' || stageParam === 'rescheduled' || stageParam === 'unreachable')
      ) {
        return true
      }
      if (step.flow.id === 'inDelivery' && (stageParam === 'shipped' || stageParam === 'delivering')) {
        return true
      }
      if (step.flow.id === 'awaitingStock' && stageParam === 'stock') return true
      if (step.flow.id === 'awaitingParcel' && stageParam === 'parcel') return true
      if ((step.flow.id === 'toPrepare' || step.flow.id === 'toLabel') && stageParam === 'confirmed') {
        return true
      }
      if (step.flow.id === 'toPack' && stageParam === 'packing') return true
    }
    return false
  }
  const activeTabId = orderedTabs.find((step) => isTabActive(step))?.id ?? null

  const measureStripFit = useCallback(() => {
    const strip = tabScroll.current
    const measure = tabMeasureRef.current
    if (!strip || !measure) return
    const nodes = [...measure.querySelectorAll<HTMLElement>('[data-measure-tab]')]
    if (!nodes.length) return
    const ids = nodes.map((n) => n.dataset.measureTab ?? '')
    if (belowMd) {
      setStripTabIds((prev) =>
        prev && prev.length === ids.length && prev.every((id, i) => id === ids[i]) ? prev : ids,
      )
      return
    }
    // Tablet: always keep « Toutes » + the active tab; everything else goes to « Plus ».
    if (compactTabs) {
      const keep = new Set<string>()
      if (ids.includes('all')) keep.add('all')
      if (activeTabId) keep.add(activeTabId)
      const nextIds = ids.filter((id) => keep.has(id))
      setStripTabIds((prev) =>
        prev && prev.length === nextIds.length && prev.every((id, i) => id === nextIds[i]) ? prev : nextIds,
      )
      return
    }
    const avail = strip.clientWidth
    const widths = nodes.map((n) => n.getBoundingClientRect().width)
    const gap = 4
    const tabCountForStrip = (index: number): number | null => {
      const step = orderedTabs[index]
      if (!step) return 0
      // Until counts arrive, keep every strip tab visible (do not shove them into Plus).
      if (!countsReady) return null
      if (step.stageId) return byStage[step.stageId] ?? 0
      if ('flow' in step && step.flow) return flowTabCount(countsQ.data, step.flow)
      return step.id === 'all' ? stageCounts.all : stageCounts[step.ui as Stage]
    }
    /** Active → Toutes → non-empty tabs (display order); empty tabs go to Plus unless active. */
    const stripRank = (id: string, index: number) => {
      if (id && id === activeTabId) return 0
      if (id === 'all') return 1
      const count = tabCountForStrip(index)
      if (count == null || count > 0) return 2 + index
      return Number.POSITIVE_INFINITY
    }
    const ranked = ids
      .map((id, i) => ({ id, i, rank: stripRank(id, i) }))
      .sort((a, b) => a.rank - b.rank || a.i - b.i)
    let used = 0
    const fit = new Set<number>()
    for (const item of ranked) {
      if (!Number.isFinite(item.rank)) continue
      const w = widths[item.i] ?? 0
      const need = w + (fit.size ? gap : 0)
      // Only force Active + Toutes onto the strip; other tabs go to Plus when they would clip under it.
      const force = item.rank <= 1
      if (force || used + need <= avail + 0.5) {
        fit.add(item.i)
        used += need
      }
    }
    // Keep display order (left-to-right) among the tabs that fit.
    const nextIds = ids.filter((_, i) => fit.has(i))
    setStripTabIds((prev) =>
      prev && prev.length === nextIds.length && prev.every((id, i) => id === nextIds[i]) ? prev : nextIds,
    )
  }, [activeTabId, belowMd, byStage, compactTabs, countsQ.data, countsReady, orderedTabs, stageCounts])

  useLayoutEffect(() => {
    const strip = tabScroll.current
    if (!strip) return
    const ro = new ResizeObserver(() => measureStripFit())
    ro.observe(strip)
    return () => ro.disconnect()
  }, [measureStripFit, tabIdsKey, orderedTabs.length])

  const stripTabs = useMemo(() => {
    if (!stripTabIds) return orderedTabs
    const allow = new Set(stripTabIds)
    return orderedTabs.filter((step) => allow.has(step.id))
  }, [orderedTabs, stripTabIds])

  const moreMenuTabs = useMemo(() => {
    const inStrip = new Set(stripTabs.map((s) => s.id))
    const overflow = orderedTabs.filter((s) => !inStrip.has(s.id))
    const seen = new Set<string>()
    const out: FlowStep[] = []
    for (const step of [...overflow, ...plusTabSteps]) {
      if (seen.has(step.id)) continue
      seen.add(step.id)
      out.push(step)
    }
    return out
  }, [orderedTabs, stripTabs, plusTabSteps])

  const activePlusId = moreMenuTabs.find((step) => isTabActive(step))?.id ?? null
  /** Tooltip of a tab: filters say they are filters; the merged In delivery tab lists both counts. */
  function tabTip(step: TabStep): string | null {
    if (step.isFilter) return t('orders.flow.filterTip')
    if (step.id === 'all') return t('orders.flow.allTip')
    if (!step.tipParts?.length) return null
    return flowStepParts(countsQ.data, step)
      .map((part) => `${part.label} : ${countsReady ? part.count : '…'}`)
      .join(' · ')
  }
  function tabCount(step: TabStep): number | null {
    if (!countsReady) return null
    if (step.stageId) return byStage[step.stageId] ?? 0
    if ('flow' in step && step.flow) return flowTabCount(countsQ.data, step.flow)
    return step.id === 'all' ? stageCounts.all : stageCounts[step.ui as Stage]
  }
  /** Same filters `openTab(step)` will produce, first page. */
  function listFiltersForTab(step: TabStep) {
    const ui = step.id === 'all' || step.ui === 'all' ? 'all' : parseStage(String(step.ui))
    const tabFlow = 'flow' in step ? step.flow : null
    return {
      ...listFilters,
      status: stageToApiStatus(ui, flowDefs),
      stageId: step.stageId ?? undefined,
      stockKind:
        (ui === 'stock' || ui === 'awaitingStock') && stockKind !== 'all'
          ? (stockKind as 'confirmed' | 'uncalled')
          : undefined,
      released: tabFlow?.released,
      releaseBlocked: tabFlow?.releaseBlocked ? ('1' as const) : undefined,
      scheduled: tabFlow?.scheduled,
      page: 1,
    }
  }
  const tabPrefetchTimer = useRef<number | null>(null)
  function prefetchTab(step: TabStep) {
    if (!token || !queryScope || isTabActive(step)) return
    if (tabPrefetchTimer.current != null) window.clearTimeout(tabPrefetchTimer.current)
    tabPrefetchTimer.current = window.setTimeout(() => {
      tabPrefetchTimer.current = null
      void prefetchOrdersList(queryClient, token, queryScope, listFiltersForTab(step))
    }, TAB_PREFETCH_DELAY_MS)
  }
  function cancelTabPrefetch() {
    if (tabPrefetchTimer.current == null) return
    window.clearTimeout(tabPrefetchTimer.current)
    tabPrefetchTimer.current = null
  }
  function openTab(step: TabStep) {
    patchParams(
      {
        status: step.id === 'all' ? null : step.ui === 'all' ? null : String(step.ui),
        stageId: step.stageId,
        stockKind:
          step.ui === 'stock' || step.ui === 'awaitingStock'
            ? stockKind === 'all'
              ? null
              : stockKind
            : null,
      },
      true,
    )
  }
  /** Actions rapides au survol : confirmer, appeler, imprimer (selon le statut et le rôle). */
  const QUICK_ACTION_IDS = ['reprint', 'view'] as const
  function navigateOrder(delta: number) {
    if (!openId) return
    const index = pageRows.findIndex((o) => o.internalId === openId)
    if (index < 0) return
    const next = pageRows[index + delta]
    if (next) {
      setOpenId(next.internalId)
      setDrawerNotes(next.notes)
      setDrawerInternalNote(next.internalNote ?? '')
    }
  }

  function advancePending(fromId: string) {
    const pending = pageRows.filter((o) => o.status === 'pending' && o.internalId !== fromId)
    if (pending[0]) {
      setOpenId(pending[0].internalId)
      setDrawerNotes(pending[0].notes)
      setDrawerInternalNote(pending[0].internalNote ?? '')
    } else setOpenId(null)
  }

  function openOrderDrawer(internalId: string) {
    const order = orders.find((o) => o.internalId === internalId)
    setOpenId(internalId)
    setDrawerNotes(order?.notes ?? '')
    setDrawerInternalNote(order?.internalNote ?? '')
  }

  function runStagePrimaryAction() {
    if (stage === 'toConfirm' || stage === 'pending' || stage === 'rescheduled' || stage === 'unreachable') {
      navigate('/app/orders/confirmation')
      return
    }
    if (parcelOnly && (stage === 'awaitingParcel' || stage === 'parcel')) {
      navigate('/app/wms/preparation?tab=colis-prets')
      return
    }
    if (parcelOnly && (stage === 'toLabel' || stage === 'confirmed')) {
      void printToLabelFromToolbar()
      return
    }
    if (stage === 'releaseBlocked' || stage === 'notReleased') {
      const targets = selectedOrders.length
        ? selectedOrders
        : pageRows.filter((o) => o.status === 'confirmed' || o.status === 'stock' || o.status === 'parcel')
      if (!targets.length) {
        void alert({ title: t('orders.primary.needOrders'), confirmLabel: t('dialog.ok') })
        return
      }
      setSelected(new Set(targets.map((o) => o.internalId)))
      void executeBulkAction({
        id: 'send_packing',
        label:
          stage === 'releaseBlocked'
            ? t('orders.primary.retryRelease')
            : t('orders.primary.sendPacking'),
        icon: 'package',
        primary: true,
      })
      return
    }
    if (
      !parcelOnly &&
      warehouseReleaseMode === 'MANUAL' &&
      (stage === 'confirmed' || stage === 'stock' || stage === 'awaitingStock' || stage === 'toPrepare')
    ) {
      const targets = selectedOrders.length
        ? selectedOrders
        : pageRows.filter((o) => o.status === 'confirmed' || o.status === 'stock')
      if (!targets.length) {
        void alert({ title: t('orders.primary.needOrders'), confirmLabel: t('dialog.ok') })
        return
      }
      setSelected(new Set(targets.map((o) => o.internalId)))
      void executeBulkAction({
        id: 'send_packing',
        label: t('orders.primary.sendPacking'),
        icon: 'package',
        primary: true,
      })
      return
    }
    if (!parcelOnly && stage === 'toPrepare' && warehouseReleaseMode !== 'MANUAL') {
      navigate('/app/wms/preparation')
      return
    }
    if (stage === 'packing' || stage === 'toPack') {
      setScanModalOpen(true)
      return
    }
    if (stage === 'shipped' || stage === 'delivering' || stage === 'inDelivery') {
      navigate('/app/orders/expedition')
      return
    }
    if (stage === 'deliveryFailed') {
      navigate('/app/orders?status=deliveryFailed')
      void alert({ title: t('orders.primary.relanceHint'), confirmLabel: t('dialog.ok') })
      return
    }
    if (stage === 'returns') {
      navigate('/app/orders/returns')
    }
  }

  /** Empty tab: say what it holds and where the next step is (« Aucune commande à étiqueter · Voir Expédier »). */
  const emptyCopy: { title: string; next: { label: string; run: () => void } | null } = (() => {
    const toShip = { label: t('ordersUi.empty.seeShip'), run: () => navigate('/app/orders/expedition') }
    if (stage === 'toLabel' || (parcelOnly && stage === 'confirmed')) {
      return { title: t('ordersUi.empty.toLabel'), next: toShip }
    }
    if (stage === 'ready') return { title: t('ordersUi.empty.ready'), next: toShip }
    if (stage === 'packing' || stage === 'toPack') return { title: t('ordersUi.empty.packing'), next: null }
    if (stage === 'shipped' || stage === 'delivering' || stage === 'inDelivery') {
      return { title: t('ordersUi.empty.inDelivery'), next: null }
    }
    return { title: t('orders.emptyTab'), next: null }
  })()

  function stagePrimaryLabel(): string | null {
    if (stage === 'toConfirm' || stage === 'pending' || stage === 'rescheduled' || stage === 'unreachable') {
      return t('orders.primary.openCallQueue')
    }
    if (parcelOnly && (stage === 'awaitingParcel' || stage === 'parcel')) {
      return t('orders.primary.viewPackDemand')
    }
    if (parcelOnly && (stage === 'toLabel' || stage === 'confirmed')) {
      return t('orders.primary.printLabels')
    }
    if (stage === 'releaseBlocked') return t('orders.primary.retryRelease')
    if (stage === 'notReleased') return t('orders.primary.sendPacking')
    if (
      !parcelOnly &&
      warehouseReleaseMode === 'MANUAL' &&
      (stage === 'confirmed' || stage === 'stock' || stage === 'awaitingStock' || stage === 'toPrepare')
    ) {
      return t('orders.primary.sendPacking')
    }
    if (!parcelOnly && stage === 'toPrepare' && warehouseReleaseMode !== 'MANUAL') {
      return t('settings.inv.wms.openPreparation')
    }
    if (stage === 'packing' || stage === 'toPack') return t('orders.primary.scanPack')
    if (stage === 'shipped' || stage === 'delivering' || stage === 'inDelivery') {
      return t('orders.primary.carrierTracking')
    }
    if (stage === 'deliveryFailed') return t('orders.primary.relance')
    if (stage === 'returns') return t('orders.primary.receiveReturns')
    return null
  }

  function toggleCol(id: ToggleColId) {
    setVisibleCols((current) => {
      const next = new Set(current)
      if (next.has(id)) {
        if (next.size <= 1) return current
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  useEffect(() => {
    if (openOrder) {
      setDrawerNotes(openOrder.notes)
      setDrawerInternalNote(openOrder.internalNote ?? '')
    }
  }, [openOrder])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const tag = (event.target as HTMLElement | null)?.tagName
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (event.target as HTMLElement | null)?.isContentEditable
      if ((event.key === 'k' && (event.metaKey || event.ctrlKey)) || (event.key === '/' && !typing)) {
        event.preventDefault()
        searchRef.current?.focus()
        return
      }
      if (!openId && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        // Table keyboard: J/K move the row focus, X ticks the focused row (Enter opens it natively); off while a modal is open.
        const key = event.key.toLowerCase()
        if ((key === 'j' || key === 'k' || key === 'x') && !document.body.hasAttribute('data-scroll-locked')) {
          const rows = Array.from(tableBoxRef.current?.getElementsByTagName('tr') ?? []).filter(
            (row) => row.querySelector('input[data-order-status]'),
          )
          const focusedRow = document.activeElement instanceof Element ? document.activeElement.closest('tr') : null
          const index = focusedRow ? rows.indexOf(focusedRow as HTMLTableRowElement) : -1
          if (key === 'x') {
            if (index >= 0) {
              event.preventDefault()
              rows[index]!.querySelector<HTMLInputElement>('input[data-order-status]')?.click()
            }
            return
          }
          if (rows.length === 0) return
          event.preventDefault()
          const next = key === 'j' ? Math.min(rows.length - 1, index + 1) : Math.max(0, index < 0 ? 0 : index - 1)
          rows[next]!.focus()
          rows[next]!.scrollIntoView({ block: 'nearest' })
          return
        }
      }
      if (!openId || typing) return
      const current = orders.find((o) => o.internalId === openId)
      if (!current) return
      if (event.key === 'Escape') {
        // First Esc closes an open popover/menu/select; a second Esc closes the drawer.
        if (hasOpenAlPop()) return
        setOpenId(null)
        return
      }
      if (event.key === 'j' || event.key === 'J') {
        event.preventDefault()
        navigateOrder(1)
      } else if (event.key === 'k' || event.key === 'K') {
        event.preventDefault()
        navigateOrder(-1)
      } else if (event.key === 'c' || event.key === 'C') {
        event.preventDefault()
        void setStatus(current.internalId, 'confirmed')
        if (autoAdvance) advancePending(current.internalId)
      } else if (event.key === 'a' || event.key === 'A') {
        event.preventDefault()
        setCancelDraft({ ids: [current.internalId], source: 'drawer' })
      } else if (event.key === 'r' || event.key === 'R') {
        event.preventDefault()
        setPostponeDraft({ ids: [current.internalId], source: 'drawer' })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const rowApiImpl: OrderRowApi = {
    armHoverPreview,
    clearHoverPreview,
    openOrderDrawer,
    toggleOne,
    reload: () => void loadOrders({ silent: true }),
    selectNextStatus,
    executeOrderAction,
    removeParcelFromLot: (order) => void removeParcelFromLot(order),
  }
  const rowApiRef = useRef(rowApiImpl)
  useLayoutEffect(() => {
    rowApiRef.current = rowApiImpl
  })
  const rowApi = useMemo<OrderRowApi>(
    () => ({
      armHoverPreview: (order, event) => rowApiRef.current.armHoverPreview(order, event),
      clearHoverPreview: () => rowApiRef.current.clearHoverPreview(),
      openOrderDrawer: (id) => rowApiRef.current.openOrderDrawer(id),
      toggleOne: (id, shiftKey) => rowApiRef.current.toggleOne(id, shiftKey),
      reload: () => rowApiRef.current.reload(),
      selectNextStatus: (order, entry) => rowApiRef.current.selectNextStatus(order, entry),
      executeOrderAction: (action, orderId) => rowApiRef.current.executeOrderAction(action, orderId),
      removeParcelFromLot: (order) => rowApiRef.current.removeParcelFromLot(order),
    }),
    [],
  )
  const activeColsKey = activeCols.map((c) => c.id).join(',')
  const showRefCol = visibleCols.has('ref')
  const phoneUnderClient = hidePhoneCol
  const rowEnv = useMemo<OrderRowEnv>(
    () => ({
      activeCols,
      showRef: showRefCol,
      phoneUnderClient,
      rowsStale,
      motionEnabled,
      parcelOnly,
      token: token ?? null,
      carrierEditable,
      selectColWidthPx,
      t,
      stageLabel,
      govLabel,
    }),
    // activeCols is rebuilt every render; its ids are the identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeColsKey, showRefCol, phoneUnderClient, rowsStale, motionEnabled, parcelOnly, token, carrierEditable, selectColWidthPx, t, stageLabel, govLabel],
  )
  const slaHours = listQ.data?.statusSlaHours
  const workflowStagesData = workflowQ.data?.stages
  // Per-order display values: rebuilt when the rows or what the helpers read change, not on hover/selection.
  const rowDerivedMap = useMemo(
    () => {
      const map = new Map<OrderRow, OrderRowDerived>()
      const rowOrders = readyLotGroups ? readyLotGroups.flatMap((g) => g.orders) : renderedRows
      for (const order of rowOrders) {
        const actions = getOrderActions(toActionContext(order), orderAccess)
        map.set(order, {
          actions,
          quickActions: QUICK_ACTION_IDS.flatMap((id) => actions.filter((a) => a.id === id)),
          nextStatuses: nextStatuses(order),
          flags: orderFlags(order),
          age: ageCell(order),
          dateLabel: dateLabel(order),
        })
      }
      return map
    },
    // The helpers are re-declared every render; these are the values they read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [readyLotGroups, renderedRows, t, locale, stageLabel, orderAccess, packStation, reservationMode, workflowStagesData, slaHours, stage, canPickTemplate, canShelfRelease, canShippingUnblock],
  )
  const livreurSelection = useMemo(
    () => ({ ids: [...selected], orders: selectedOrders }),
    [selected, selectedOrders],
  )
  const getOrdersScrollElement = useCallback(
    () => scrollRootRef.current ?? document.querySelector<HTMLElement>('[data-orders-scroll]'),
    [],
  )
  /** A screenful with the page, the rows below the fold right after. */
  const allRows = useAfterFirstPaint()
  function tableRows(rows: ReactElement[]): ReactNode {
    if (!allRows && !readyLotGroups) return rows.slice(0, FIRST_PAINT_ROWS)
    if (readyLotGroups || rows.length <= VIRTUAL_ROWS_MIN) return rows
    return (
      <VirtualTableRows
        rows={rows}
        colSpan={columns.length}
        getScrollElement={getOrdersScrollElement}
        estimateSize={ORDER_ROW_ESTIMATE_PX}
      />
    )
  }

  const arrivals = usePendingArrivals(rowScope)
  /** « Afficher »: the orders that entered this tab join the rows, from the top. */
  function showArrivals() {
    dropPendingArrivals(rowScope)
    if (pageIndex !== 0) patchParams({ page: '1' })
    const scroll = document.querySelector('[data-orders-scroll]')
    if (scroll instanceof HTMLElement) scroll.scrollTo({ top: 0 })
    void loadOrders({ silent: true })
  }

  const pageBootstrapping =
    !listInputsReady || (!rowsReady && !listQ.isError && !listQ.data)
  const kpiLoading =
    pageBootstrapping || kpiRefreshing || kpiFirstLoad || (countsQ.isPending && !countsQ.data)
  const orderKpiItems = useMemo(() => {
    const counts = countsQ.data
    const period = kpiDashQ.data?.period
    const seriesRaw = kpiDashQ.data?.series ?? []
    const compare = kpiDashQ.data?.compareSeries ?? []
    // Cut the current-period series at "now" so today's sparkline does not flat-line into future
    // hours; the bucket still in progress is drawn dotted.
    const { series, openEnd } = (() => {
      if (!seriesRaw.length || !period) return { series: seriesRaw, openEnd: false }
      const fromMs = Date.parse(period.from)
      const toMs = Date.parse(period.to)
      if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return { series: seriesRaw, openEnd: false }
      const hourly = (seriesRaw[0]?.day ?? '').includes('T')
      const stepMs = hourly ? 3_600_000 : 86_400_000
      const upToNow = Math.max(1, Math.floor((toMs - fromMs) / stepMs) + 1)
      const n = Math.min(seriesRaw.length, upToNow)
      // `period.to` is "now": when the series reaches it, its last bucket is still in progress.
      return { series: seriesRaw.slice(0, n), openEnd: n === upToNow }
    })()
    const spark = (card: OrdersKpiCardKey) => ordersKpiSparkValues(series, card)
    const compareSpark = (card: OrdersKpiCardKey) =>
      compare.length ? ordersKpiSparkValues(compare, card) : undefined
    const tooltipKey =
      kpiPeriod === 'today'
        ? 'orders.kpi.deltaTooltip.today'
        : kpiPeriod === '7d'
          ? 'orders.kpi.deltaTooltip.7d'
          : kpiPeriod === '30d'
            ? 'orders.kpi.deltaTooltip.30d'
            : kpiPeriod === 'month'
              ? 'orders.kpi.deltaTooltip.month'
              : 'orders.kpi.deltaTooltip.30d'
    const tip = (current: number, previous: number | undefined) =>
      previous == null
        ? undefined
        : t(tooltipKey, { current, previous })
    const kpis = kpiDashQ.data?.kpis
    const rates = kpiDashQ.data?.rates
    return [
      {
        key: 'all',
        label: t('orders.kpi.orders'),
        definition:
          kpis?.orders.shop != null && kpis?.orders.leads != null
            ? t('orders.kpi.orders.breakdown', {
                total: kpis.orders.value ?? 0,
                shop: kpis.orders.shop,
                leads: kpis.orders.leads,
              })
            : t('orders.kpi.orders.def'),
        value: kpis?.orders.value ?? 0,
        delta: kpis?.orders.delta ?? null,
        deltaTooltip: tip(kpis?.orders.value ?? 0, kpis?.orders.previous),
        sparkline: spark('all'),
        compareSparkline: compareSpark('all'),
        sparklineOpenEnd: openEnd,
      },
      {
        key: 'pending',
        label: t('orders.kpi.pending'),
        definition: t('orders.kpi.pending.def'),
        value:
          kpiSource === 'all'
            ? (counts?.byStatus.PENDING ?? 0)
            : (kpiDashQ.data?.attention.counts.byStatus.PENDING ?? 0),
        // Live backlog — not a period metric (no delta / sparkline).
      },
      {
        key: 'confirmationRate',
        label: t('orders.kpi.confirmationRate'),
        definition: t('orders.kpi.confirmationRate.def'),
        value: formatOrdersKpiRate(
          rates?.confirmation.value ?? kpis?.confirmationRate,
          rates?.confirmation.den,
        ),
        delta: rates?.confirmation.delta ?? null,
        deltaUnit: 'pts' as const,
        deltaTooltip:
          rates?.confirmation.value != null && rates.confirmation.previous != null
            ? tip(rates.confirmation.value, rates.confirmation.previous)
            : undefined,
        sparkline: spark('confirmationRate'),
        compareSparkline: compareSpark('confirmationRate'),
        sparklineOpenEnd: openEnd,
      },
      {
        key: 'delivered',
        label: t('orders.kpi.delivered'),
        definition: t('orders.kpi.delivered.def'),
        value: kpis?.delivered.value ?? 0,
        delta: kpis?.delivered.delta ?? null,
        deltaTooltip: tip(kpis?.delivered.value ?? 0, kpis?.delivered.previous),
        sparkline: spark('delivered'),
        compareSparkline: compareSpark('delivered'),
        sparklineOpenEnd: openEnd,
      },
      {
        key: 'returns',
        label: t('orders.kpi.returns'),
        definition: t('orders.kpi.returns.def'),
        value: kpis?.returned.value ?? 0,
        delta: kpis?.returned.delta ?? null,
        deltaTooltip: tip(kpis?.returned.value ?? 0, kpis?.returned.previous),
        deltaInvert: true,
        sparkline: spark('returns'),
        compareSparkline: compareSpark('returns'),
        sparklineOpenEnd: openEnd,
      },
    ]
  }, [countsQ.data, kpiDashQ.data, kpiPeriod, kpiSource, t])
  const kpiLeading = useMemo(
    () => (
      <div className="flex items-center gap-1.5">
        <PeriodSelect value={kpiRange} onChange={setKpiRange} />
        <FilterSelect
          aria-label={t('orders.kpi.source')}
          value={kpiSource}
          onValueChange={(v) => setKpiSource(v === 'shop' || v === 'leads' ? v : 'all')}
        >
          <FilterSelectItem value="all">{t('orders.kpi.source.all')}</FilterSelectItem>
          <FilterSelectItem value="shop">{t('orders.kpi.source.shop')}</FilterSelectItem>
          <FilterSelectItem value="leads">{t('orders.kpi.source.leads')}</FilterSelectItem>
        </FilterSelect>
      </div>
    ),
    [kpiRange, kpiSource, setKpiRange, t],
  )

  const exportFilteredCsv = useCallback(() => {
    if (!pageRows.length) {
      toast.info(t('orders.exportEmpty'))
      return
    }
    const toastId = toast.loading(t('orders.exporting'))
    const cols = activeCols
    const header = cols.map((c) => t(c.key)).join(',')
    const lines = pageRows.map((order) =>
      cols
        .map((c) =>
          csvEscape(
            orderCsvCell(order, c.id, {
              statusLabel: orderListStatusLabel(order, t, stageLabel, UI_TO_API_STATUS),
              gov: govLabel(order.governorate),
              deadTotal: t('ordersUi.deadTotal'),
            }),
          ),
        )
        .join(','),
    )
    const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `commandes-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.update(toastId, {
      tone: 'success',
      message: t('orders.exportDone', { count: pageRows.length }),
    })
  }, [pageRows, activeCols, t, stageLabel, govLabel])

  return (
    <PageShell className={cn(dt.primary, 'h-auto min-h-0 gap-4 overflow-visible p-0')} style={dtFont}>
      <div data-skeleton-block="kpi">
        <KpiStrip
          items={orderKpiItems}
          leading={kpiLeading}
          loading={kpiLoading}
          aria-label={t('orders.kpi.strip')}
        />
      </div>
      <OrdersHeaderActions fallbackClassName="mb-3 flex shrink-0 flex-wrap items-center justify-end gap-2">
        <ResponsiveHeaderActions
          primary={
            canCreateOrder ? (
              <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="size-3.5" />
                {t('orders.create')}
              </Button>
            ) : undefined
          }
          overflow={[
            { id: 'reload', label: t('orders.reload'), onSelect: () => reload() },
            ...(canExportOrders
              ? [{ id: 'export', label: t('orders.export'), onSelect: () => exportFilteredCsv() }]
              : []),
            ...(canImportLeads
              ? [{ id: 'import-leads', label: t('leads.import'), onSelect: () => setLeadsOpen(true) }]
              : []),
          ]}
          desktop={
            <div className="flex items-center gap-1.5">
              <Tooltip>
                <TooltipTrigger asChild>
                  <IconButton
                    icon={
                      <RefreshIcon spinning={listBusy || listQ.isFetching || countsQ.isFetching || exactQ.isFetching} />
                    }
                    label={t('orders.reload')}
                    variant="secondary"
                    size="icon"
                    onClick={reload}
                  />
                </TooltipTrigger>
                <TooltipContent>
                  <UpdatedAgo since={updatedAtMs} />
                </TooltipContent>
              </Tooltip>
              {canExportOrders ? (
                <Button type="button" variant="secondary" onClick={() => exportFilteredCsv()}>
                  {t('orders.export')}
                </Button>
              ) : null}
              {canImportLeads ? (
                <Button type="button" variant="secondary" onClick={() => setLeadsOpen(true)}>
                  {t('leads.import')}
                </Button>
              ) : null}
              {canCreateOrder ? (
                <Button type="button" onClick={() => setCreateOpen(true)}>
                  {t('orders.create')}
                </Button>
              ) : null}
            </div>
          }
        />
      </OrdersHeaderActions>

      <SurfaceCard
        className={cn(
          'relative flex flex-col overflow-visible p-0 shadow-card',
          selected.size > 0 && 'pb-24',
        )}
      >
        {/* Sentinel: when it leaves the scrollport under the sticky page header, the chrome is stuck. */}
        <div ref={toolbarSentinelRef} aria-hidden className="pointer-events-none h-px w-full" />
        <div
          ref={tableBoxRef}
          className={cn(
            'min-w-0',
            belowMd &&
              'max-md:[&_[data-dt-header-scroll]]:hidden max-md:[&_[data-dt-body-scroll]]:hidden max-md:[&_[data-dt-body-scroll]+*]:hidden',
          )}
        >
        <DataTable
          bare
          density="list"
          stickyTop="var(--sticky-header-h)"
          stickyChromeRef={stickyChromeRef}
          stickyChromeStuck={toolbarStuck}
          stickyAddon={
            <>
        {/* Status pills + search/filters — lives in the same sticky chrome as the column header */}
        <div
          ref={toolbarRowRef}
          data-skeleton-block="table"
          className="flex min-h-11 shrink-0 flex-col gap-1.5 border-b border-surface-border-subtle bg-card px-2 py-1.5 md:flex-row md:items-center md:gap-1 md:py-0"
        >
          <div className="relative flex min-w-0 w-full items-center gap-1 md:flex-1">
          <div className="relative min-w-0 flex-1">
            {/* Offscreen measure row: exact chip widths for fit → Plus overflow. */}
            <div
              ref={tabMeasureRef}
              aria-hidden
              className="pointer-events-none absolute flex h-0 overflow-hidden opacity-0"
            >
              {orderedTabs.map((step) => {
                const count = tabCount(step)
                const badge = count == null ? null : formatBadgeCount(count)
                const pinned = isPinned(tabPrefs, step.id)
                return (
                  <span
                    key={step.id}
                    data-measure-tab={step.id}
                    className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-body-md whitespace-nowrap"
                  >
                    {pinned ? <Pin className="size-3 shrink-0" aria-hidden /> : null}
                    {step.isFilter ? <ListFilter className="size-3 shrink-0" aria-hidden /> : null}
                    {step.color ? <span className="size-1.5 rounded-full" /> : null}
                    {step.label}
                    {badge ? (
                      <span className="text-erp-xs font-medium tabular-nums">{badge}</span>
                    ) : null}
                  </span>
                )
              })}
            </div>
            <div
              ref={tabScroll}
              role="tablist"
              className={cn(
                'flex items-center gap-1 overflow-x-auto overflow-y-hidden scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
                belowMd && 'snap-x snap-mandatory px-0.5',
              )}
            >
              {stripTabs.map((step, index) => {
                const active = isTabActive(step)
                const count = tabCount(step)
                const zero = count === 0
                const exact =
                  count != null && count > 0
                    ? new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(count)
                    : null
                const tip = tabTip(step)
                const a11y =
                  exact != null
                    ? tip
                      ? `${step.label} · ${exact} · ${tip}`
                      : `${step.label} · ${exact}`
                    : tip
                      ? `${step.label} · ${tip}`
                      : step.label
                const pinned = isPinned(tabPrefs, step.id)
                const movable = true
                const lastPinned = pinned && !isPinned(tabPrefs, stripTabs[index + 1]?.id ?? '')
                return (
                  <ContextMenu key={step.id}>
                    <TabTip tip={tip}>
                    <ContextMenuTrigger asChild disabled={!movable}>
                      <button
                        type="button"
                        role="tab"
                        data-tab-chip
                        data-tab-id={step.id}
                        aria-selected={active}
                        aria-label={a11y}
                        title={exact ?? tip ?? undefined}
                        draggable={movable}
                        onClick={() => {
                          cancelTabPrefetch()
                          openTab(step)
                        }}
                        onPointerEnter={() => prefetchTab(step)}
                        onPointerLeave={cancelTabPrefetch}
                        onFocus={() => prefetchTab(step)}
                        onDragStart={(e) => {
                          if (!movable) return
                          e.dataTransfer.effectAllowed = 'move'
                          e.dataTransfer.setData('text/plain', step.id)
                          setDragTabId(step.id)
                        }}
                        onDragOver={(e) => {
                          if (!dragTabId || !movable || dragTabId === step.id) return
                          e.preventDefault()
                          e.dataTransfer.dropEffect = 'move'
                          if (dropTabId !== step.id) setDropTabId(step.id)
                        }}
                        onDragLeave={() => setDropTabId((id) => (id === step.id ? null : id))}
                        onDrop={(e) => {
                          e.preventDefault()
                          if (dragTabId) setTabPrefs((prev) => reorderTab(tabIds, prev, dragTabId, step.id))
                          setDragTabId(null)
                          setDropTabId(null)
                        }}
                        onDragEnd={() => {
                          setDragTabId(null)
                          setDropTabId(null)
                        }}
                        className={cn(
                          'relative inline-flex h-7 shrink-0 snap-start items-center gap-1.5 rounded-lg px-2.5 text-body-md whitespace-nowrap transition-[background-color,color,opacity] duration-[120ms]',
                          active
                            ? 'bg-[var(--segment-active)] font-medium text-foreground'
                            : zero
                              ? 'font-medium text-muted-foreground opacity-55'
                              : 'font-medium text-muted-foreground hover:bg-surface-fill',
                          dragTabId === step.id && 'opacity-40',
                          dropTabId === step.id &&
                            'before:absolute before:inset-y-1 before:start-0 before:w-0.5 before:rounded-full before:bg-brand',
                          lastPinned && 'me-1.5 after:absolute after:inset-y-1.5 after:-end-1 after:w-px after:bg-surface-border',
                        )}
                      >
                        {pinned ? <Pin className="size-3 shrink-0 text-content-secondary" aria-hidden /> : null}
                        {step.isFilter ? <ListFilter className="size-3 shrink-0 text-content-secondary" aria-hidden /> : null}
                        {step.color ? (
                          <span className="size-1.5 rounded-full" style={{ background: step.color }} />
                        ) : null}
                        <span aria-hidden>{step.label}</span>
                        <PulseCount
                          value={count}
                          exactLabel={exact ?? undefined}
                          className={cn(
                            'text-erp-xs font-medium tabular-nums text-muted-foreground',
                          )}
                        />
                      </button>
                    </ContextMenuTrigger>
                    </TabTip>
                    <ContextMenuContent>
                      <ContextMenuItem onSelect={() => setTabPrefs((prev) => togglePin(prev, step.id))}>
                        {pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}
                        {pinned ? t('ordersUi.tabs.unpin') : t('ordersUi.tabs.pin')}
                      </ContextMenuItem>
                      <ContextMenuItem
                        disabled={!canMoveTab(tabIds, tabPrefs, step.id, -1)}
                        onSelect={() => setTabPrefs((prev) => moveTab(tabIds, prev, step.id, -1))}
                      >
                        <ChevronLeft className="rtl:rotate-180" aria-hidden />
                        {t('ordersUi.tabs.moveStart')}
                      </ContextMenuItem>
                      <ContextMenuItem
                        disabled={!canMoveTab(tabIds, tabPrefs, step.id, 1)}
                        onSelect={() => setTabPrefs((prev) => moveTab(tabIds, prev, step.id, 1))}
                      >
                        <ChevronRight className="rtl:rotate-180" aria-hidden />
                        {t('ordersUi.tabs.moveEnd')}
                      </ContextMenuItem>
                      <ContextMenuSeparator />
                      <ContextMenuItem onSelect={() => setTabPrefs(EMPTY_TAB_PREFS)}>
                        <RotateCcw aria-hidden />
                        {t('ordersUi.tabs.reset')}
                      </ContextMenuItem>
                    </ContextMenuContent>
                  </ContextMenu>
                )
              })}
            </div>
          </div>
          {moreMenuTabs.length > 0 && !belowMd ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  'inline-flex h-7 shrink-0 items-center gap-1 rounded-lg px-2.5 text-body-md',
                  activePlusId
                    ? 'bg-[var(--segment-active)] text-foreground'
                    : 'text-muted-foreground hover:bg-surface-fill',
                )}
              >
                {t('orders.tabsMore')}
                <ChevronDown className="size-3.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-96 w-64 overflow-auto">
                <DropdownMenuLabel>{t('orders.tabsMore')}</DropdownMenuLabel>
                {moreMenuTabs.map((step) => {
                  const count = tabCount(step)
                  const badge = count == null ? null : formatBadgeCount(count)
                  const exact =
                    count != null && count > 0
                      ? new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(count)
                      : undefined
                  return (
                  <DropdownMenuItem key={step.id} textValue={step.label} onSelect={() => openTab(step)}>
                    {step.color ? (
                      <span className="size-2 shrink-0 rounded-full" style={{ background: step.color }} />
                    ) : (
                      <LayoutGrid aria-hidden />
                    )}
                    <span className={cn('min-w-0 flex-1 truncate', isTabActive(step) && 'font-medium')}>
                      {step.label}
                    </span>
                    {badge ? (
                      <span title={exact} className="ms-3">
                        <RollingNumber value={badge} className="tabular-nums text-content-secondary" />
                      </span>
                    ) : null}
                  </DropdownMenuItem>
                  )
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          </div>
          <div className="flex w-full min-w-0 flex-col gap-1.5 md:ms-auto md:w-auto md:flex-row md:items-center md:ps-2">
            <label className="flex h-7 w-full min-w-0 items-center gap-1.5 rounded-lg px-2.5 text-muted-foreground shadow-[inset_0_0_0_1px_var(--surface-border)] md:w-[16.25rem] md:min-w-[180px] md:shrink">
              <Search className="size-3.5 shrink-0" />
              <input
                type="search"
                name="app-search"
                autoComplete="off"
                ref={searchRef}
                value={qDraft}
                onChange={(e) => setQDraft(e.target.value)}
                placeholder={t('orders.searchClient')}
                className="w-full min-w-0 bg-transparent text-foreground outline-none placeholder:text-muted-foreground"
                style={{ fontSize: 13 }}
              />
            </label>
            <div className="flex min-w-0 items-center gap-1.5">
            <Popover open={filtersOpen} onOpenChange={setFiltersOpen}>
              <PopoverTrigger asChild>
                <Button type="button" variant="secondary" size="sm" aria-expanded={filtersOpen}>
                  <Filter />
                  {t('orders.filters')}
                  {filterChips.length ? (
                    <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-fill px-1.5 text-body-xs font-semibold tabular-nums">
                      {filterChips.length}
                    </span>
                  ) : null}
                </Button>
              </PopoverTrigger>
            <PopoverContent align="start" className="w-72 gap-2 p-3">
              <div className="text-th uppercase tracking-wide text-content-secondary">
                {t('orders.filters')}
              </div>
              <FilterSelect className="w-full text-label-sm font-medium" aria-label={t('orders.searchScope')} value={scope} onValueChange={(v) => setScope(v as Scope)}>
                <FilterSelectItem value="all">{t('orders.searchScopeAll')}</FilterSelectItem>
                <FilterSelectItem value="phone">{t('orders.searchPhone')}</FilterSelectItem>
                <FilterSelectItem value="ref">{t('orders.searchRef')}</FilterSelectItem>
              </FilterSelect>
              <FilterSelect
                className="w-full text-label-sm font-medium"
                aria-label={t('orders.filterCity')}
                value={city}
                onValueChange={(v) => patchParams({ governorate: v === 'all' ? null : v }, true)}
              >
                <FilterSelectItem value="all">{t('orders.allCities')}</FilterSelectItem>
                {governorates.map((name) => (
                  <FilterSelectItem key={name} value={name}>
                    {govLabel(name)}
                  </FilterSelectItem>
                ))}
              </FilterSelect>
              <input
                value={lotRefFilter}
                onChange={(e) => patchParams({ lotRef: e.target.value.trim() || null }, true)}
                placeholder={t('orders.filterLot')}
                aria-label={t('orders.filterLot')}
                className="h-9 w-full rounded-lg border border-surface-border bg-white px-2 text-body-sm outline-none dark:border-white/10 dark:bg-transparent"
              />
              <FilterSelect
                className="w-full text-label-sm font-medium"
                aria-label={t('orders.filterBoutique')}
                value={boutiqueId}
                onValueChange={(v) =>
                  patchParams({ boutiqueId: v === 'all' ? null : v, salesChannelId: null }, true)
                }
              >
                <FilterSelectItem value="all">{t('orders.filterBoutique')}</FilterSelectItem>
                {channelOptions.boutiques.map((b) => (
                  <FilterSelectItem key={b.id} value={b.id}>
                    {b.name}
                  </FilterSelectItem>
                ))}
              </FilterSelect>
              <FilterSelect
                className="w-full text-label-sm font-medium"
                aria-label={t('orders.filterChannel')}
                value={salesChannelId}
                onValueChange={(v) => patchParams({ salesChannelId: v === 'all' ? null : v }, true)}
              >
                <FilterSelectItem value="all">{t('orders.filterChannel')}</FilterSelectItem>
                {channelOptions.channels
                  .filter((c) => !c.hiddenFromFilters)
                  .filter((c) => boutiqueId === 'all' || c.boutiqueId === boutiqueId)
                  .map((c) => (
                    <FilterSelectItem key={c.id} value={c.id}>
                      {c.name}
                    </FilterSelectItem>
                  ))}
              </FilterSelect>
              <FilterSelect
                className="w-full text-label-sm font-medium"
                aria-label={t('orders.filterConfirmation')}
                value={confirmationFilter}
                onValueChange={(v) =>
                  patchParams({ tag: v === 'shipper' ? 'confirmation:shipper' : null }, true)
                }
              >
                <FilterSelectItem value="all">{t('orders.filterConfirmation')}</FilterSelectItem>
                <FilterSelectItem value="shipper">{t('orders.filterConfirmationShipper')}</FilterSelectItem>
              </FilterSelect>
              <FilterSelect
                className="w-full text-label-sm font-medium"
                aria-label={t('orders.filterFree')}
                value={freeFilter ? '1' : 'all'}
                onValueChange={(v) => patchParams({ free: v === '1' ? '1' : null }, true)}
              >
                <FilterSelectItem value="all">{t('orders.filterFree')}</FilterSelectItem>
                <FilterSelectItem value="1">{t('orders.filterFreeOnly')}</FilterSelectItem>
              </FilterSelect>
              <FilterSelect
                className="w-full text-label-sm font-medium"
                aria-label={t('orders.filterDate')}
                value={datePreset}
                onValueChange={(v) => patchParams({ datePreset: v === 'all' ? null : v }, true)}
              >
                <FilterSelectItem value="all">{t('orders.filterDate')}</FilterSelectItem>
                <FilterSelectItem value="today">{t('orders.dateToday')}</FilterSelectItem>
                <FilterSelectItem value="7d">{t('orders.date7')}</FilterSelectItem>
                <FilterSelectItem value="30d">{t('orders.date30')}</FilterSelectItem>
              </FilterSelect>
              <FilterSelect
                className="w-full text-label-sm font-medium"
                aria-label={t('orders.sortUpdated')}
                value={newestFirst ? 'new' : 'old'}
                onValueChange={(v) => patchParams({ sortDir: v === 'new' ? 'desc' : 'asc' })}
              >
                <FilterSelectItem value="new">{t('orders.sortUpdated')}</FilterSelectItem>
                <FilterSelectItem value="old">{t('orders.oldest')}</FilterSelectItem>
              </FilterSelect>
            </PopoverContent>
          </Popover>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <IconButton
                  icon={<LayoutGrid />}
                  label={t('orders.viewMenu')}
                  variant="secondary"
                  size="icon"
                />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                {toLabelTab ? null : (
                  <DropdownMenuItem
                    onSelect={(e) => {
                      e.preventDefault()
                    }}
                    className="cursor-default focus:bg-transparent"
                  >
                    <span className="text-body-xs uppercase tracking-wide text-content-secondary">
                      {t('orders.columnsVisible')}
                    </span>
                  </DropdownMenuItem>
                )}
                <div className="max-h-52 overflow-y-auto py-1">
                  {(toLabelTab ? [] : TOGGLE_COLS).map((col) => (
                    <label
                      key={col.id}
                      className="flex cursor-pointer items-center gap-2.5 px-2 py-1.5 text-body-md text-content hover:bg-surface-hover"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={visibleCols.has(col.id)}
                        onChange={() => toggleCol(col.id)}
                        className="size-3.5 accent-inverse dark:accent-neutral-100"
                      />
                      <span className="min-w-0 truncate">{t(col.key)}</span>
                    </label>
                  ))}
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
            <IconButton
              icon={<Rows3 />}
              label={t('orders.sortUpdated')}
              variant="secondary"
              size="icon"
              onClick={() => patchParams({ sortDir: newestFirst ? 'asc' : 'desc' })}
            />
            </div>
          </div>
        </div>

        {stage === 'stock' || stage === 'awaitingStock' ? (
          <div className="flex shrink-0 flex-col gap-2 border-b border-surface-border-subtle px-3 py-2">
            <AnimatedTabs
              ariaLabel={t('orders.stockChipAll')}
              items={[
                { id: 'all', label: t('orders.stockChipAll') },
                { id: 'confirmed', label: t('orders.stockChipConfirmed') },
                { id: 'uncalled', label: t('orders.stockChipUncalled') },
              ]}
              value={stockKind}
              onChange={(id) => patchParams({ stockKind: id === 'all' ? null : id }, true)}
            />
            {purchaseNeeds.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5 text-body-xs">
                <span className={cn('font-medium', dt.secondary)}>{t('orders.purchaseNeeds')} :</span>
                {purchaseNeeds.slice(0, 8).map((n) => (
                  <span
                    key={n.variantId}
                    className="inline-flex items-center rounded-md bg-caution-soft px-1.5 py-0.5 font-medium text-caution-strong"
                    title={`${n.title}${n.sku ? ` (${n.sku})` : ''}`}
                  >
                    {t(n.need > 1 ? 'ordersUi.purchaseNeedMany' : 'ordersUi.purchaseNeedOne', {
                      title: n.title,
                      available: n.available,
                      need: n.need,
                    })}
                  </span>
                ))}
                {purchaseNeeds.length > 8 ? (
                  <span className={dt.tertiary}>+{purchaseNeeds.length - 8}</span>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {filterChips.length > 0 ||
        stagePrimaryLabel() ||
        (parcelOnly && (stage === 'toLabel' || stage === 'confirmed')) ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-surface-border-subtle px-3 py-2">
            {filterChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={chip.clear}
                className="inline-flex h-7 max-w-[180px] items-center gap-1 truncate rounded-full bg-fill px-2 text-body-sm text-content hover:bg-fill-hover"
                title={chip.label}
              >
                <span className="truncate">{chip.label}</span>
                <X className="size-3 shrink-0" />
              </button>
            ))}
            {filterChips.length > 1 ? (
              <button
                type="button"
                className="h-7 text-button text-content-secondary hover:text-content"
                onClick={() => {
                  for (const chip of filterChips) chip.clear()
                }}
              >
                {t('orders.clearFilters')}
              </button>
            ) : null}
            <div className="ms-auto flex shrink-0 items-center gap-1.5">
              {parcelOnly && (stage === 'toLabel' || stage === 'confirmed') ? (
                <Button type="button" variant="secondary" onClick={() => navigate('/app/orders/expedition')}>
                  <Truck />
                  {t('ship.button')}
                </Button>
              ) : null}
              {stagePrimaryLabel() ? (
                <Button
                  type="button"
                  disabled={
                    (stage === 'confirmed' ||
                      stage === 'stock' ||
                      stage === 'toPrepare' ||
                      stage === 'notReleased' ||
                      stage === 'releaseBlocked' ||
                      stage === 'toLabel' ||
                      stage === 'awaitingStock') &&
                    shipBusy
                  }
                  onClick={() => void runStagePrimaryAction()}
                >
                  {(stage === 'packing' || stage === 'toPack') && <ScanLine />}
                  {stagePrimaryLabel()}
                  {(stage === 'packing' || stage === 'toPack') && scanBatchRows.length > 0 ? (
                    <span className="rounded-md bg-white/20 px-1.5 text-body-xs tabular-nums dark:bg-black/10">
                      {scanBatchRows.length}
                    </span>
                  ) : null}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        <PassToIntigoBanner />
        <NewOrdersBanner count={arrivals} onShow={showArrivals} />
            </>
          }
          columns={columns}
          label={t('nav.orders.list')}
          loading={listBusy}
          dimmed={rowsStale}
          skeletonRows={10}
          renderSkeletonCell={(column, index) => <OrderSkeletonCell columnId={column.id} index={index} />}
          isEmpty={!listBusy && pageRows.length === 0}
          empty={
            showConnectEmpty ? (
              <span>
                {t('orders.emptyConnectChannels')}{' '}
                <Link
                  to="/app/settings/canaux"
                  className="font-medium text-content underline underline-offset-2"
                >
                  {t('orders.emptyConnectChannelsLink')}
                </Link>
              </span>
            ) : (
              <div className="flex flex-col items-center gap-3 py-4">
                <div className="flex size-12 items-center justify-center rounded-full bg-fill">
                  <Search className="size-5 text-content-secondary" />
                </div>
                <p className="text-heading-md text-content">{emptyCopy.title}</p>
                {emptyCopy.next ? (
                  <Button type="button" variant="secondary" onClick={emptyCopy.next.run}>
                    {emptyCopy.next.label}
                  </Button>
                ) : stagePrimaryLabel() ? (
                  <Button type="button" onClick={() => void runStagePrimaryAction()}>
                    {stagePrimaryLabel()}
                  </Button>
                ) : null}
              </div>
            )
          }
        >
          {tableRows((readyLotGroups
            ? readyLotGroups.flatMap((g) => {
                const items: Array<
                  | { kind: 'lot'; group: (typeof readyLotGroups)[number] }
                  | { kind: 'order'; order: OrderRow; groupKey: string; index: number; exiting: boolean }
                > = g.lotId ? [{ kind: 'lot', group: g }] : []
                const collapsed = g.lotId != null && collapsedLotKeys.has(g.key)
                const exiting = exitingLotKeys.has(g.key)
                if (!collapsed || exiting) {
                  g.orders.forEach((o, index) =>
                    items.push({ kind: 'order', order: o, groupKey: g.key, index, exiting }),
                  )
                }
                return items
              })
            : renderedRows.map((order) => ({
                kind: 'order' as const,
                order,
                groupKey: null as string | null,
                index: 0,
                exiting: false,
              }))
          ).map((item) => {
            if (item.kind === 'lot') {
              const g = item.group
              const collapsed = collapsedLotKeys.has(g.key) && !exitingLotKeys.has(g.key)
              const groupIds = g.orders.map((o) => o.internalId)
              const selectedInGroup = groupIds.filter((id) => selected.has(id)).length
              const allGroupSelected =
                groupIds.length > 0 && selectedInGroup === groupIds.length
              const someGroupSelected =
                selectedInGroup > 0 && selectedInGroup < groupIds.length
              return (
                <LotGroupHeaderRow
                  key={`lot-group-${g.key}`}
                  colSpan={columns.length}
                  carrierName={g.carrierName}
                  carrierKey={g.carrierKey}
                  day={g.day}
                  orderCount={g.orders.length}
                  codSum={g.codSum}
                  collapsed={collapsed}
                  onToggle={() => toggleLotGroup(g.key)}
                  showCheckbox
                  checked={allGroupSelected}
                  indeterminate={someGroupSelected}
                  onCheckChange={(checked) => {
                    if (rowsStale) return
                    setSelectAllMatching(false)
                    setSelected((prev) => {
                      const next = new Set(prev)
                      for (const id of groupIds) {
                        if (checked) next.add(id)
                        else next.delete(id)
                      }
                      return next
                    })
                  }}
                  onPrintManifest={() => void printLotManifest(g.lotId!)}
                  onHandOver={() => void askLotHandOver(g.lotId!, g.carrierName ?? t('lots.noCarrier'))}
                  printBusy={lotBusy?.lotId === g.lotId && lotBusy.action === 'print'}
                  handOverBusy={lotBusy?.lotId === g.lotId && lotBusy.action === 'handOver'}
                />
              )
            }
            const order = item.order
            const isSelected = selected.has(order.internalId)
            return (
              <OrderListRow
                key={order.internalId}
                order={order}
                derived={rowDerivedMap.get(order)!}
                selected={isSelected}
                highlighted={highlightedIds.has(order.internalId)}
                fresh={freshRowIds.has(order.internalId)}
                leaving={leavingIds.has(order.internalId)}
                exiting={item.exiting}
                groupKey={item.groupKey}
                rowIndex={item.index}
                prepack={prepackByOrderId[order.internalId] ?? null}
                livreurTargets={isSelected && selected.size > 1 ? livreurSelection : null}
                env={rowEnv}
                api={rowApi}
              />
            )
          }))}
        </DataTable>
        {belowMd ? (
          <div
            className="md:hidden border-t border-surface-border-subtle"
            role="list"
            aria-label={t('nav.orders.list')}
            aria-busy={listBusy || rowsStale}
          >
            {listBusy && !pageRows.length
              ? Array.from({ length: 8 }, (_, i) => (
                  <div key={i} className="space-y-2 border-b border-surface-border-subtle px-3 py-3">
                    <Skeleton className="h-4 w-3/5" />
                    <Skeleton className="h-3 w-4/5" />
                  </div>
                ))
              : null}
            {!listBusy && pageRows.length === 0
              ? <div className="px-3 py-8 text-center text-body-md text-content-secondary">{emptyCopy.title}</div>
              : (allRows ? renderedRows : renderedRows.slice(0, FIRST_PAINT_ROWS)).map((order) => (
                  <OrderMobileCard
                    key={order.internalId}
                    order={order}
                    derived={rowDerivedMap.get(order)!}
                    govLabel={govLabel}
                    stageLabel={stageLabel}
                    t={t}
                    onOpen={() => rowApi.openOrderDrawer(order.internalId)}
                  />
                ))}
          </div>
        ) : null}
      </div>

        {hoverPreview ? (
          <div
            aria-hidden
            className="pointer-events-none fixed z-50 w-[292px] rounded-xl border border-surface-border bg-surface-3 p-3 shadow-pop"
            style={{ top: hoverPreview.top, left: hoverPreview.left }}
          >
            <p className={cn('truncate text-body-md', dt.primary)}>
              {hoverPreview.order.customer}
            </p>
            <p className={cn('mt-0.5 truncate text-body-sm', dt.secondary, dt.nums)}>
              {hoverPreview.order.phone}
              {hoverPreview.order.city ? ` · ${hoverPreview.order.city}` : ''}
            </p>
            {hoverPreview.order.products.length ? (
              <ul className="mt-2 space-y-1 border-t border-surface-border-subtle pt-2 dark:border-white/[0.08]">
                {hoverPreview.order.products.slice(0, 4).map((p, i) => (
                  <li key={i} className="flex items-baseline justify-between gap-2 text-body-sm">
                    <span className={cn('min-w-0 truncate', dt.secondary)}>
                      {p.name}
                      {p.qty > 1 ? ` ×${p.qty}` : ''}
                    </span>
                    <span className={cn('shrink-0 font-medium', dt.nums)}>{p.price}</span>
                  </li>
                ))}
                {hoverPreview.order.products.length > 4 ? (
                  <li className={cn('text-body-xs', dt.tertiary)}>
                    +{hoverPreview.order.products.length - 4}
                  </li>
                ) : null}
              </ul>
            ) : null}
            {hoverPreview.order.discountAmount > 0 ? (
              <div className={cn('mt-2 space-y-0.5 border-t border-surface-border-subtle pt-2 text-body-sm dark:border-white/[0.08]', dt.secondary)}>
                <p className="flex justify-between"><span>{t('orderDrawer.subtotal')}</span><span className={dt.nums}>{hoverPreview.order.subtotalLabel}</span></p>
                <p className="flex justify-between">
                  <span>
                    {translateDiscountLabel(hoverPreview.order.discountLabel, t) ?? t('orderDrawer.discount')}
                  </span>
                  <span className={dt.nums}>{hoverPreview.order.discountText}</span>
                </p>
                <p className="flex justify-between"><span>{t('orderDrawer.deliveryFee')}</span><span className={dt.nums}>{hoverPreview.order.fee}</span></p>
              </div>
            ) : null}
            <p className="mt-2 flex items-baseline justify-between border-t border-surface-border-subtle pt-2 text-body-sm dark:border-white/[0.08]">
              <span className={cn(dt.secondary, dt.nums)}>
                #{String(hoverPreview.order.id).replace(/^#/, '')}
              </span>
              <span className={cn('text-body-md font-semibold', dt.nums)}>{hoverPreview.order.total}</span>
            </p>
          </div>
        ) : null}

        <Pagination
          label={
            listBusy
              ? '…'
              : t('orders.rangeOf', { from: rangeFrom, to: rangeTo, total })
          }
          prevLabel={t('common.previous')}
          nextLabel={t('common.next')}
          prevDisabled={page <= 0}
          nextDisabled={page >= pageCount - 1}
          onPrev={() => patchParams({ page: String(page) })}
          onNext={() => patchParams({ page: String(page + 2) })}
          page={page}
          pageCount={pageCount}
          onPageChange={(next) => patchParams({ page: String(next + 1) })}
          leading={
            <label className="inline-flex items-center gap-2 text-label-sm text-muted-foreground">
              <span>{t('orders.perPage')}</span>
              <FilterSelect
                aria-label={t('orders.perPage')}
                value={pageSize}
                onValueChange={(next) => patchParams({ pageSize: next }, true)}
                className="h-7 rounded-lg border-0 bg-card px-2 text-button shadow-[var(--btn-secondary-shadow)]"
              >
                {PAGE_SIZES.map((size) => (
                  <FilterSelectItem key={size} value={size}>
                    {size}
                  </FilterSelectItem>
                ))}
              </FilterSelect>
            </label>
          }
        />
        <FloatingBar>
        <AnimatePresence>
          {selected.size > 0 ? (
            <motion.div
              key="bulk-bar"
              role="toolbar"
              aria-label={t('orders.bulk.selectedCount', { count: selected.size })}
              initial={motionEnabled ? { opacity: 0, y: 24 } : false}
              animate={{ opacity: 1, y: 0 }}
              exit={motionEnabled ? { opacity: 0, y: 24 } : { opacity: 0 }}
              transition={motionEnabled ? MOTION_SPRING.snappy : { duration: 0 }}
              className="pointer-events-auto flex w-fit max-w-[calc(100%-24px)] flex-wrap items-center gap-2 rounded-xl border border-surface-border bg-surface-3 p-1.5 shadow-pop"
            >
            <span
              className={cn(
                'inline-flex h-8 items-center gap-2 rounded-lg bg-info-soft ps-1.5 pe-2.5 text-body-md text-info-strong',
                dt.nums,
              )}
            >
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-info-strong px-1 text-body-xs text-on-inverse">
                {selectAllMatching ? matchingTotal || selected.size : selected.size}
              </span>
              {t('orders.bulk.selectedCount', { count: selectAllMatching ? matchingTotal || selected.size : selected.size })}
            </span>
            {!selectAllMatching && total > selected.size ? (
              <button
                type="button"
                disabled={shipBusy}
                onClick={() => void selectAllMatchingFilters()}
                className="text-body-sm text-info-strong underline-offset-2 hover:underline"
              >
                {t('orders.bulk.selectAllMatching', { total })}
              </button>
            ) : null}
            {(() => {
              type BulkItem = {
                id: string
                label: string
                danger?: boolean
                disabled?: boolean
                primary?: boolean
                run: () => void
              }
              const items: BulkItem[] = []
              if (stage === 'confirmed') {
                items.push({
                  id: 'picking',
                  label: t('orders.bulk.printPickingList'),
                  disabled: shipBusy,
                  run: () => void shipPrintPickingSelected(),
                })
              }
              for (const a of bulkActions.filter((x) => !x.destructive && x.id !== 'change_carrier')) {
                items.push({
                  id: a.id,
                  label: a.label,
                  disabled: shipBusy,
                  run: () => executeBulkAction(a),
                })
              }
              if (stage === 'packing' || stage === 'toPack') {
                items.push({
                  id: 'mark-packed',
                  label: t('orders.bulk.markPackedNoScan'),
                  disabled: shipBusy,
                  run: () => setConfirmMarkPacked(true),
                })
                items.push({
                  id: 'pdf',
                  label: t('orders.bulk.downloadPdf'),
                  disabled: shipBusy,
                  run: () => void shipDownloadLabelsPdf(),
                })
              }
              const destructive = bulkActions.filter((x) => x.destructive)
              // « Changer de livreur » is its own button (never hidden in « Plus ») while every selected order can still change.
              const canChangeLivreur =
                carrierEditable &&
                selectedOrders.length > 0 &&
                selectedOrders.every((o) => LIVREUR_EDITABLE_STATUSES.has(o.status) && !livreurSentLocked(o))
              const primary = items.slice(0, canChangeLivreur ? 2 : 3)
              const overflow = items.slice(canChangeLivreur ? 2 : 3)
              return (
                <>
                  {canChangeLivreur ? (
                    <BulkBtn
                      disabled={shipBusy}
                      onClick={() => {
                        void (async () => {
                          const ids = await resolveSelectedIds()
                          if (ids.length === 0) return
                          const livreurIds = new Set(selectedOrders.map((o) => o.assignedCarrier?.id ?? ''))
                          openCarrierDialog(ids, livreurIds.size === 1 ? ([...livreurIds][0] || null) : null)
                        })()
                      }}
                    >
                      {t('livreur.bulk.change')}
                    </BulkBtn>
                  ) : null}
                  {primary.map((item) => (
                    <BulkBtn
                      key={item.id}
                      primary={item.primary}
                      danger={item.danger}
                      disabled={item.disabled}
                      onClick={item.run}
                    >
                      {item.label}
                    </BulkBtn>
                  ))}
                  {overflow.length > 0 || destructive.length > 0 ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger className="inline-flex h-8 items-center gap-1 rounded-lg border border-surface-border bg-surface-2 px-2.5 text-body-sm hover:bg-surface-hover">
                        {t('orders.bulk.more')}
                        <ChevronDown className="size-3.5" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="center" side="top">
                        {overflow.map((item) => (
                          <DropdownMenuItem
                            key={item.id}
                            disabled={item.disabled}
                            onSelect={() => item.run()}
                          >
                            {item.label}
                          </DropdownMenuItem>
                        ))}
                        {destructive.length > 0 ? <DropdownMenuSeparator /> : null}
                        {destructive.map((a) => (
                          <DropdownMenuItem
                            key={a.id}
                            variant="destructive"
                            disabled={shipBusy}
                            onSelect={() => executeBulkAction(a)}
                          >
                            {a.label}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </>
              )
            })()}
            <span aria-hidden className="mx-0.5 h-5 w-px bg-surface-border" />
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label={t('orders.bulk.clear')}
                  onClick={() => {
                    setSelected(new Set())
                    setSelectAllMatching(false)
                  }}
                  className="inline-flex size-8 items-center justify-center rounded-lg text-content-secondary hover:bg-surface-hover hover:text-content"
                >
                  <X className="size-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent>{t('orders.bulk.clear')}</TooltipContent>
            </Tooltip>
            </motion.div>
          ) : null}
        </AnimatePresence>
        </FloatingBar>
      </SurfaceCard>

      <Modal
        open={prepareOpen}
        onOpenChange={(open) => {
          if (!open && (!shipBusy || prepareInitLoading)) {
            setPrepareOpen(false)
            setPrepareProgress(null)
          }
        }}
      >
        <ModalContent size="lg">
          <ModalHeader
            title={t('orders.prepare.title')}
            description={t('orders.prepare.subtitle', { count: matchingTotal || selected.size })}
            onClose={() => {
              if (!shipBusy || prepareInitLoading) {
                setPrepareOpen(false)
                setPrepareProgress(null)
              }
            }}
          />
          <ModalBody className="space-y-3">
            {preparePrereqLoading && !prepareBlockers.length ? (
              <p className="text-body-sm text-content-secondary">{t('orders.prepare.checkingPrereq')}</p>
            ) : null}
            {prepareBlockers.length > 0 ? (
              <div className="space-y-2">
                {prepareBlockers.map((b) => (
                  <div
                    key={b.code}
                    role="alert"
                    className="rounded-lg border border-0 bg-warning-soft px-3 py-2.5"
                  >
                    <p className="text-[12.5px] leading-snug text-warning-strong">
                      {apiMessageText(b, locale, t) || b.message}
                    </p>
                    {b.code === 'sender' ? (
                      <SenderAddressBlocker onComplete={() => setSenderOpen(true)} />
                    ) : b.code === 'company' ? (
                      <button
                        type="button"
                        className="mt-2 inline-flex h-8 items-center rounded-lg bg-warning-strong px-3 text-[12.5px] font-medium text-on-inverse hover:opacity-90"
                        onClick={() => goCompletePrerequisite(b)}
                      >
                        {t('orders.prepare.completeCompany')}
                      </button>
                    ) : b.href ? (
                      <button
                        type="button"
                        className="mt-2 inline-flex h-8 items-center rounded-lg border-0 bg-surface-2/70 px-3 text-[12.5px] font-medium text-warning-strong hover:bg-surface-2"
                        onClick={() => goCompletePrerequisite(b)}
                      >
                        {b.code === 'warehouse'
                          ? t('orders.prepare.completeWarehouse')
                          : t('orders.prepare.completeCarrier')}
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}

            {prepareInitLoading ? (
              <div className="space-y-3" aria-busy="true" aria-label={t('orders.prepare.checking')}>
                <div className="space-y-1.5">
                  <Skeleton variant="line" className="w-20" />
                  <Skeleton className="h-9 w-full rounded-lg" />
                </div>
                <div className="space-y-1.5">
                  <Skeleton variant="line" className="w-24" />
                  <Skeleton className="h-9 w-full rounded-lg" />
                </div>
                <Skeleton variant="line" className="w-2/3" />
              </div>
            ) : prepareWarehouses.length === 1 ? (
              <div className="block text-body-md">
                <span className={cn('mb-1 block font-medium', dt.primary)}>
                  {t('orders.prepare.warehouse')}
                </span>
                <div className="flex h-9 items-center rounded-lg border border-surface-border bg-surface-secondary px-2.5 text-body-md">
                  {prepareWarehouses[0]?.name}
                </div>
              </div>
            ) : prepareWarehouses.length > 1 ? (
              <label className="block text-label">
                <span className={cn('mb-1 block font-medium', dt.primary)}>
                  {t('orders.prepare.warehouse')}
                </span>
                <FilterSelect
                  className="w-full text-body-md"
                  value={prepareWarehouseChoice}
                  disabled={shipBusy || preparePreviewLoading}
                  onValueChange={(v) => void changePrepareWarehouse(v)}
                >
                  <FilterSelectItem value={PREPARE_ASSIGNED}>
                    {t('orders.prepare.assignedEach')}
                  </FilterSelectItem>
                  {prepareWarehouses.map((w) => (
                    <FilterSelectItem key={w.id} value={w.id}>
                      {w.name}
                    </FilterSelectItem>
                  ))}
                </FilterSelect>
                {prepareWarehouseChoice === PREPARE_ASSIGNED &&
                assignedWarehouseChips(preparePreview).length > 1 ? (
                  <span className="mt-1.5 flex flex-wrap gap-1">
                    {assignedWarehouseChips(preparePreview).map((chip) => (
                      <span
                        key={chip.warehouseId ?? 'none'}
                        className="rounded-full border border-surface-border px-2 py-0.5 text-body-xs"
                      >
                        {chip.count} · {chip.name ?? '—'}
                      </span>
                    ))}
                  </span>
                ) : null}
              </label>
            ) : null}
            {prepareInitLoading ? null : (
            <label className="block text-label">
              <span className={cn('mb-1 block font-medium', dt.primary)}>
                {t('orders.prepare.carrier')}
              </span>
              <FilterSelect
                className="w-full text-body-md"
                value={prepareCarrierId}
                disabled={shipBusy}
                onValueChange={(next) => {
                  prepareCarrierTouched.current = true
                  setPrepareCarrierId(next)
                  void refreshPreparePrerequisites({ carrierId: next })
                }}
              >
                <FilterSelectItem value={PREPARE_AUTO}>
                  {t('orders.prepare.carrierAuto')}
                </FilterSelectItem>
                {carrierAccounts
                  .filter((a) => a.active !== false)
                  .map((a) => {
                    const est = prepareEstimates.find((e) => e.carrierAccountId === a.id)
                    return (
                      <FilterSelectItem key={a.id} value={a.id}>
                        {a.name}
                        {a.isDefault ? ` ${t('orders.prepare.carrierDefault')}` : ''}
                        {a.warehouseName ? ` · ${a.warehouseName}` : ''}
                        {a.carrierKey === 'shipper' ? t('ordersUi.viaShipper') : ''}
                        {est
                          ? ` · ${formatMoney(est.deliveryFee)}`
                          : ''}
                      </FilterSelectItem>
                    )
                  })}
                <FilterSelectItem value="none">
                  {t('orders.prepare.noCarrier')}
                  {(() => {
                    const est = prepareEstimates.find((e) => e.carrierAccountId === 'none')
                    return est ? ` · ${formatMoney(est.deliveryFee)}` : ''
                  })()}
                </FilterSelectItem>
              </FilterSelect>
            </label>
            )}
            {prepareInitLoading ? null : preparePreviewLoading ? (
              <p className="text-body-sm text-content-secondary">{t('orders.prepare.checking')}</p>
            ) : preparePreview.length > 0 ? (
              <div className="space-y-2 text-body-sm">
                <p>
                  {t('orders.prepare.readySummary', {
                    ready: summarizePreview(preparePreview).ready,
                    blocked: summarizePreview(preparePreview).noStock,
                  })}
                  {prepareWarehouseChoice !== PREPARE_ASSIGNED
                    ? ` ${t('orders.prepare.inWarehouse', {
                        name:
                          prepareWarehouses.find((w) => w.id === prepareWarehouseChoice)
                            ?.name ?? '',
                      })}`
                    : ''}
                </p>
                {summarizePreview(preparePreview).noStock > 0 ? (
                  <div className="space-y-2 rounded-lg border border-0 bg-warning-soft px-3 py-2.5">
                    <p className="font-medium text-warning-strong">
                      {t('orders.prepare.blockedInWarehouse', {
                        count: summarizePreview(preparePreview).noStock,
                        name:
                          prepareWarehouseChoice !== PREPARE_ASSIGNED
                            ? prepareWarehouses.find((w) => w.id === prepareWarehouseChoice)
                                ?.name ?? '—'
                            : preparePreview.find((o) => !o.stockOk && !o.shipperRouted)
                                ?.assignedWarehouseName ?? '—',
                      })}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="inline-flex h-8 items-center rounded-lg border-0 bg-surface-2/80 px-3 text-[12.5px] font-medium text-warning-strong hover:bg-surface-2"
                        onClick={() => {
                          const shortages = aggregatePrepareShortages(preparePreview)
                          if (!shortages.length || !token) return
                          setStockReceiveLines(
                            shortages.map((s) => ({
                              variantId: s.variantId,
                              productTitle: s.title,
                              variantTitle: s.sku ?? '',
                              sku: s.sku,
                              qty: s.qty,
                              available: s.available,
                            })),
                          )
                          setStockReceiveWarehouseId(
                            prepareWarehouseChoice !== PREPARE_ASSIGNED
                              ? prepareWarehouseChoice
                              : preparePreview.find((o) => !o.stockOk)?.effectiveWarehouseId ??
                                  preparePreview.find((o) => !o.stockOk)?.assignedWarehouseId ??
                                  null,
                          )
                          setStockReceiveOpen('receive')
                        }}
                      >
                        {t('orders.prepare.receiveMissing')}
                      </button>
                      {canForcePrepare ? (
                        <button
                          type="button"
                          className="inline-flex h-8 items-center rounded-lg border-0 bg-surface-2/80 px-3 text-[12.5px] font-medium text-warning-strong hover:bg-surface-2"
                          onClick={() => setPrepareForceOpen((v) => !v)}
                        >
                          {t('orders.prepare.force')}
                        </button>
                      ) : null}
                    </div>
                    {canForcePrepare && prepareForceOpen ? (
                      <div className="space-y-2 border-t border-warning-soft pt-2">
                        <p className="text-warning-strong">
                          {t('orders.prepare.forceHint')}
                        </p>
                        <label className="block">
                          <span className="mb-1 block font-medium text-warning-strong">
                            {t('orders.prepare.forceReason')}
                          </span>
                          <input
                            type="text"
                            value={prepareForceReason}
                            onChange={(e) => setPrepareForceReason(e.target.value)}
                            placeholder={t('orders.prepare.forceReasonPlaceholder')}
                            className="h-9 w-full rounded-lg border border-surface-border bg-surface-2 px-2.5 text-body-md"
                          />
                        </label>
                      </div>
                    ) : null}
                  </div>
                ) : null}
                {summarizePreview(preparePreview).providerRouted.map((row) => (
                  <p key={row.provider} className={dt.secondary}>
                    {t('orders.prepare.providerRouted', {
                      count: row.count,
                      provider: fulfillmentProviderName(row.provider),
                    })}
                  </p>
                ))}
                {prepareMissingGov.length > 0 ? (
                  <div className="space-y-1.5 rounded-lg border border-0 bg-warning-soft px-3 py-2.5">
                    <p className="font-medium text-warning-strong">
                      {t('orders.prepare.missingGov', {
                        count: prepareMissingGov.length,
                        refs: prepareMissingGov.slice(0, 8).join(', ') + (prepareMissingGov.length > 8 ? '…' : ''),
                      })}
                    </p>
                    <p className="text-warning-strong">{t('orders.prepare.missingGovHint')}</p>
                    <label className="flex items-center gap-2 font-medium text-warning-strong">
                      <input
                        type="checkbox"
                        checked={prepareGovAck}
                        disabled={shipBusy}
                        onChange={(e) => setPrepareGovAck(e.target.checked)}
                        className="size-3.5 accent-amber-700"
                      />
                      {t('orders.prepare.missingGovAck')}
                    </label>
                  </div>
                ) : null}
              </div>
            ) : null}
            <label className="flex items-center gap-2 text-label">
              <input
                type="checkbox"
                checked={preparePrintLabels}
                disabled={shipBusy}
                onChange={(e) => setPreparePrintPref('printLabels', e.target.checked)}
                className="size-3.5 accent-inverse"
              />
              {t('orders.prepare.printLabels')}
            </label>
            <label className="flex items-center gap-2 text-label">
              <input
                type="checkbox"
                checked={preparePrintPicking}
                disabled={shipBusy}
                onChange={(e) => setPreparePrintPref('printPicking', e.target.checked)}
                className="size-3.5 accent-inverse"
              />
              {t('orders.prepare.printPicking')}
            </label>
            {prepareProgress ? (
              <div className="space-y-2 rounded-lg border border-surface-border bg-surface-secondary px-3 py-2.5 dark:border-white/10">
                <div className="flex justify-between gap-2 text-body-sm">
                  <span className="text-content-secondary">
                    {prepareProgress.phase === 'checking'
                      ? t('orders.prepare.phaseChecking')
                      : prepareProgress.phase === 'done'
                        ? t('orders.prepare.phaseDone')
                        : t('orders.prepare.phaseSending')}
                  </span>
                  <span className="tabular-nums">
                    {prepareProgress.done}/{prepareProgress.total}
                    {prepareProgress.ok
                      ? ` · ${prepareProgress.ok} ok`
                      : ''}
                    {prepareProgress.failed.length
                      ? ` · ${prepareProgress.failed.length} ${t('orders.prepare.failures')}`
                      : ''}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-fill">
                  <div
                    className={cn(
                      'h-full transition-all',
                      prepareProgress.failed.length && prepareProgress.phase === 'done'
                        ? 'bg-warning-strong'
                        : 'bg-inverse',
                    )}
                    style={{
                      width: `${
                        prepareProgress.phase === 'checking'
                          ? 12
                          : prepareProgress.total
                            ? (100 * prepareProgress.done) / prepareProgress.total
                            : 0
                      }%`,
                    }}
                  />
                </div>
                {prepareProgress.interrupted && prepareProgress.phase === 'done' ? (
                  <p role="alert" className="text-[11.5px] leading-snug text-critical-strong">
                    {t('orders.prepare.interrupted', { error: prepareProgress.interrupted })}
                  </p>
                ) : null}
                {prepareProgress.failed.length > 0 && prepareProgress.phase === 'done' ? (
                  <ul className="max-h-36 space-y-2 overflow-auto">
                    {groupPrepareFailures(prepareProgress.failed, t('common.error')).map((g) => {
                      const company = isCompanyPrepareFailure(g.reason)
                      const warehouse = isWarehousePrepareFailure(g.reason)
                      const carrier = isCarrierPrepareFailure(g.reason)
                      const reconnect = isReconnectPrepareFailure(g.reason)
                      return (
                        <li
                          key={g.reason}
                          className="rounded-md border border-0 bg-critical-soft px-2.5 py-2 text-[11.5px] text-critical-strong"
                        >
                          <p className="font-medium">
                            {g.count > 1
                              ? t('orders.prepare.failureGroup', { count: g.count })
                              : g.samples[0]}
                            {g.count > 1 ? ` · ${g.samples.join(', ')}${g.count > 4 ? '…' : ''}` : null}
                          </p>
                          <p className="mt-0.5 leading-snug opacity-90">
                            {localizeStoredReason({ reason: g.reason }, t)}
                          </p>
                          {reconnect ? (
                            <button
                              type="button"
                              className="mt-1.5 inline-flex h-7 items-center rounded-md border-0 bg-surface-2/80 px-2 text-body-xs text-critical-strong hover:bg-surface-2"
                              onClick={() => {
                                savePrepareResume()
                                setPrepareOpen(false)
                                navigate(RECONNECT_APPS_HREF)
                              }}
                            >
                              {t('orders.prepare.reconnectShop')}
                            </button>
                          ) : company || warehouse || carrier ? (
                            <button
                              type="button"
                              className="mt-1.5 inline-flex h-7 items-center rounded-md border-0 bg-surface-2/80 px-2 text-body-xs text-critical-strong hover:bg-surface-2"
                              onClick={() =>
                                goCompletePrerequisite({
                                  code: company ? 'company' : warehouse ? 'warehouse' : 'carrier',
                                  message: g.reason,
                                  href: company
                                    ? '/app/settings/entreprise'
                                    : warehouse
                                      ? '/app/products/locations'
                                      : '/app/settings/livraison',
                                })
                              }
                            >
                              {company
                                ? t('orders.prepare.completeCompany')
                                : warehouse
                                  ? t('orders.prepare.completeWarehouse')
                                  : t('orders.prepare.completeCarrier')}
                            </button>
                          ) : null}
                        </li>
                      )
                    })}
                  </ul>
                ) : null}
              </div>
            ) : null}
          </ModalBody>
          <ModalFooter className="gap-2 sm:justify-between">
            <button
              type="button"
              disabled={shipBusy && !prepareInitLoading}
              onClick={() => {
                setPrepareOpen(false)
                setPrepareProgress(null)
                setPrepareBlockers([])
              }}
              className="inline-flex h-8 items-center rounded-lg border border-surface-border px-3 text-body-md dark:border-white/10"
            >
              {t('orders.prepare.close')}
            </button>
            <div className="flex flex-wrap gap-2">
              {prepareProgress?.failed.length && prepareProgress.phase === 'done' ? (
                <button
                  type="button"
                  disabled={shipBusy || prepareBlockers.length > 0}
                  onClick={() => {
                    const jobId = prepareProgress.jobId
                    const failedIds = prepareProgress.failed.map((f) => f.orderId)
                    if (jobId && token) {
                      setShipBusy(true)
                      void retryPrepareJobFailed(token, jobId)
                        .then(async (job) => {
                          setPrepareProgress({
                            done: job.done,
                            total: job.total,
                            ok: job.okCount,
                            failed: job.failures.map((f) => ({
                              orderId: f.orderId,
                              reason: f.reason,
                              externalNumber: f.externalNumber,
                            })),
                            phase: 'sending',
                            jobId: job.id,
                          })
                          let snap = job
                          while (snap.status === 'PENDING' || snap.status === 'RUNNING') {
                            await new Promise((r) => setTimeout(r, 1_000))
                            snap = await fetchPrepareJob(token, jobId)
                            setPrepareProgress({
                              done: snap.done,
                              total: snap.total,
                              ok: snap.okCount,
                              failed: snap.failures.map((f) => ({
                                orderId: f.orderId,
                                reason: f.reason,
                                externalNumber: f.externalNumber,
                              })),
                              phase: 'sending',
                              jobId: snap.id,
                            })
                          }
                          setPrepareProgress({
                            done: snap.total,
                            total: snap.total,
                            ok: snap.okCount,
                            failed: snap.failures.map((f) => ({
                              orderId: f.orderId,
                              reason: f.reason,
                              externalNumber: f.externalNumber,
                            })),
                            phase: 'done',
                            jobId: snap.id,
                          })
                          void loadOrders({ silent: true })
                        })
                        .catch((e) => {
                          setBulkNotice(e instanceof Error ? e.message : t('ordersUi.prepareError'))
                        })
                        .finally(() => setShipBusy(false))
                      return
                    }
                    setSelected(new Set(failedIds))
                    setSelectAllMatching(false)
                    setPrepareIds(failedIds)
                    setPrepareProgress(null)
                    void runPrepareJob(failedIds)
                  }}
                  className="inline-flex h-8 items-center rounded-lg border-0 bg-warning-soft px-3 text-body-md text-warning-strong disabled:opacity-50"
                >
                  {t('orders.prepare.retryFailed', { count: prepareProgress.failed.length })}
                </button>
              ) : canForcePrepare &&
                prepareForceOpen &&
                summarizePreview(preparePreview).noStock > 0 ? (
                <button
                  type="button"
                  disabled={
                    shipBusy ||
                    prepareBlockers.length > 0 ||
                    preparePrereqLoading ||
                    prepareGovBlocked ||
                    prepareForceReason.trim().length < 3
                  }
                  onClick={() => void runPrepareJob(undefined, { force: true })}
                  className="inline-flex h-8 items-center rounded-lg bg-warning-strong px-3 text-body-md text-on-inverse disabled:opacity-50"
                >
                  {shipBusy
                    ? t('orders.prepare.sending')
                    : t('orders.prepare.forceSend', {
                        count: matchingTotal || selected.size,
                      })}
                </button>
              ) : (
                <Button
                  type="button"
                  disabled={shipBusy || prepareBlockers.length > 0 || preparePrereqLoading || prepareGovBlocked}
                  onClick={() => void runPrepareJob()}
                >
                  {shipBusy && !prepareInitLoading
                    ? prepareProgress?.phase === 'checking'
                      ? t('orders.prepare.phaseChecking')
                      : t('orders.prepare.sending')
                    : t('orders.prepare.send', {
                        count: summarizePreview(preparePreview).ready || matchingTotal || selected.size,
                      })}
                </Button>
              )}
            </div>
          </ModalFooter>
        </ModalContent>
      </Modal>

      {token ? (
        <StockActionsDialogs
          token={token}
          open={stockReceiveOpen}
          initialLines={stockReceiveLines}
          defaultWarehouseId={stockReceiveWarehouseId}
          onClose={() => {
            setStockReceiveOpen(null)
            setStockReceiveLines([])
          }}
          onDone={() => {
            setStockReceiveOpen(null)
            setStockReceiveLines([])
            if (prepareOpen && prepareIds.length) {
              void changePrepareWarehouse(prepareWarehouseChoice)
            }
            void loadOrders({ silent: true })
          }}
        />
      ) : null}

      {token ? (
        <SenderAddressDialog
          token={token}
          open={senderOpen}
          lockClose
          onOpenChange={setSenderOpen}
          onSaved={() => {
            void refreshPreparePrerequisites()
            void senderAddress.refetch()
          }}
        />
      ) : null}

      <ChangeLivreurDialog
        open={Boolean(carrierDialog)}
        orderIds={carrierDialog?.ids ?? []}
        currentId={carrierDialog?.currentId ?? null}
        governorates={orders.filter((o) => carrierDialog?.ids.includes(o.internalId)).map((o) => o.governorate)}
        labelPrinted={orders.some((o) => carrierDialog?.ids.includes(o.internalId) && o.labelPrintedAt)}
        token={token ?? ''}
        onClose={() => setCarrierDialog(null)}
        onChanged={() => void loadOrders({ silent: true })}
      />

      <AssignLivreurDialog
        open={Boolean(assignDialog)}
        orders={assignDialog?.orders ?? []}
        token={token ?? ''}
        onClose={() => setAssignDialog(null)}
        onAssigned={async () => {
          const pending = assignDialog
          setAssignDialog(null)
          if (!pending) return
          await shipPrintSelected(pending.ids, { skipAssign: true })
        }}
      />

      <OrderUnblockDialogs
        kind={unblockDraft?.kind ?? null}
        token={token ?? null}
        lines={unblockLinesOf(orders.find((o) => o.internalId === unblockDraft?.ids[0]) ?? null)}
        busy={unblockBusy}
        onClose={() => {
          if (!unblockBusy) setUnblockDraft(null)
        }}
        onPick={(templateId) => {
          const ids = unblockDraft?.ids ?? []
          if (token) void runUnblockAction(ids, (id) => linkOrderPackTemplate(token, id, templateId)).then(() => setUnblockDraft(null))
        }}
        onCreate={(body) => {
          const ids = unblockDraft?.ids ?? []
          if (token) {
            void runUnblockAction(ids, (id) =>
              createOrderPackTemplate(token, id, {
                name: body.name,
                lines: unblockLinesOf(orders.find((o) => o.internalId === id) ?? null).map((l) => ({
                  variantId: l.variantId,
                  qty: l.qty,
                })),
              }),
            ).then(() => setUnblockDraft(null))
          }
        }}
        onShelf={(reason) => {
          const ids = unblockDraft?.ids ?? []
          if (token) void runUnblockAction(ids, (id) => shelfReleaseOrder(token, id, reason)).then(() => setUnblockDraft(null))
        }}
      />

      <ChangeWarehouseDialog
        open={Boolean(whDialogOrderId)}
        orderId={whDialogOrderId}
        token={token ?? ''}
        onClose={() => setWhDialogOrderId(null)}
        onChanged={(warehouseId, warehouseName) => {
          const id = whDialogOrderId
          if (!id) return
          setOrders((prev) =>
            prev.map((o) =>
              o.internalId === id ? { ...o, warehouseName } : o,
            ),
          )
          if (detail?.id === id) {
            setDetail((d) =>
              d
                ? {
                    ...d,
                    warehouse: {
                      id: warehouseId,
                      name: warehouseName,
                      code: d.warehouse?.code ?? null,
                    },
                  }
                : d,
            )
          }
          setBulkNotice(t('ordersUi.warehouseUpdated', { name: warehouseName }))
          void loadOrders()
        }}
      />

      <ConfirmModal
        open={confirmMarkPacked}
        onOpenChange={setConfirmMarkPacked}
        tone="default"
        title={t('ordersUi.markPacked.title')}
        description={t('ordersUi.markPacked.desc')}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('ordersUi.confirm')}
        loading={shipBusy}
        onConfirm={() => {
          setConfirmMarkPacked(false)
          void shipMarkPacked()
        }}
      />

      <DeleteOrderDialog
        open={pendingDelete != null}
        orders={(pendingDelete ?? []).map((internalId) => ({
          id: orders.find((o) => o.internalId === internalId)?.id ?? internalId,
        }))}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null)
        }}
        onConfirm={() => pendingDelete && void removeIds(pendingDelete)}
      />

      <CancelOrderDialog
        open={cancelDraft != null}
        orders={(cancelDraft?.ids ?? [])
          .map((internalId) => orders.find((o) => o.internalId === internalId))
          .filter((o): o is OrderRow => Boolean(o))
          .map(
            (o): CancelOrderTarget => ({
              id: o.id,
              internalId: o.internalId,
              customer: o.customer,
              status: o.status,
              scanLock: o.scanLock,
              trackingNumber: o.trackingNumber,
              shipmentSyncedAt: o.shipmentSyncedAt,
              carrierKey: o.carrierKey,
              carrierStatusRaw: o.carrierStatusRaw,
              products: o.products,
            }),
          )}
        busy={cancelBusy}
        onOpenChange={(open) => {
          if (!open && !cancelBusy) setCancelDraft(null)
        }}
        onConfirm={(result) => {
          if (!cancelDraft) return
          const { ids, source } = cancelDraft
          setCancelBusy(true)
          void (async () => {
            try {
              if (ids.length === 1) {
                await setStatus(ids[0]!, 'cancelled', source, result.reason)
                if (source !== 'bulk' && autoAdvance) advancePending(ids[0]!)
              } else {
                await runBulkStatus(ids, 'CANCELLED', undefined, result.reason)
              }
              const localCancelIds = result.cancelShipmentIds.filter((id) => {
                const row = orders.find((o) => o.internalId === id)
                return !row || !isIntigoCarrier(row)
              })
              if (localCancelIds.length) await shipCancelSelected(localCancelIds)
              setCancelDraft(null)
            } finally {
              setCancelBusy(false)
            }
          })()
        }}
      />

      <CodCollectDialog
        open={codDraft != null}
        defaultAmount={
          orders.find((o) => o.internalId === codDraft?.internalId)?.codValue ?? 0
        }
        busy={codBusy}
        onOpenChange={(open) => {
          if (!open && !codBusy) setCodDraft(null)
        }}
        onConfirm={(result) => {
          if (!codDraft) return
          const method =
            result.method === 'cash' ? 'CASH' : result.method === 'transfer' ? 'BANK_TRANSFER' : 'OTHER'
          setCodBusy(true)
          void setStatus(codDraft.internalId, 'paid', codDraft.source, undefined, undefined, {
            codAmount: result.amount,
            codReference: result.reference,
            paymentMethod: method,
          }).finally(() => {
            setCodBusy(false)
            setCodDraft(null)
          })
        }}
      />

      {/* Mounted from its first use (then kept, for the close animation): it renders even when closed. */}
      {postponeUsed ? (
        <PostponeSheet
          open={postponeDraft != null}
          onOpenChange={(open) => {
            if (!open) setPostponeDraft(null)
          }}
          settings={confSettingsQ.data}
          busy={postponeBusy}
          onConfirm={(iso) => void confirmPostpone(iso)}
        />
      ) : null}
      <ImportLeadsDialog
        open={leadsOpen}
        onOpenChange={setLeadsOpen}
        token={token}
        onDone={() => void loadOrders()}
      />
      <CreateOrderDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        token={token}
        channelOptions={channelOptions}
        defaultStoreId={defaultStoreId}
        onCreated={() => void loadOrders()}
      />

      <Modal
        open={returnDialog != null}
        onOpenChange={(open) => {
          if (!open) setReturnDialog(null)
        }}
      >
        <ModalContent size="lg" className="max-h-[85vh]">
          <ModalHeader
            title={t('ordersUi.return.title')}
            description={t('ordersUi.return.desc')}
            onClose={() => setReturnDialog(null)}
          />
          <ModalBody className="space-y-4">
            {returnDialog?.orders.map((order) => (
              <div key={order.internalId} className="space-y-2">
                {returnDialog.orders.length > 1 ? (
                  <p className="text-label-sm font-medium text-content-secondary">{order.label}</p>
                ) : null}
                {order.lines.length === 0 ? (
                  <p className="text-body-md text-content-secondary">{t('ordersUi.return.noLines')}</p>
                ) : (
                  order.lines.map((line) => {
                    const key = `${order.internalId}:${line.lineIndex}`
                    const mode = returnModes[key] ?? 'RETURN_IN'
                    const packMode = returnPackModes[key] ?? 'whole'
                    return (
                      <div
                        key={key}
                        className="space-y-2 rounded-lg border border-surface-border px-3 py-2.5 dark:border-surface-border"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-heading-md">
                              {line.title}
                              {line.isBundle ? (
                                <span className="ms-1.5 rounded-md bg-caution-soft px-1.5 py-0.5 text-body-xs uppercase tracking-wide text-caution-strong">
                                  {line.bundleComponents?.length
                                    ? t('packs.badgeCount', { count: line.bundleComponents.length })
                                    : t('packs.badge')}
                                </span>
                              ) : null}
                            </p>
                            <p className="text-body-sm text-content-secondary">×{line.qty}</p>
                          </div>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              className={cn(
                                'rounded-lg px-2.5 py-1.5 text-body-sm',
                                mode === 'RETURN_IN'
                                  ? 'bg-success-strong text-on-inverse'
                                  : 'border border-surface-border text-content-secondary dark:border-surface-border',
                              )}
                              onClick={() =>
                                setReturnModes((m) => ({ ...m, [key]: 'RETURN_IN' }))
                              }
                            >
                              {t('ordersUi.return.restock')}
                            </button>
                            <button
                              type="button"
                              className={cn(
                                'rounded-lg px-2.5 py-1.5 text-body-sm',
                                mode === 'DAMAGED'
                                  ? 'bg-critical-strong text-on-inverse'
                                  : 'border border-surface-border text-content-secondary dark:border-surface-border',
                              )}
                              onClick={() =>
                                setReturnModes((m) => ({ ...m, [key]: 'DAMAGED' }))
                              }
                            >
                              {t('ordersUi.return.damaged')}
                            </button>
                          </div>
                        </div>
                        {line.isBundle && line.bundleComponents?.length ? (
                          <div className="space-y-1.5 border-t border-surface-border-subtle pt-2 dark:border-surface-border">
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                className={cn(
                                  'rounded-md px-2 py-1 text-body-xs',
                                  packMode === 'whole'
                                    ? 'bg-inverse text-on-inverse'
                                    : 'border border-surface-border text-content-secondary dark:border-surface-border',
                                )}
                                onClick={() =>
                                  setReturnPackModes((m) => ({ ...m, [key]: 'whole' }))
                                }
                              >
                                {t('ordersUi.return.wholePack')}
                              </button>
                              <button
                                type="button"
                                className={cn(
                                  'rounded-md px-2 py-1 text-body-xs',
                                  packMode === 'partial'
                                    ? 'bg-inverse text-on-inverse'
                                    : 'border border-surface-border text-content-secondary dark:border-surface-border',
                                )}
                                onClick={() =>
                                  setReturnPackModes((m) => ({ ...m, [key]: 'partial' }))
                                }
                              >
                                {t('ordersUi.return.partialPack')}
                              </button>
                            </div>
                            {packMode === 'partial'
                              ? line.bundleComponents.map((c) => {
                                  const max = c.qty * line.qty
                                  const val = returnPackSelected[key]?.[c.variantId] ?? max
                                  return (
                                    <label
                                      key={c.variantId}
                                      className="flex items-center justify-between gap-2 text-body-sm"
                                    >
                                      <span className="truncate text-content-secondary">
                                        {displayProductTitle(c.title, null, c.variantId.slice(0, 8))}
                                      </span>
                                      <input
                                        type="number"
                                        min={0}
                                        max={max}
                                        value={val}
                                        className="w-16 rounded-md border border-surface-border bg-surface-2 px-1.5 py-0.5 text-end tabular-nums"
                                        onChange={(e) => {
                                          const n = Math.min(
                                            max,
                                            Math.max(0, Number(e.target.value) || 0),
                                          )
                                          setReturnPackSelected((prev) => ({
                                            ...prev,
                                            [key]: { ...(prev[key] ?? {}), [c.variantId]: n },
                                          }))
                                        }}
                                      />
                                    </label>
                                  )
                                })
                              : null}
                          </div>
                        ) : null}
                      </div>
                    )
                  })
                )}
              </div>
            ))}
          </ModalBody>
          <ModalFooter
            cancelLabel={t('common.cancel')}
            onCancel={() => setReturnDialog(null)}
            confirmLabel={returnSaving ? t('common.saving') : t('ordersUi.return.confirm')}
            confirmDisabled={returnSaving}
            confirmLoading={returnSaving}
            onConfirm={() => void confirmReturns()}
          />
        </ModalContent>
      </Modal>

      <OrderDrawer
        open={openOrder != null || (openId != null && detailLoading)}
        onOpenChange={(open) => {
          if (!open) {
            setOpenId(null)
            setSearchParams((prev) => {
              const next = new URLSearchParams(prev)
              next.delete('order')
              return next
            }, { replace: true })
          }
        }}
        order={
          openOrder
            ? {
                internalId: openOrder.internalId,
                id: openOrder.id,
                customer: openOrder.customer,
                phone: openOrder.phone,
                city: openOrder.city,
                governorate: openOrder.governorate,
                address: openOrder.address,
                status: openOrder.status,
                cancelReason: openOrder.cancelReason ?? null,
                cancelMeta: openOrder.cancelMeta ?? null,
                total: openOrder.total,
                fee: openOrder.fee,
                subtotal: openOrder.subtotalLabel,
                discount: openOrder.discountAmount > 0 ? openOrder.discountText : null,
                discountLabel: openOrder.discountLabel,
                date: openOrder.date,
                createdAt: openOrder.createdAt,
                source: openOrder.source,
                sourceRaw: openOrder.sourceRaw,
                isLead: openOrder.isLead,
                leadCampaign: openOrder.leadCampaign,
                origin: openOrder.origin,
                channelName: openOrder.channelName,
                boutiqueName: openOrder.boutiqueName,
                isCod: openOrder.isCod,
                externalChangedAt: openOrder.externalChangedAt,
                warehouseName: openOrder.warehouseName,
                printCount: openOrder.printCount,
                labelPrintedAt: openOrder.labelPrintedAt,
                afterLeadLabelOnIntigo: openOrder.afterLeadLabelOnIntigo,
                carrier: openOrder.carrier,
                carrierKey: openOrder.carrierKey,
                trackingNumber: openOrder.trackingNumber,
                shipmentLastError: openOrder.shipmentLastError,
                shipmentSyncedAt: openOrder.shipmentSyncedAt,
                assignedCarrier: openOrder.assignedCarrier ?? null,
                confirmedAt: openOrder.confirmedAt,
                shortages: openOrder.shortages,
                stockHoldReason: openOrder.stockHoldReason,
                parcelWait: openOrder.parcelWait,
                blockReasons: openOrder.blockReasons,
                blockVariantId: openOrder.blockVariantId,
                releasedToWarehouseAt: openOrder.releasedToWarehouseAt,
                packageOpen: openOrder.packageOpen,
                lotId: openOrder.lotId,
                lotRef: openOrder.lotRef,
                hasUndefinedKit: openOrder.hasUndefinedKit,
                articleCount: openOrder.products?.length ?? 0,
              }
            : null
        }
        detail={detail}
        detailLoading={detailLoading}
        statusLabel={
          openOrder ? orderListStatusLabel(openOrder, t, stageLabel, UI_TO_API_STATUS) : ''
        }
        statusTone={openOrder ? orderRowStatusTone(openOrder) : 'stone'}
        onNavigatePrev={() => navigateOrder(-1)}
        onNavigateNext={() => navigateOrder(1)}
        canNavigatePrev={
          Boolean(openId && pageRows.findIndex((o) => o.internalId === openId) > 0)
        }
        canNavigateNext={(() => {
          const i = openId ? pageRows.findIndex((o) => o.internalId === openId) : -1
          return i >= 0 && i < pageRows.length - 1
        })()}
        drawerNotes={drawerNotes}
        drawerInternalNote={drawerInternalNote}
        onNotesChange={setDrawerNotes}
        onInternalNoteChange={setDrawerInternalNote}
        onNotesBlur={async (next) => {
          if (!openOrder) return
          const value = (next ?? drawerNotes).trim()
          const prev = openOrder.notes ?? ''
          setDrawerNotes(value)
          setOrders((current) =>
            current.map((item) =>
              item.internalId === openOrder.internalId
                ? { ...item, notes: value }
                : item,
            ),
          )
          if (!token) return
          try {
            const res = await patchOrderLabel(token, openOrder.internalId, {
              deliveryNote: value || null,
            })
            setDetail((d) => (d ? { ...d, ...res, courierNoteSync: res.courierNoteSync ?? null } : res))
          } catch (err) {
            setDrawerNotes(prev)
            setOrders((current) =>
              current.map((item) =>
                item.internalId === openOrder.internalId
                  ? { ...item, notes: prev }
                  : item,
              ),
            )
            toast.error(t('orderDrawer.notesSaveError'))
            throw err
          }
        }}
        onInternalNoteBlur={async (next) => {
          if (!openOrder) return
          const value = (next ?? drawerInternalNote).trim()
          const prev = openOrder.internalNote ?? ''
          setDrawerInternalNote(value)
          setOrders((current) =>
            current.map((item) =>
              item.internalId === openOrder.internalId
                ? { ...item, internalNote: value }
                : item,
            ),
          )
          if (!token) return
          try {
            const res = await patchOrderLabel(token, openOrder.internalId, {
              internalNote: value || null,
            })
            setDetail((d) => (d ? { ...d, ...res } : res))
          } catch (err) {
            setDrawerInternalNote(prev)
            setOrders((current) =>
              current.map((item) =>
                item.internalId === openOrder.internalId
                  ? { ...item, internalNote: prev }
                  : item,
              ),
            )
            toast.error(t('orderDrawer.notesSaveError'))
            throw err
          }
        }}
        onPackageOpenChange={(checked) => {
          if (!token || !openOrder) return
          void patchOrderLabel(token, openOrder.internalId, {
            packageOpen: checked,
          })
            .then((res) => {
              setDetail((d) =>
                d ? { ...d, packageOpen: res.packageOpen ?? checked } : d,
              )
              setOrders((current) =>
                current.map((item) =>
                  item.internalId === openOrder.internalId
                    ? { ...item, packageOpen: checked }
                    : item,
                ),
              )
            })
            .catch(() => undefined)
        }}
        packageOpenDefault={shippingSettings?.packageOpenDefault !== false}
        stockLines={stockPreview?.lines}
        stockPreviewLoading={stockPreviewLoading}
        shipBusy={shipBusy}
        onAction={(a, id) => executeOrderAction(a, id, 'drawer')}
        onCarrierActionDone={() => void loadOrders({ silent: true })}
        onDeliveryDateChange={async (date) => {
          if (!token || !openOrder) return
          const id = openOrder.internalId
          const res = await patchDeliveryDate(token, id, date)
          setDetail((cur) =>
            cur && cur.id === id
              ? { ...cur, deliveryNotBefore: res.deliveryNotBefore, scheduleHeld: !res.released && Boolean(res.deliveryNotBefore) }
              : cur,
          )
          void loadOrders({ silent: true })
        }}
        onFeeSave={async (fee, waiveReason) => {
          if (!token || !openOrder) return
          const id = openOrder.internalId
          try {
            const saved = await patchOrderShippingFee(token, id, fee, waiveReason)
            setDetail((cur) => (cur && cur.id === saved?.id ? { ...cur, ...saved } : cur))
          } catch (err) {
            toast.error(err instanceof Error && err.message ? err.message : t('common.error'))
            throw err
          }
          void loadOrders({ silent: true })
        }}
        onAddressSave={async (patch) => {
          if (!token || !openOrder) return
          const id = openOrder.internalId
          try {
            const saved = await patchOrderAddress(token, id, patch)
            setDetail((cur) => (cur && cur.id === saved?.id ? { ...cur, ...saved } : cur))
          } catch (err) {
            toast.error(err instanceof Error && err.message ? err.message : t('address.saveError'))
            throw err
          }
          setOrders((current) =>
            current.map((item) =>
              item.internalId === id
                ? {
                    ...item,
                    ...(patch.shippingAddress !== undefined ? { address: patch.shippingAddress } : {}),
                    ...(patch.shippingGov !== undefined ? { governorate: patch.shippingGov || null } : {}),
                    ...(patch.shippingCity !== undefined ? { city: patch.shippingCity || '—' } : {}),
                  }
                : item,
            ),
          )
        }}
      />

      <ConfirmModal
        open={handOverAsk != null}
        onOpenChange={(open) => (!open && lotBusy == null ? setHandOverAsk(null) : undefined)}
        tone="default"
        title={t('lot.handOverTitle')}
        description={
          handOverAsk
            ? `${t('lot.handOverConfirm', { count: handOverAsk.count, carrier: handOverAsk.carrier })} ${t('lot.handOverHint')}`
            : t('lot.handOverHint')
        }
        cancelLabel={t('common.cancel')}
        confirmLabel={t('lot.handOverAction')}
        loading={lotBusy?.action === 'handOver'}
        onConfirm={() => void confirmLotHandOver()}
      />

      <ScanBatchModal
        open={scanModalOpen}
        onOpenChange={setScanModalOpen}
        mode="pack"
        rows={scanBatchRows}
        onRowsChange={setScanBatchRows}
        onApplied={() => {
          void loadOrders({ silent: true })
        }}
      />
    </PageShell>
  )
}


function BulkBtn({
  children,
  onClick,
  danger,
  primary,
  disabled,
}: {
  children: ReactNode
  onClick?: () => void
  danger?: boolean
  primary?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'inline-flex h-8 items-center rounded-lg px-2.5 text-body-sm disabled:opacity-50',
        danger
          ? 'bg-critical-soft text-critical-strong hover:opacity-90'
          : primary
            ? 'bg-inverse text-on-inverse hover:opacity-90'
            : 'border border-surface-border bg-surface-2 hover:bg-surface-hover',
      )}
    >
      {children}
    </button>
  )
}
