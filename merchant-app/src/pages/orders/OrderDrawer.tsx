import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { canChangeCarrier, CUSTOMER_SHIPPING_FEE_MAX, lineDiscountAmount, lineGross, linePackBannerLabel, linePackDisplay } from '@afterlead/shared'
import { AnimatedTabs, toast } from '@afterlead/ui'
import { Link } from 'react-router-dom'
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Package,
  Pencil,
  Phone,
  StickyNote,
  Truck,
  User,
  X,
} from 'lucide-react'

import type { MembershipRole } from '@/auth/types'
import { useAuth } from '@/auth/auth-context'
import { dt } from '@/components/data-table'
import { ConfirmationAddressCard } from '@/components/address/ConfirmationAddressCard'
import type { AddressValue } from '@/components/address/address-model'
import { Banner } from '@/components/ui/banner'
import { Button, IconButton } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { SkeletonBar, SkeletonText, skeletonRootClass, type SoftTone } from '@afterlead/ui'
import { Switch } from '@/components/ui/switch'
import { useBelow900 } from '@/components/layout/use-breakpoint'
import { outcomeStyle } from '@/lib/call-outcome-groups'
import { confirmationOutcomeLabel } from '@/lib/confirmation-api'
import { currentAppDateLocale } from '@/lib/date-format'
import { translateDiscountLabel } from '@/lib/discount-label'
import { useI18n } from '@/lib/i18n'
import { kitCompositionLabel, kitReservationState } from '@/lib/kit-line'
import { localizeStoredReason } from '@/lib/movement-reasons'
import {
  fetchOrderTimeline,
  moneyLabel,
  UI_TO_API_STATUS,
  type OrderDetail,
  type OrderListItem,
} from '@/lib/orders-api'
import { formatOrderOriginLine, formatOriginWhen } from '@/lib/order-origin'
import { cancelledHeaderLine } from '@/lib/order-cancel-meta'
import { carrierDisplay, orderCarrierName } from '@/lib/carrier-label'
import { queryKeys } from '@/lib/query-keys'
import { formatRelativeAgoIso } from '@/lib/relative-ago'
import { useInventorySettingsQuery, useShippingSettingsQuery, useWorkflowQuery } from '@/lib/config-queries'
import { orderStatusText, useStageLabel } from '@/lib/stage-label'
import { useQueryScope } from '@/lib/use-query-scope'
import { useMyAccess } from '@/lib/use-my-access'
import { useVariantOffers } from '@/lib/use-variant-offers'
import { cn } from '@/lib/utils'
import { splitLineTitle } from '@/lib/variant-display'
import { offerChoices } from '@/pages/orders/LineOfferControl'
import { OrderLineSummary } from '@/pages/orders/OrderLineSummary'
import {
  getOrderActions,
  notesEditable,
  openManifestIdOf,
  showStockIndicators,
  type OrderAction,
  type OrderUiStatus,
} from '@/pages/orders/order-actions'
import { OrderHistoryTimeline } from '@/pages/orders/OrderHistoryTimeline'
import { ShippingFeeWaiveChips } from '@/pages/orders/ShippingFeeWaiveChips'
import { integrationLabel } from '@/lib/sales-channels-api'
import { OrderStatusPill } from '@/pages/orders/OrderStatusPill'
import { isDeadOrderStatus } from '@/pages/orders/order-dead'
import { ScheduledDeliveryCard } from '@/pages/orders/ScheduledDeliveryCard'
import { buildNextStatuses } from '@/pages/orders/order-status-menu'
import { RECONNECT_APPS_HREF, isReconnectPrepareFailure } from '@/pages/orders/prepare-dialog-logic'
import { orderStatusLabelKey } from '@/pages/orders/order-status-visuals'
import { IntigoOrderActions } from '@/pages/orders/IntigoOrderActions'
import { preparedStockForLine, summarizePreparedStock } from '@/pages/orders/order-prepared-stock'
import { OrderPrepackChip } from '@/pages/wms/handouts/OrderPrepackChip'
import { partitionFooterActions } from '@/components/ui/action-footer'

export type OrderDrawerRow = {
  internalId: string
  id: string
  customer: string
  phone: string
  city: string
  governorate?: string | null
  address: string
  status: OrderUiStatus
  cancelReason?: string | null
  cancelMeta?: OrderListItem['cancelMeta']
  total: string
  fee: string
  subtotal?: string
  /** Display text (« −9,980 TND ») when the channel gave a discount. */
  discount?: string | null
  discountLabel?: string | null
  date: string
  createdAt?: string
  source: string
  sourceRaw?: string | null
  isLead?: boolean
  leadCampaign?: string | null
  origin?: OrderListItem['origin']
  channelName?: string | null
  boutiqueName?: string | null
  externalChangedAt?: string | null
  warehouseName?: string | null
  printCount?: number
  labelPrintedAt?: string | null
  afterLeadLabelOnIntigo?: boolean
  carrier?: string
  carrierKey?: string | null
  carrierStatusRaw?: string | null
  trackingNumber?: string | null
  shipmentLastError?: string | null
  shipmentSyncedAt?: string | null
  assignedCarrier?: { id: string; name: string; carrierKey: string } | null
  confirmedAt?: string | null
  shortages?: Array<{
    title: string
    need: number
    available: number
  }> | null
  stockHoldReason?: string | null
  parcelWait?: Array<{
    templateId: string | null
    name: string
    qty: number
    reason: string | null
  }> | null
  blockReasons?: Array<'no_template' | 'carrier'>
  blockVariantId?: string | null
  releasedToWarehouseAt?: string | null
  packageOpen?: boolean | null
  lotId?: string | null
  lotRef?: string | null
  fulfillmentProvider?: string | null
  isCod?: boolean
  /** Probable kit without composition — blocked for prep/stock. */
  hasUndefinedKit?: boolean
  /** Product line count from the list row — skeleton placeholders before detail loads. */
  articleCount?: number
}

type StockLine = {
  index: number
  tone?: 'green' | 'orange' | 'red' | string
  available?: number | null
  shelfAvailable?: number | null
  label?: string | null
}

type TabId = 'summary' | 'history'

const PREPACK_STATUSES = new Set(['confirmed', 'stock', 'parcel', 'packing', 'ready'])

function isIntigoPickupMissing(reason: string | null | undefined): boolean {
  if (!reason) return false
  return /ramassage Intigo|pickup address is not configured|عنوان الاستلام لدى Intigo/i.test(reason)
}

/** Floating order sheet chrome (class tokens only — never user-facing copy). */
/** Overrides Sheet’s inset-y-0 / h-full / right-0 via tailwind-merge (no inset-y-auto — it drops top/bottom). */
const SHEET_POS = 'top-2 bottom-2 end-2 right-2 h-auto max-h-[calc(100%-1rem)]'
const SHEET_SIZE =
  'w-[clamp(640px,62vw,920px)] max-w-none sm:max-w-none max-[899px]:inset-x-2 max-[899px]:right-2 max-[899px]:left-2 max-[899px]:w-auto'
const SHEET_LOOK =
  'rounded-2xl border-0 bg-surface-secondary p-0 [animation-duration:220ms] dark:bg-surface-secondary'
const SHEET_SHADOW =
  'shadow-[0_0_0_1px_rgba(0,0,0,0.07),0_24px_60px_-12px_rgba(0,0,0,0.35)] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.08),0_24px_60px_-12px_rgba(0,0,0,0.55)]'
const OVERLAY_CLASS =
  'bg-[rgba(20,20,20,0.28)] backdrop-blur-none supports-backdrop-filter:backdrop-blur-none dark:bg-black/50'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  order: OrderDrawerRow | null
  detail: OrderDetail | null
  detailLoading?: boolean
  statusLabel: string
  statusTone: SoftTone
  role: MembershipRole | null | undefined
  drawerNotes: string
  drawerInternalNote: string
  onNotesChange: (v: string) => void
  onInternalNoteChange: (v: string) => void
  onNotesBlur: () => void
  onInternalNoteBlur: () => void
  onPackageOpenChange: (v: boolean) => void
  packageOpenDefault?: boolean
  stockLines?: StockLine[]
  stockPreviewLoading?: boolean
  shipBusy?: boolean
  onAction: (action: OrderAction, orderId: string) => void
  onCarrierActionDone?: () => void
  onAddressSave?: (patch: Partial<AddressValue>) => Promise<unknown>
  onFeeSave?: (fee: number, waiveReason?: string) => Promise<unknown>
  onDeliveryDateChange?: (date: string | null) => Promise<unknown>
  onNavigatePrev?: () => void
  onNavigateNext?: () => void
  canNavigatePrev?: boolean
  canNavigateNext?: boolean
}

function phoneDigits(phone: string) {
  const digits = phone.replace(/\D/g, '')
  return digits.length > 8 && digits.startsWith('216') ? digits.slice(3) : digits
}

function fmtShort(iso?: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString(currentAppDateLocale(), {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function Card({
  title,
  icon,
  action,
  children,
  className,
}: {
  title: string
  icon?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={cn(
        'rounded-xl bg-card p-3.5 shadow-[0_0_0_1px_rgba(0,0,0,0.07),0_1px_2px_rgba(0,0,0,0.05)] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.08)]',
        className,
      )}
    >
      <div className="mb-2.5 flex items-center gap-2 text-label font-semibold text-content">
        {icon}
        <span className="min-w-0 flex-1">{title}</span>
        {action}
      </div>
      {children}
    </section>
  )
}

function OrderDrawerSkeleton({
  narrow,
  blocked = false,
  lineCount = 2,
}: {
  narrow: boolean
  blocked?: boolean
  lineCount?: number
}) {
  const linePlaceholders = Math.max(1, Math.min(8, lineCount))
  const lineRows = Array.from({ length: linePlaceholders }, (_, i) => i)

  return (
    <div className={cn(skeletonRootClass, 'flex flex-1 flex-col gap-4 overflow-hidden p-4')}>
      {blocked ? (
        <div className="rounded-xl bg-caution-soft/50 px-3.5 py-3">
          <SkeletonBar width="62%" className="mb-2" />
          <SkeletonBar width="100%" className="!h-1" />
        </div>
      ) : null}
      <div
        className={cn(
          'grid min-h-0 flex-1 gap-4',
          narrow ? 'grid-cols-1' : 'grid-cols-[1fr_296px]',
        )}
      >
        <div className="flex flex-col gap-4">
          <div className="rounded-xl bg-card p-3.5">
            <div className="mb-3 flex items-center gap-2">
              <SkeletonBar width={88} />
              <SkeletonBar width={72} className="ms-auto !h-5 rounded-md" />
            </div>
            <ul>
              {lineRows.map((i) => (
                <li
                  key={i}
                  className={cn(
                    'grid grid-cols-[auto_44px_1fr_auto] gap-2.5 py-2.5',
                    i > 0 && 'border-t border-surface-border-subtle',
                  )}
                >
                  <SkeletonBar width={28} className="!h-5 shrink-0 rounded-md" />
                  <SkeletonBar width={44} className="!h-11 shrink-0 rounded-lg" />
                  <div className="min-w-0 space-y-2">
                    <SkeletonBar width="55%" />
                    <SkeletonBar width="40%" />
                  </div>
                  <div className="space-y-1.5">
                    <SkeletonBar width={64} className="ms-auto" />
                    <SkeletonBar width={56} className="ms-auto" />
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-2 space-y-2 border-t border-surface-border-subtle pt-2.5">
              <SkeletonBar width="50%" />
              <SkeletonBar width="45%" />
            </div>
          </div>
          <div className="rounded-xl bg-card p-3.5">
            <div className="mb-3 flex items-center">
              <SkeletonBar width={72} />
              <SkeletonBar width={120} className="ms-auto" />
            </div>
            <SkeletonText lines={3} />
          </div>
        </div>
        {!narrow ? (
          <div className="flex flex-col gap-4">
            <div className="rounded-xl bg-card p-3.5">
              <SkeletonBar width={56} className="mb-3" />
              <SkeletonBar width="70%" className="mb-2" />
              <div className="flex flex-wrap gap-1.5">
                <SkeletonBar width={56} className="!h-5 rounded-md" />
                <SkeletonBar width={48} className="!h-5 rounded-md" />
                <SkeletonBar width={52} className="!h-5 rounded-md" />
              </div>
            </div>
            <div className="rounded-xl bg-card p-3.5">
              <div className="mb-3 flex items-center">
                <SkeletonBar width={80} />
                <SkeletonBar width={28} className="ms-auto !h-7 rounded-lg" />
              </div>
              <SkeletonText lines={2} />
              <div className="mt-3 border-t border-surface-border-subtle pt-3">
                <SkeletonBar width="55%" className="mb-2" />
                <SkeletonBar width="40%" />
              </div>
            </div>
            <div className="rounded-xl bg-card p-3.5">
              <SkeletonBar width={56} className="mb-3" />
              <SkeletonBar width="100%" className="!h-10" />
              <SkeletonBar width="100%" className="mt-2 !h-10" />
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}

function DrawerNoteBlock({
  label,
  hint,
  value,
  placeholder,
  disabled,
  canEdit,
  onChange,
  onCommit,
  className,
}: {
  label: string
  hint?: string
  value: string
  placeholder: string
  disabled?: boolean
  canEdit: boolean
  onChange: (v: string) => void
  onCommit: () => void
  className?: string
}) {
  const { t } = useI18n()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const [savedFlash, setSavedFlash] = useState(false)

  useEffect(() => {
    if (!editing) setDraft(value)
  }, [value, editing])

  useEffect(() => {
    if (!savedFlash) return
    const id = window.setTimeout(() => setSavedFlash(false), 2000)
    return () => window.clearTimeout(id)
  }, [savedFlash])

  const trimmed = value.trim()
  const showEmpty = !trimmed && !editing

  function startEdit() {
    setDraft(value)
    setEditing(true)
  }

  function cancelEdit() {
    setDraft(value)
    setEditing(false)
  }

  function saveEdit() {
    onChange(draft)
    onCommit()
    setEditing(false)
    setSavedFlash(true)
  }

  return (
    <div className={className}>
      <div className="mb-1 flex min-h-6 items-center gap-2">
        <span className="text-body-xs text-content-secondary">
          {label}
          {hint ? <span className="ms-1">{hint}</span> : null}
        </span>
        <div className="ms-auto flex items-center gap-1.5">
          {savedFlash ? (
            <span className="inline-flex items-center gap-0.5 text-body-xs font-medium text-success-strong">
              <Check className="size-3.5" aria-hidden />
              {t('orderDrawer.saved')}
            </span>
          ) : null}
          {canEdit && !editing ? (
            trimmed ? (
              <button
                type="button"
                className="text-body-xs font-medium text-content-secondary hover:text-content"
                onClick={startEdit}
              >
                {t('orderDrawer.edit')}
              </button>
            ) : (
              <button
                type="button"
                className="text-body-xs font-medium text-content-secondary hover:text-content"
                onClick={startEdit}
              >
                {t('orderDrawer.addNote')}
              </button>
            )
          ) : null}
        </div>
      </div>
      {editing ? (
        <div className="space-y-2">
          <textarea
            value={draft}
            disabled={disabled}
            onChange={(e) => setDraft(e.target.value)}
            rows={2}
            placeholder={placeholder}
            className="min-h-14 w-full resize-none rounded-lg bg-surface-secondary px-2.5 py-2 text-body-sm text-content outline-none placeholder:text-content-secondary focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" className="h-7 rounded-lg px-2.5" onClick={cancelEdit}>
              {t('common.cancel')}
            </Button>
            <Button type="button" variant="primary" size="sm" className="h-7 rounded-lg px-2.5" onClick={saveEdit}>
              {t('common.save')}
            </Button>
          </div>
        </div>
      ) : showEmpty ? (
        <p className="text-body-sm text-content-secondary">{t('orderDrawer.noNote')}</p>
      ) : (
        <p className="whitespace-pre-wrap break-words text-body-sm text-content">{value}</p>
      )}
    </div>
  )
}

export function OrderDrawer({
  open,
  onOpenChange,
  order,
  detail,
  detailLoading,
  statusLabel,
  statusTone: tone,
  role,
  drawerNotes,
  drawerInternalNote,
  onNotesChange,
  onInternalNoteChange,
  onNotesBlur,
  onInternalNoteBlur,
  onPackageOpenChange,
  packageOpenDefault = true,
  stockLines,
  stockPreviewLoading = false,
  shipBusy,
  onAction,
  onCarrierActionDone,
  onAddressSave,
  onFeeSave,
  onDeliveryDateChange,
  onNavigatePrev,
  onNavigateNext,
  canNavigatePrev,
  canNavigateNext,
}: Props) {
  const { t, locale } = useI18n()
  const stageLabel = useStageLabel()
  const { token, user } = useAuth()
  const { can } = useMyAccess(token)
  const carrierEditable = canChangeCarrier(user?.membershipRole)
  const queryScope = useQueryScope()
  const queryClient = useQueryClient()
  const narrow = useBelow900()

  const prefetchHistory = () => {
    if (!token || !queryScope || !order?.internalId) return
    void queryClient.prefetchInfiniteQuery({
      queryKey: queryKeys.orders.timeline(queryScope, order.internalId, 'all'),
      queryFn: ({ pageParam }) =>
        fetchOrderTimeline(token, order.internalId, {
          filter: 'all',
          take: 30,
          cursor: (pageParam as string | null) ?? null,
        }),
      initialPageParam: null as string | null,
      staleTime: 30_000,
    })
  }
  const workflowQ = useWorkflowQuery(token, queryScope)
  const inventorySettingsQ = useInventorySettingsQuery(token, queryScope)
  const shippingSettingsQ = useShippingSettingsQuery(token, queryScope)
  const packStation =
    inventorySettingsQ.data?.wmsEnabled === true || inventorySettingsQ.data?.wmsPackVerify === true
  const reservationMode =
    inventorySettingsQ.data?.reservationMode === 'PARCEL_ONLY' ? 'PARCEL_ONLY' : 'SHELF'
  const parcelOnly = reservationMode === 'PARCEL_ONLY'
  const [tab, setTab] = useState<TabId>('summary')
  const [addressEditNonce, setAddressEditNonce] = useState(0)
  const [feeEdit, setFeeEdit] = useState<string | null>(null)
  const [feeWaiveOpen, setFeeWaiveOpen] = useState(false)
  const [feeAfterSave, setFeeAfterSave] = useState<number | null>(null)
  const [feeBusy, setFeeBusy] = useState(false)

  // Embedded by GET /orders/:id — no /orders/phone-stats on drawer open.
  const phoneStats = detail?.phoneStats ?? null

  const timelineCountsEmbedded = detail?.timelineCounts ?? null
  const timelineCountsQ = useQuery({
    queryKey:
      queryScope && order?.internalId
        ? queryKeys.orders.timelineCounts(queryScope, order.internalId)
        : ['orders', 'timelineCounts', 'idle'],
    queryFn: async () => timelineCountsEmbedded!,
    enabled: Boolean(timelineCountsEmbedded),
    staleTime: 30_000,
    initialData: timelineCountsEmbedded ?? undefined,
  })

  const lineVariantIds = useMemo(
    () => (detail?.lines ?? []).map((l) => l.variantId).filter((id): id is string => Boolean(id)),
    [detail?.lines],
  )
  const variantOffers = useVariantOffers(open ? token : null, lineVariantIds)

  const actions = useMemo(() => {
    if (!order) return []
    return getOrderActions(
      {
        status: order.status,
        source: order.sourceRaw ?? order.source,
        phone: order.phone,
        shipmentSyncedAt: order.shipmentSyncedAt ?? detail?.shipmentSyncedAt,
        confirmedAt: order.confirmedAt,
        printCount: order.printCount ?? detail?.printCount,
        fulfillmentProvider: order.fulfillmentProvider,
        packStation,
        reservationMode,
        openManifestId: openManifestIdOf(detail?.manifest),
        scheduleHeld: detail?.scheduleHeld === true,
        trackingNumber: order.trackingNumber ?? detail?.trackingNumber,
        carrierStatusRaw: detail?.carrierStatusRaw ?? order.carrierStatusRaw,
        carrierKey: order.carrierKey ?? detail?.carrier ?? order.carrier,
        releaseBlocked: Boolean(
          (order.blockReasons ?? detail?.blockReasons ?? []).length ||
            (!(order.releasedToWarehouseAt ?? detail?.releasedToWarehouseAt) &&
              (order.shipmentLastError ||
                detail?.shipmentLastError ||
                (order.parcelWait ?? detail?.parcelWait)?.some((w) => w.reason === 'NO_TEMPLATE'))),
        ),
        blockReasons: order.blockReasons ?? detail?.blockReasons ?? [],
        blockVariantId: order.blockVariantId ?? detail?.blockVariantId ?? null,
        canPickTemplate: can('wms.handouts.manage'),
        canShelfRelease: can('wms.handouts.manage') || can('inventory.adjust'),
        canShippingUnblock: can('delivery.manage') || can('orders.manage'),
      },
      role,
    )
  }, [order, detail, role, packStation, reservationMode, can])

  const footerActions = useMemo(
    () =>
      actions.filter(
        (a) =>
          a.id !== 'view' &&
          a.id !== 'call' &&
          a.id !== 'whatsapp' &&
          a.id !== 'identify',
      ),
    [actions],
  )
  const footerParts = useMemo(() => partitionFooterActions(footerActions), [footerActions])

  const packageOpenChecked =
    detail?.packageOpen != null
      ? detail.packageOpen
      : order?.packageOpen != null
        ? order.packageOpen
        : packageOpenDefault

  /** Call / WhatsApp always when a phone exists (mockup); status gate kept for list row actions only. */
  const showPhone = Boolean(order?.phone)
  const canEditNotes = order ? notesEditable(order.status) : false
  const showStock = order ? showStockIndicators(order.status) : false

  const addressValue: AddressValue | null = order
    ? {
        shippingGov: order.governorate ?? '',
        shippingCity: order.city === '—' ? '' : order.city,
        shippingAddress: order.address,
        shippingLocality: detail?.shippingLocality ?? '',
        shippingLandmark: detail?.shippingLandmark ?? '',
        shippingZip: detail?.shippingZip ?? '',
      }
    : null
  const canEditAddress = Boolean(onAddressSave && order && canEditNotes && !order.trackingNumber)
  const canEditFee = Boolean(
    onFeeSave &&
      order &&
      canEditNotes &&
      !order.trackingNumber &&
      detail?.shippingFee != null,
  )
  const feeAmount = detail?.shippingFee ?? 0

  useEffect(() => {
    setFeeEdit(null)
    setFeeWaiveOpen(false)
    setFeeAfterSave(null)
  }, [order?.internalId])

  async function saveFee(next?: number) {
    if (!onFeeSave || feeBusy) return
    const raw = next != null ? next : Number(String(feeEdit ?? '').replace(',', '.'))
    if (!Number.isFinite(raw) || raw < 0 || raw > CUSTOMER_SHIPPING_FEE_MAX) return
    const rounded = Math.round(raw * 1000) / 1000
    setFeeBusy(true)
    try {
      await onFeeSave(rounded)
      setFeeEdit(null)
      setFeeAfterSave(rounded)
      setFeeWaiveOpen(rounded + 0.0005 < feeAmount)
    } finally {
      setFeeBusy(false)
    }
  }

  const currency = detail?.currency ?? 'TND'
  const lines =
    detail?.lines?.map((line, i) => {
      const gross = lineGross(line)
      const disc = lineDiscountAmount(line, line.discountPct ?? 0)
      const net = gross - disc
      const choices = offerChoices(variantOffers.offersOf(line.variantId), line.unitPrice)
      const { product, variant } = splitLineTitle(line.title, line.variantTitle, t('orders.productLine'))
      return {
        name: variant ? `${product} — ${variant}` : product,
        product,
        variant,
        qty: line.quantity,
        unitPrice: line.unitPrice,
        unitsPerItem: line.unitsPerItem && line.unitsPerItem > 1 ? line.unitsPerItem : null,
        channelQty: line.channelQuantity ?? null,
        discountPct: line.discountPct ?? 0,
        choices,
        packDisplay: linePackDisplay(
          {
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            discountPct: line.discountPct ?? 0,
            unitsPerItem: line.unitsPerItem,
          },
          choices,
        ),
        grossLabel: moneyLabel(gross, currency),
        netLabel: moneyLabel(net, currency),
        imageUrl: line.imageUrl,
        isBundle: Boolean(line.isBundle),
        bundleComponents: line.bundleComponents ?? [],
        stock: stockLines?.find((l) => l.index === i),
      }
    }) ?? []

  const lineCount = lines.length
  const unitCount = lines.reduce((s, l) => s + l.qty, 0)
  const discountLabelText = translateDiscountLabel(order?.discountLabel, t)
  const dead = Boolean(order && isDeadOrderStatus(order.status))

  const carrierName =
    (detail ? orderCarrierName(detail, '') : '') ||
    (order && order.carrier && order.carrier !== '—' ? carrierDisplay(order.carrier, '') : '') ||
    ''
  const trackingNumber = detail?.trackingNumber || order?.trackingNumber || null
  const shortages = order?.shortages ?? detail?.shortages ?? null
  const parcelWait = order?.parcelWait ?? detail?.parcelWait ?? null
  const deliveryDay = detail?.deliveryNotBefore ?? null

  const historyCount = timelineCountsQ.data?.all ?? 0

  const confirmedBy = useMemo(() => {
    const conf = detail?.statusHistory?.find(
      (h) => h.toStatus === 'CONFIRMED' && h.actorName,
    )
    if (conf?.actorName) return conf.actorName
    const attempt = detail?.confirmationAttempts?.find((a) => a.agentName)
    return attempt?.agentName ?? null
  }, [detail])

  const activityPreview = useMemo(() => {
    const events: Array<{ at: string; label: ReactNode; detail?: string; color: string }> = []
    for (const h of detail?.statusHistory ?? []) {
      events.push({
        at: h.createdAt,
        label: (
          <>
            <span className="font-semibold">{orderStatusText(h.toStatus, t, h.toStatusLabel)}</span>
            {h.actorName ? ` · ${h.actorName}` : ''}
          </>
        ),
        detail: h.reason ? localizeStoredReason(h, t) : undefined,
        color:
          h.toStatus === 'CONFIRMED'
            ? '#46a31c'
            : h.toStatus === 'AWAITING_PARCEL' || h.toStatus === 'AWAITING_STOCK'
              ? '#d9b400'
              : 'var(--muted-foreground, #8a8a8a)',
      })
    }
    for (const a of detail?.confirmationAttempts ?? []) {
      events.push({
        at: a.createdAt,
        label: (
          <>
            <span className="font-semibold">{confirmationOutcomeLabel(a.outcome, t)}</span>
            {a.agentName ? ` · ${a.agentName}` : ''}
          </>
        ),
        detail: a.reason ? localizeStoredReason({ reason: a.reason }, t) : undefined,
        color: outcomeStyle(a.outcome).cssVar,
      })
    }
    return events
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
      .slice(0, 3)
  }, [detail, t])

  const origin = detail?.origin ?? order?.origin ?? null
  const originLine = formatOrderOriginLine(origin, t, locale)
  const showOriginLine = origin?.kind === 'lead' || origin?.kind === 'manual'

  const metaShop =
    order?.boutiqueName ||
    order?.channelName ||
    (order?.source && order.source !== '—' ? order.source : null)

  const createdIso = order?.createdAt || detail?.createdAt || null
  const relative =
    createdIso && Number.isFinite(new Date(createdIso).getTime())
      ? formatRelativeAgoIso(createdIso, locale)
      : null

  const isCod = order?.isCod ?? detail?.isCod ?? detail?.paymentMethod === 'COD'
  const paid =
    detail?.status === 'DELIVERED' ||
    detail?.status === 'PAID' ||
    order?.status === 'delivered' ||
    order?.status === 'paid'

  const feeIsFree =
    !order?.fee ||
    order.fee === '0' ||
    /^0([.,]0+)?\s/i.test(order.fee) ||
    order.fee.includes('0,000') ||
    order.fee.includes('0.000')

  function copyText(text: string) {
    void navigator.clipboard?.writeText(text).then(() => toast.success(t('orders.copied')))
  }

  function openFullPage() {
    if (!order) return
    const url = new URL(window.location.href)
    url.searchParams.set('order', order.internalId)
    window.open(url.toString(), '_blank', 'noopener,noreferrer')
  }

  const showParcelBanner =
    parcelOnly && (order?.status === 'parcel' || (parcelWait?.length ?? 0) > 0)
  const showStockBanner =
    !parcelOnly && order?.status === 'stock' && Boolean(shortages?.length || order.stockHoldReason)
  const showBlockedBanner = showParcelBanner || showStockBanner
  const noCarrierBanner =
    Boolean(order) &&
    !order?.assignedCarrier &&
    !order?.shipmentSyncedAt &&
    ['confirmed', 'stock', 'parcel', 'packing', 'ready'].includes(order?.status ?? '')
  const preparedStockOnBanner = showParcelBanner
  const showLinePreparedChip = showStock && !preparedStockOnBanner
  const preparedStock = summarizePreparedStock(stockLines, {
    parcelOnly,
    parcelWaitQty: parcelWait?.reduce((s, w) => s + w.qty, 0) ?? 0,
  })
  const { parcelReady, parcelNeed } = preparedStock

  function preparedStockLineLabel(counts: {
    parcelReady: number
    parcelNeed: number
    unitsInStock: number
  }) {
    if (parcelOnly) {
      return t('orderDrawer.parcelReadyLine', {
        ready: counts.parcelReady,
        need: Math.max(1, counts.parcelNeed || 1),
        units: counts.unitsInStock,
      })
    }
    return t('orderDrawer.unitsInStock', { count: counts.unitsInStock })
  }

  function kitComposition(components: Array<{ title?: string; qty?: number; componentTitle?: string }>) {
    return kitCompositionLabel(components)
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        showCloseButton={false}
        overlayClassName={OVERLAY_CLASS}
        className={cn('flex flex-col gap-0 overflow-hidden', SHEET_POS, SHEET_SIZE, SHEET_LOOK, SHEET_SHADOW)}
      >
        {order ? (
          <>
            <header className="shrink-0 border-b border-surface-border-subtle bg-card px-4 pb-0 pt-3.5 sm:px-6">
              <div className="flex items-center gap-2.5">
                <h2 className="text-heading-sm font-semibold tracking-tight text-content">#{order.id}</h2>
                <OrderStatusPill
                  label={statusLabel}
                  tone={tone}
                  status={UI_TO_API_STATUS[order.status] ?? 'PENDING'}
                  next={buildNextStatuses({
                    current: UI_TO_API_STATUS[order.status],
                    currentStageId: null,
                    actions,
                    stages: workflowQ.data?.stages ?? [],
                    stageLabel,
                    statusLabel: (status) => t(orderStatusLabelKey(status)),
                    reservationMode,
                  }).filter((entry) => entry.kind === 'action')}
                  onSelect={(entry) => {
                    if (entry.kind === 'action') onAction(entry.action, order.internalId)
                  }}
                />
                {isCod && !isDeadOrderStatus(order.status) ? (
                  <span className="inline-flex h-[22px] items-center rounded-md bg-surface-secondary px-2 text-body-xs font-medium text-content-secondary">
                    {paid ? t('orderDrawer.codPaid') : t('orderDrawer.codUnpaid')}
                  </span>
                ) : null}
                <div className="flex-1" />
                <span className="hidden items-center gap-1 text-body-xs text-content-secondary sm:inline-flex">
                  <kbd className="inline-grid h-5 min-w-5 place-items-center rounded bg-surface-secondary px-1 text-details font-semibold">
                    K
                  </kbd>
                  <kbd className="inline-grid h-5 min-w-5 place-items-center rounded bg-surface-secondary px-1 text-details font-semibold">
                    J
                  </kbd>
                </span>
                <div className="inline-flex overflow-hidden rounded-lg shadow-[0_0_0_1px_rgba(0,0,0,0.07)] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.08)]">
                  <IconButton
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="size-[30px] rounded-none"
                    icon={<ChevronUp className="size-4" />}
                    label={t('orderDrawer.prev')}
                    disabled={!canNavigatePrev}
                    onClick={onNavigatePrev}
                  />
                  <IconButton
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="size-[30px] rounded-none border-s border-surface-border-subtle"
                    icon={<ChevronDown className="size-4" />}
                    label={t('orderDrawer.next')}
                    disabled={!canNavigateNext}
                    onClick={onNavigateNext}
                  />
                </div>
                <IconButton
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-[30px] rounded-lg"
                  icon={<ExternalLink className="size-4" />}
                  label={t('orderDrawer.openFull')}
                  onClick={openFullPage}
                />
                <IconButton
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-[30px] rounded-lg"
                  icon={<X className="size-4" />}
                  label={t('common.close')}
                  onClick={() => onOpenChange(false)}
                />
              </div>

              {isDeadOrderStatus(order.status) ? (
                <p className="mb-2 text-body-sm text-content-secondary">
                  {cancelledHeaderLine(
                    detail?.cancelMeta ?? order.cancelMeta,
                    detail?.cancelReason ?? order.cancelReason,
                    t,
                    locale,
                  )}
                </p>
              ) : null}

              <div className="mb-3 flex min-h-5 flex-wrap items-center gap-2 text-body-sm text-content-secondary">
                <span className="inline-block size-2 rounded-full bg-[#46a31c]" aria-hidden />
                {order.isLead ? <span>{t('leads.badge', { campaign: order.leadCampaign || '—' })}</span> : null}
                {metaShop ? <span>{metaShop}</span> : null}
                {showOriginLine && originLine ? (
                  <>
                    <span className="size-0.5 rounded-full bg-content-secondary" aria-hidden />
                    {origin?.kind === 'lead' && origin.campaignId ? (
                      <span>
                        {t('orders.origin.leadPrefix', {
                          name: origin.actorName?.trim() || t('orders.deletedMember'),
                        })}{' '}
                        <Link
                          to={`/app/orders?leadImportBatchId=${encodeURIComponent(origin.campaignId)}&leadCampaign=${encodeURIComponent(origin.campaignLabel ?? '')}`}
                          className="underline"
                        >
                          {t('orders.origin.campaign', { campaign: origin.campaignLabel?.trim() || '—' })}
                        </Link>
                        {` · ${formatOriginWhen(origin.at, locale)}`}
                      </span>
                    ) : (
                      <span>{originLine}</span>
                    )}
                  </>
                ) : null}
                {order.date ? (
                  <>
                    <span className="size-0.5 rounded-full bg-content-secondary" aria-hidden />
                    <span>{order.date}</span>
                  </>
                ) : null}
                {relative ? (
                  <>
                    <span className="size-0.5 rounded-full bg-content-secondary" aria-hidden />
                    <span>{relative}</span>
                  </>
                ) : null}
                {confirmedBy ? (
                  <>
                    <span className="size-0.5 rounded-full bg-content-secondary" aria-hidden />
                    <span>{t('orderDrawer.confirmedBy', { name: confirmedBy })}</span>
                  </>
                ) : null}
                {(order.printCount ?? detail?.printCount ?? 0) > 1 ? (
                  <span className="inline-flex h-5 items-center rounded-md bg-surface-secondary px-1.5 text-body-xs text-content-secondary">
                    {t('orderDrawer.reprinted', { count: order.printCount ?? detail?.printCount ?? 0 })}
                  </span>
                ) : null}
              </div>

              {dead ? null : (
              <div className="mb-2 flex min-h-[22px] flex-wrap gap-1.5 empty:hidden">
                {order.externalChangedAt || detail?.externalChangedAt ? (
                  <span className="rounded-md bg-warning-soft px-1.5 py-0.5 text-body-xs text-warning-strong">
                    {t('orderDrawer.changedOnShop')}
                  </span>
                ) : null}
                {detail?.probableDuplicate ? (
                  <span className="rounded-md bg-caution-soft px-1.5 py-0.5 text-body-xs text-caution-strong">
                    {t('orderDrawer.probableDuplicate')}
                  </span>
                ) : null}
                {order.hasUndefinedKit || detail?.hasUndefinedKit ? (
                  <span className="rounded-md bg-critical-soft px-1.5 py-0.5 text-body-xs text-critical-strong">
                    {t('ordersUi.flag.undefinedKit')}
                  </span>
                ) : null}
                {parcelOnly && PREPACK_STATUSES.has(order.status) ? (
                  <OrderPrepackChip
                    orderId={order.internalId}
                    canBeAvailable={order.status !== 'ready'}
                    prepack={detail?.prepack ?? null}
                  />
                ) : null}
              </div>
              )}

              {!dead && order.shipmentLastError ? (
                <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-body-xs text-critical-strong">
                  <span>
                    {t('orderDrawer.syncError', {
                      error: localizeStoredReason({ reason: order.shipmentLastError }, t),
                    })}
                  </span>
                  {isReconnectPrepareFailure(order.shipmentLastError) ? (
                    <Link to={RECONNECT_APPS_HREF} className="font-medium underline underline-offset-2">
                      {t('orders.prepare.reconnectShop')}
                    </Link>
                  ) : null}
                  {isIntigoPickupMissing(order.shipmentLastError) ? (
                    <Link
                      to="/app/settings/livraison/intigo"
                      className="font-medium underline underline-offset-2"
                    >
                      {t('orderDrawer.intigoPickupSettings')}
                    </Link>
                  ) : null}
                </div>
              ) : null}

              {!dead && (order.hasUndefinedKit || detail?.hasUndefinedKit) ? (
                <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-body-xs text-critical-strong">
                  <span>{t('orderDrawer.undefinedKit')}</span>
                  <Link
                    to="/app/products?tab=packs&kits=todo"
                    className="font-medium underline underline-offset-2"
                  >
                    {t('orderDrawer.undefinedKit.link')}
                  </Link>
                </div>
              ) : null}

              <div
                onMouseOver={(e) => {
                  const el = e.target as HTMLElement | null
                  if (el?.closest?.('[data-tab-id="history"]')) prefetchHistory()
                }}
              >
                <AnimatedTabs
                  variant="underline"
                  ariaLabel={t('orderDrawer.tab.summary')}
                  value={tab}
                  onChange={(id) => setTab(id as TabId)}
                  className="gap-1"
                  itemClassName="h-[34px] px-2.5 text-button font-medium"
                  items={[
                    { id: 'summary', label: t('orderDrawer.tab.summary') },
                    {
                      id: 'history',
                      label: t('orderDrawer.tab.history'),
                      count: historyCount > 0 ? historyCount : undefined,
                    },
                  ]}
                />
              </div>
            </header>

            {detailLoading && !detail ? (
              <OrderDrawerSkeleton
                narrow={narrow}
                blocked={showBlockedBanner}
                lineCount={
                  lines.length > 0
                    ? lines.length
                    : Math.max(1, order.articleCount ?? 2)
                }
              />
            ) : tab === 'summary' ? (
              <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
                {order && isDeadOrderStatus(order.status) ? (
                  <p className="text-body-sm text-content-secondary">
                    {cancelledHeaderLine(
                      detail?.cancelMeta ?? order.cancelMeta,
                      detail?.cancelReason ?? order.cancelReason,
                      t,
                      locale,
                    )}
                  </p>
                ) : null}
                {noCarrierBanner ? (
                  <Banner tone="warning" icon={Truck} className="!rounded-xl" title={t('livreur.noActive')} />
                ) : null}
                {order?.afterLeadLabelOnIntigo || detail?.afterLeadLabelOnIntigo ? (
                  <Banner tone="warning" icon={Truck} className="!rounded-xl" title={t('orderDrawer.afterLeadOnIntigo')} />
                ) : null}
                {showBlockedBanner ? (
                  <Banner
                    tone="warning"
                    icon={Package}
                    className="!rounded-xl"
                    title={
                      showParcelBanner
                        ? parcelWait?.length
                          ? (
                              <>
                                {t('orderDrawer.awaitingParcelTitle')}
                                {' · '}
                                {parcelWait
                                  .map((w) => {
                                    const match =
                                      lines.find((l) => l.name === w.name) ??
                                      lines.find(
                                        (l) =>
                                          w.name.includes(l.name) || l.name.includes(w.name),
                                      )
                                    const display =
                                      match?.packDisplay ??
                                      linePackDisplay(
                                        {
                                          quantity: Math.max(1, w.qty),
                                          unitPrice: match?.unitPrice ?? 0,
                                          discountPct: match?.discountPct ?? 0,
                                          unitsPerItem: match?.unitsPerItem,
                                        },
                                        match?.choices,
                                      )
                                    const shortTitle = match
                                      ? match.variant || match.product
                                      : w.name.replace(/\s*[—–-]\s*.+$/, '').trim() || w.name
                                    const label = linePackBannerLabel(shortTitle, display, w.qty)
                                    if (label.kind === 'pack') {
                                      return t('orderDrawer.bannerProductPack', {
                                        title: label.title,
                                        n: label.n,
                                      })
                                    }
                                    if (label.kind === 'qty') {
                                      return t('orderDrawer.bannerProductQty', {
                                        title: label.title,
                                        n: label.n,
                                      })
                                    }
                                    return w.name
                                  })
                                  .join(', ')}
                              </>
                            )
                          : t('orderDrawer.awaitingParcelTitle')
                        : shortages?.length
                          ? t('orderDrawer.waitingFor', {
                              items: shortages
                                .map((s) =>
                                  t('orderDrawer.shortageItem', { title: s.title, count: s.available }),
                                )
                                .join(', '),
                            })
                          : order.stockHoldReason || detail?.stockHoldReason || t('orderDrawer.awaitingStock')
                    }
                    description={
                      showParcelBanner ? (
                        <div className="flex w-full flex-col gap-1.5">
                          <span>{preparedStockLineLabel(preparedStock)}</span>
                          <span className="block h-1 w-full overflow-hidden rounded bg-black/10 dark:bg-white/10">
                            <span
                              className="block h-full rounded bg-caution-strong/80 dark:bg-caution-strong/70"
                              style={{
                                width: `${Math.min(100, (parcelReady / Math.max(1, parcelNeed || 1)) * 100)}%`,
                              }}
                            />
                          </span>
                        </div>
                      ) : undefined
                    }
                  />
                ) : null}

                <div
                  className={cn(
                    'grid gap-4',
                    narrow ? 'grid-cols-1' : 'grid-cols-[1fr_296px] items-start',
                  )}
                >
                <div className="flex min-w-0 flex-col gap-4">
                  <Card
                    title={t('orderDrawer.products')}
                    action={
                      lineCount > 0 ? (
                        <span className="inline-flex h-5 items-center rounded-md bg-surface-secondary px-1.5 text-label-sm font-medium text-content-secondary">
                          {t(lineCount === 1 ? 'orderDrawer.linesUnits_one' : 'orderDrawer.linesUnits', {
                            lines: lineCount,
                            units: unitCount,
                          })}
                        </span>
                      ) : null
                    }
                  >
                    {lines.length === 0 ? (
                      <p className="text-body-sm text-content-secondary">{t('chart.empty')}</p>
                    ) : (
                      <ul>
                        {lines.map((p, i) => {
                          const preparedRow = showLinePreparedChip
                            ? preparedStockForLine(p.stock, parcelOnly, {
                                needFallback: Math.max(1, p.channelQty ?? 1),
                              })
                            : null
                          const showChip = Boolean(
                            showLinePreparedChip &&
                              parcelOnly &&
                              preparedRow &&
                              preparedRow.parcelReady >= preparedRow.parcelNeed &&
                              preparedRow.parcelNeed > 0,
                          )
                          const kitReserved = kitReservationState(order?.status) === 'reserved'
                          const shelfHint = p.isBundle
                            ? [
                                kitComposition(p.bundleComponents ?? []),
                                stockPreviewLoading
                                  ? null
                                  : kitReserved
                                    ? t('orderDrawer.kitReserved')
                                    : t('orderDrawer.kitAwaiting'),
                              ]
                                .filter(Boolean)
                                .join(' · ')
                            : showLinePreparedChip && !parcelOnly && !stockPreviewLoading
                              ? preparedRow
                                ? preparedStockLineLabel(preparedRow)
                                : (p.stock?.label ?? null)
                              : null

                          return (
                            <li
                              key={`${p.name}-${i}`}
                              className={cn('py-2.5', i > 0 && 'border-t border-surface-border-subtle')}
                            >
                              <OrderLineSummary
                                product={p.product}
                                variant={p.variant}
                                qty={p.qty}
                                unitPrice={p.unitPrice}
                                currency={currency}
                                discountPct={p.discountPct}
                                packDisplay={p.packDisplay}
                                grossLabel={p.grossLabel}
                                netLabel={p.netLabel}
                                imageUrl={p.imageUrl}
                                isBundle={p.isBundle}
                                bundleCount={p.bundleComponents?.length}
                                showPreparedChip={showChip}
                                preparedReady={preparedRow?.parcelReady ?? 0}
                                preparedNeed={preparedRow?.parcelNeed ?? 1}
                                preparedLoading={stockPreviewLoading && showChip}
                              />
                              {shelfHint ? (
                                <p className="mt-1 ps-[calc(44px+0.75rem)] text-body-xs font-medium text-caution-strong">
                                  {shelfHint}
                                </p>
                              ) : null}
                            </li>
                          )
                        })}
                      </ul>
                    )}

                    <div className="mt-1 grid grid-cols-[1fr_auto] gap-y-1.5 border-t border-surface-border-subtle pt-2.5 text-body-md tabular-nums">
                      {order.subtotal ? (
                        <>
                          <span className="text-content-secondary">{t('orderDrawer.subtotal')}</span>
                          <span className="text-end">{order.subtotal}</span>
                        </>
                      ) : null}
                      {order.discount ? (
                        <>
                          <span className="text-content-secondary">
                            {discountLabelText ?? t('orderDrawer.packDiscount')}
                          </span>
                          <span className="text-end font-medium text-success-strong">{order.discount}</span>
                        </>
                      ) : null}
                      <span className="text-content-secondary">{t('orderDrawer.deliveryFee')}</span>
                      <span className="flex items-center justify-end gap-1 text-end">
                        {feeEdit !== null ? (
                          <>
                            <input
                              autoFocus
                              type="number"
                              min={0}
                              max={CUSTOMER_SHIPPING_FEE_MAX}
                              step="0.001"
                              inputMode="decimal"
                              aria-label={t('confirmationQueue.delivery.feeInput')}
                              value={feeEdit}
                              onChange={(e) => setFeeEdit(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  void saveFee()
                                }
                                if (e.key === 'Escape') {
                                  e.stopPropagation()
                                  setFeeEdit(null)
                                }
                              }}
                              className="h-7 w-24 rounded-md border border-surface-border bg-surface-2 px-2 text-end text-body-md tabular-nums outline-none focus:border-surface-border-strong dark:border-white/15 dark:bg-surface-2"
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t('common.save')}
                              title={t('common.save')}
                              disabled={feeBusy}
                              onClick={() => void saveFee()}
                              className="size-6 text-success-strong hover:bg-success-soft"
                            >
                              <Check className="size-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t('common.cancel')}
                              title={t('common.cancel')}
                              onClick={() => setFeeEdit(null)}
                              className="size-6 text-content-secondary"
                            >
                              <X className="size-3.5" />
                            </Button>
                          </>
                        ) : (
                          <>
                            {detail?.source && detail.source !== 'manual' ? (
                              <span className="inline-flex items-center rounded-md bg-fill px-1.5 py-0.5 text-body-xs text-content-secondary">
                                {integrationLabel(detail.source, t)}
                              </span>
                            ) : null}
                            {detail?.shippingFeeEdited ? (
                              <span className="inline-flex items-center rounded-md bg-fill px-1.5 py-0.5 text-body-xs text-content-secondary">
                                {t('confirmationQueue.delivery.badgeEdited')}
                              </span>
                            ) : null}
                            {feeIsFree ? t('orderDrawer.shippingOffered') : order.fee}
                            {canEditFee ? (
                              <>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={t('confirmationQueue.delivery.edit')}
                                  title={t('confirmationQueue.delivery.edit')}
                                  disabled={feeBusy}
                                  onClick={() => setFeeEdit(String(feeAmount))}
                                  className="size-6 text-content-secondary hover:text-content"
                                >
                                  <Pencil className="size-3.5" />
                                </Button>
                                {feeAmount > 0 ? (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={t('confirmationQueue.delivery.removeFee')}
                                    title={t('confirmationQueue.delivery.removeFee')}
                                    disabled={feeBusy}
                                    onClick={() => void saveFee(0)}
                                    className="size-6 text-content-secondary hover:bg-critical-soft hover:text-critical-strong"
                                  >
                                    <X className="size-3.5" />
                                  </Button>
                                ) : null}
                              </>
                            ) : null}
                          </>
                        )}
                      </span>
                      {feeWaiveOpen && onFeeSave ? (
                        <>
                          <span />
                          <ShippingFeeWaiveChips
                            disabled={feeBusy}
                            onPick={(reason) => {
                              void onFeeSave(feeAfterSave ?? feeAmount, reason).then(() => setFeeWaiveOpen(false))
                            }}
                          />
                        </>
                      ) : null}
                      <span className="border-t border-dashed border-surface-border-subtle pt-1.5 text-body-md font-semibold text-content">
                        {t('orderDrawer.totalDue')}
                      </span>
                      <span className="border-t border-dashed border-surface-border-subtle pt-1.5 text-end text-body-md font-semibold">
                        {isDeadOrderStatus(order.status) ? (
                          <span className="font-normal text-content-tertiary line-through">
                            {t('orderDrawer.cancelledAmount', { amount: order.total })}
                          </span>
                        ) : (
                          order.total
                        )}
                      </span>
                    </div>
                  </Card>

                  {activityPreview.length > 0 ? (
                    <Card
                      title={t('orderDrawer.activity')}
                      action={
                        <button
                          type="button"
                          className="ms-auto text-body-sm font-medium text-content-secondary hover:text-content"
                          onClick={() => setTab('history')}
                        >
                          {t('orderDrawer.seeAll')}
                        </button>
                      }
                    >
                      <ul className="flex flex-col">
                        {activityPreview.map((ev, i) => (
                          <li
                            key={`${ev.at}-${i}`}
                            className="relative grid grid-cols-[20px_1fr_auto] gap-2.5 py-1.5"
                          >
                            {i < activityPreview.length - 1 ? (
                              <span className="absolute start-[9px] top-[18px] bottom-[-8px] w-px bg-surface-border-subtle" />
                            ) : null}
                            <span
                              className="mt-1.5 ms-1 size-2.5 rounded-full shadow-[0_0_0_3px_var(--card,#fff)]"
                              style={{ background: ev.color }}
                            />
                            <div className="min-w-0 text-body-md">
                              <div>{ev.label}</div>
                              {ev.detail ? (
                                <div className="text-body-xs text-content-secondary">{ev.detail}</div>
                              ) : null}
                            </div>
                            <span className="shrink-0 text-body-xs text-content-secondary">{fmtShort(ev.at)}</span>
                          </li>
                        ))}
                      </ul>
                    </Card>
                  ) : null}
                </div>

                <div className="flex min-w-0 flex-col gap-4">
                  <Card
                    title={t('orderDrawer.customer')}
                    icon={<User className="size-3.5 text-content-secondary" aria-hidden />}
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                      {order.customer && order.customer !== '—' ? (
                        <span className="text-body-md font-semibold text-content">{order.customer}</span>
                      ) : null}
                      {order.phone ? (
                        <>
                          {order.customer && order.customer !== '—' ? (
                            <span className="text-content-secondary" aria-hidden>
                              ·
                            </span>
                          ) : null}
                          <a
                            href={showPhone ? `tel:+216${phoneDigits(order.phone)}` : undefined}
                            className={cn('text-body-md tabular-nums text-content', showPhone && 'hover:underline', dt.nums)}
                          >
                            {order.phone}
                          </a>
                          {showPhone ? (
                            <span className="inline-flex items-center gap-0.5">
                              <IconButton
                                size="icon-sm"
                                className="size-7 rounded-lg"
                                icon={<Phone className="size-3.5" />}
                                label={t('orderDrawer.call')}
                                onClick={() => {
                                  window.location.href = `tel:+216${phoneDigits(order.phone)}`
                                }}
                              />
                              <IconButton
                                size="icon-sm"
                                className="size-7 rounded-lg"
                                icon={<MessageCircle className="size-3.5" />}
                                label={t('orderDrawer.whatsapp')}
                                onClick={() => {
                                  window.open(
                                    `https://wa.me/216${phoneDigits(order.phone)}`,
                                    '_blank',
                                    'noopener,noreferrer',
                                  )
                                }}
                              />
                              <IconButton
                                size="icon-sm"
                                className="size-7 rounded-lg"
                                icon={<Copy className="size-3.5" />}
                                label={t('ordersUi.list.copyPhone')}
                                onClick={() => copyText(phoneDigits(order.phone))}
                              />
                            </span>
                          ) : (
                            <IconButton
                              size="icon-sm"
                              className="size-7 rounded-lg"
                              icon={<Copy className="size-3.5" />}
                              label={t('ordersUi.list.copyPhone')}
                              onClick={() => copyText(phoneDigits(order.phone))}
                            />
                          )}
                        </>
                      ) : null}
                    </div>
                    {phoneStats && phoneStats.orders > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <span className="inline-flex h-5 items-center rounded-md bg-surface-secondary px-1.5 text-label-sm font-medium text-content-secondary">
                          {t(
                            phoneStats.orders === 1
                              ? 'orderDrawer.ordersCount_one'
                              : 'orderDrawer.ordersCount',
                            { count: phoneStats.orders },
                          )}
                        </span>
                        <span className="inline-flex h-5 items-center rounded-md bg-success-soft px-1.5 text-label-sm font-medium text-success-strong">
                          {t(
                            phoneStats.delivered === 1
                              ? 'orderDrawer.deliveredCount_one'
                              : 'orderDrawer.deliveredCount',
                            { count: phoneStats.delivered },
                          )}
                        </span>
                        <span className="inline-flex h-5 items-center rounded-md bg-surface-secondary px-1.5 text-label-sm font-medium text-content-secondary">
                          {t(
                            phoneStats.returns === 0
                              ? 'orders.returns.count.zero'
                              : phoneStats.returns === 1
                                ? 'orders.returns.count.one'
                                : 'orders.returns.count.other',
                            { count: phoneStats.returns },
                          )}
                        </span>
                      </div>
                    ) : null}
                  </Card>

                  <Card
                    title={t('orderDrawer.delivery')}
                    icon={<MapPin className="size-3.5 text-content-secondary" aria-hidden />}
                    action={
                      canEditAddress ? (
                        <IconButton
                          type="button"
                          size="icon-sm"
                          className="size-7 rounded-lg"
                          icon={<Pencil className="size-3.5" />}
                          label={t('orderDrawer.edit')}
                          onClick={() => setAddressEditNonce((n) => n + 1)}
                        />
                      ) : null
                    }
                  >
                    {addressValue ? (
                      <ConfirmationAddressCard
                        key={order.internalId}
                        value={addressValue}
                        readOnly={!canEditAddress}
                        onSave={canEditAddress ? onAddressSave : undefined}
                        customerRaw={detail?.customerAddressRaw}
                        carrierAccountId={detail?.carrierAccountId ?? null}
                        hideChrome
                        hideInlineEditButton
                        autoOpenMissing={false}
                        requestOpenEdit={addressEditNonce}
                        className="!mt-0 !rounded-none !border-0 !bg-transparent !p-0"
                      />
                    ) : null}

                    <div className="mt-3 border-t border-surface-border-subtle pt-3">
                      <label className="flex items-center justify-between gap-3 text-label">
                        <span className="min-w-0">
                          <span className="block font-medium text-content">{t('orderDrawer.allowOpening')}</span>
                          <span className="mt-0.5 block text-body-xs font-normal text-content-secondary">
                            {t('orderDrawer.allowOpeningHint')}
                          </span>
                        </span>
                        <Switch
                          checked={packageOpenChecked}
                          disabled={!canEditNotes}
                          disabledReason={!canEditNotes ? t('orderDrawer.notesLocked') : undefined}
                          onCheckedChange={onPackageOpenChange}
                        />
                      </label>
                    </div>

                    {(carrierName || trackingNumber || detail?.manifest) && (
                        <dl className="mt-3 grid grid-cols-[78px_1fr] gap-y-1.5 border-t border-surface-border-subtle pt-3 text-body-sm">
                          {carrierName ? (
                            <>
                              <dt className="text-content-secondary">{t('orderDrawer.carrier')}</dt>
                              <dd className="flex items-center gap-1.5 font-semibold">
                                <Truck className="size-3.5 text-content-secondary" aria-hidden />
                                {carrierName}
                                <span className="font-normal text-content-secondary">
                                  {(order?.assignedCarrier?.carrierKey || order?.carrierKey) === 'intigo'
                                    ? t('orderDrawer.bordereauIntigo')
                                    : t('orderDrawer.bordereauAfterLead')}
                                </span>
                              </dd>
                            </>
                          ) : null}
                          <dt className="text-content-secondary">{t('orderDrawer.tracking')}</dt>
                          <dd className="flex min-w-0 items-center gap-1">
                            {trackingNumber ? (
                              <>
                                <span className={cn('truncate', dt.nums)}>{trackingNumber}</span>
                                <IconButton
                                  size="icon-sm"
                                  icon={<Copy className="size-3.5" />}
                                  label={t('orderDrawer.copyTracking')}
                                  onClick={() => copyText(trackingNumber)}
                                />
                              </>
                            ) : (
                              <span className="text-content-secondary">{t('orderDrawer.trackingPending')}</span>
                            )}
                          </dd>
                          {detail?.manifest ? (
                            <>
                              <dt className="text-content-secondary">{t('orderDrawer.manifest')}</dt>
                              <dd>#{detail.manifest.code}</dd>
                            </>
                          ) : null}
                        </dl>
                      )}

                      {deliveryDay ? (
                        <div className="mt-3 border-t border-surface-border-subtle pt-3">
                          <ScheduledDeliveryCard
                            key={`${order.internalId}:${deliveryDay}`}
                            day={deliveryDay}
                            held={detail?.scheduleHeld === true}
                            recallBeforeShip={detail?.recallBeforeShip !== false}
                            leadDays={shippingSettingsQ.data?.scheduledPrepLeadDays ?? 1}
                            onChange={onDeliveryDateChange}
                          />
                        </div>
                      ) : null}

                      {(order.carrier === 'intigo' || detail?.carrier === 'intigo') && (
                        <div className="mt-3 border-t border-surface-border-subtle pt-3">
                          <IntigoOrderActions
                            orderId={order.internalId}
                            trackingNumber={trackingNumber}
                            carrierStatusRaw={detail?.carrierStatusRaw ?? null}
                            carrierUpdatedAt={detail?.carrierUpdatedAt ?? null}
                            uiStatus={order.status}
                            districtFallback={detail?.carrierDistrictFallback ?? null}
                            deliveryFee={carrierEditable ? (detail?.deliveryFee ?? null) : null}
                            deliveryAttempts={detail?.deliveryAttempts ?? 0}
                            exchangeStatusLabel={
                              detail?.exchangeStatusLabel ?? detail?.carrierStatus?.exchangeStatusLabel ?? null
                            }
                            onDone={onCarrierActionDone}
                          />
                        </div>
                      )}
                  </Card>

                  <Card
                    title={t('orderDrawer.notes')}
                    icon={<StickyNote className="size-3.5 text-content-secondary" aria-hidden />}
                  >
                    <DrawerNoteBlock
                      label={t('orderDrawer.courierNote')}
                      hint={t('orderDrawer.printed')}
                      value={drawerNotes}
                      placeholder={t('orderDrawer.courierNotePh')}
                      disabled={!canEditNotes}
                      canEdit={canEditNotes}
                      onChange={onNotesChange}
                      onCommit={onNotesBlur}
                    />
                    <DrawerNoteBlock
                      className="mt-3"
                      label={t('orderDrawer.internalNote')}
                      value={drawerInternalNote}
                      placeholder={t('orderDrawer.internalNotePh')}
                      disabled={!canEditNotes}
                      canEdit={canEditNotes}
                      onChange={onInternalNoteChange}
                      onCommit={onInternalNoteBlur}
                    />
                  </Card>
                </div>
                </div>
              </div>
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
                {order.internalId ? (
                  <OrderHistoryTimeline orderId={order.internalId} canAddNote />
                ) : null}
              </div>
            )}

            <footer className="flex h-auto min-h-14 shrink-0 flex-nowrap items-center gap-2 border-t border-surface-border-subtle bg-card px-4 py-3 sm:px-6">
              {footerParts.more.length > 0 ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="secondary" size="sm" className="h-8 gap-1.5 rounded-full px-3.5">
                      <MoreHorizontal className="size-3.5" aria-hidden />
                      {t('orderDrawer.more')}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="min-w-[220px]">
                    {footerParts.more
                      .filter((a) => !a.destructive)
                      .map((a) => (
                        <DropdownMenuItem
                          key={a.id}
                          disabled={shipBusy}
                          onSelect={() => onAction(a, order.internalId)}
                        >
                          {a.label}
                        </DropdownMenuItem>
                      ))}
                    {footerParts.more.some((a) => a.destructive) &&
                    footerParts.more.some((a) => !a.destructive) ? (
                      <DropdownMenuSeparator />
                    ) : null}
                    {footerParts.more
                      .filter((a) => a.destructive)
                      .map((a) => (
                        <DropdownMenuItem
                          key={a.id}
                          variant="destructive"
                          disabled={shipBusy}
                          onSelect={() => {
                            onAction(a, order.internalId)
                          }}
                        >
                          {a.label}
                        </DropdownMenuItem>
                      ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
              <span className="ms-2 inline-flex items-center gap-1.5 text-body-xs text-content-secondary">
                <kbd className="inline-grid h-5 min-w-5 place-items-center rounded bg-surface-secondary px-1 text-details font-semibold">
                  Esc
                </kbd>
                {t('orderDrawer.escClose')}
              </span>
              <div className="ms-auto flex min-w-0 items-center gap-2">
                {footerParts.secondary ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="h-8 rounded-full px-3.5"
                    disabled={shipBusy}
                    onClick={() => onAction(footerParts.secondary!, order.internalId)}
                  >
                    {footerParts.secondary.label}
                  </Button>
                ) : null}
                {footerParts.primary ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    className="h-8 rounded-full px-3.5"
                    disabled={shipBusy}
                    onClick={() => onAction(footerParts.primary!, order.internalId)}
                  >
                    {footerParts.primary.label}
                  </Button>
                ) : null}
              </div>
            </footer>
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center p-8 text-content-secondary">
            <X className="me-2 size-4" />
            {t('orderDrawer.loading')}
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
