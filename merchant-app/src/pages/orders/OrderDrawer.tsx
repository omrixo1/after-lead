import { useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { lineDiscountAmount, lineGross, linePackBannerLabel, linePackDisplay } from '@afterlead/shared'
import { AnimatedTabs, toast } from '@afterlead/ui'
import { Link } from 'react-router-dom'
import {
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Package,
  Phone,
  StickyNote,
  Truck,
  User,
  X,
} from 'lucide-react'

import type { MembershipRole } from '@/auth/types'
import { useAuth } from '@/auth/auth-context'
import { dt } from '@/components/data-table'
import { AddressCard } from '@/components/address/AddressCard'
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
import { confirmationOutcomeLabel } from '@/lib/confirmation-api'
import { currentAppDateLocale } from '@/lib/date-format'
import { translateDiscountLabel } from '@/lib/discount-label'
import { useI18n } from '@/lib/i18n'
import { localizeStoredReason } from '@/lib/movement-reasons'
import {
  fetchOrderPhoneStats,
  moneyLabel,
  UI_TO_API_STATUS,
  type OrderDetail,
} from '@/lib/orders-api'
import { carrierDisplay, orderCarrierName } from '@/lib/carrier-label'
import { queryKeys } from '@/lib/query-keys'
import { formatRelativeAgoIso } from '@/lib/relative-ago'
import { shipmentEventText } from '@/lib/shipment-events'
import { useInventorySettingsQuery, useShippingSettingsQuery, useWorkflowQuery } from '@/lib/config-queries'
import { orderStatusText, useStageLabel } from '@/lib/stage-label'
import { movementTypeLabel } from '@/lib/stock-movement-types'
import { useQueryScope } from '@/lib/use-query-scope'
import { useVariantOffers } from '@/lib/use-variant-offers'
import { cn } from '@/lib/utils'
import { displayProductTitle, isDefaultVariantTitle } from '@/lib/variant-display'
import { offerChoices } from '@/pages/orders/LineOfferControl'
import { LinePackBadgesFromLine } from '@/pages/orders/LinePackBadges'
import {
  getOrderActions,
  ORDER_ACTIVITY_ENTITY,
  notesEditable,
  openManifestIdOf,
  showStockIndicators,
  type OrderAction,
  type OrderUiStatus,
} from '@/pages/orders/order-actions'
import { OrderStatusPill } from '@/pages/orders/OrderStatusPill'
import { ScheduledDeliveryCard } from '@/pages/orders/ScheduledDeliveryCard'
import { buildNextStatuses } from '@/pages/orders/order-status-menu'
import { RECONNECT_APPS_HREF, isReconnectPrepareFailure } from '@/pages/orders/prepare-dialog-logic'
import { orderStatusLabelKey } from '@/pages/orders/order-status-visuals'
import { IntigoOrderActions } from '@/pages/orders/IntigoOrderActions'
import { preparedStockForLine, summarizePreparedStock } from '@/pages/orders/order-prepared-stock'
import { OrderPrepackChip } from '@/pages/wms/handouts/OrderPrepackChip'
import { ActivityHistoryPanel } from '@/pages/settings/SettingsActivityPage'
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
  channelName?: string | null
  boutiqueName?: string | null
  externalChangedAt?: string | null
  warehouseName?: string | null
  printCount?: number
  labelPrintedAt?: string | null
  carrier?: string
  trackingNumber?: string | null
  shipmentLastError?: string | null
  shipmentSyncedAt?: string | null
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
  packageOpen?: boolean | null
  lotId?: string | null
  lotRef?: string | null
  fulfillmentProvider?: string | null
  isCod?: boolean
  /** Probable kit without composition — blocked for prep/stock. */
  hasUndefinedKit?: boolean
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
        <span>{title}</span>
        {action}
      </div>
      {children}
    </section>
  )
}

function OrderDrawerSkeleton({ narrow }: { narrow: boolean }) {
  return (
    <div
      className={cn(
        skeletonRootClass,
        'grid flex-1 gap-3 overflow-hidden p-4',
        narrow ? 'grid-cols-1' : 'grid-cols-[1fr_296px]',
      )}
    >
      <div className={cn('col-span-full rounded-xl bg-caution-soft/40 p-3', 'min-h-[64px]')}>
        <SkeletonBar width="60%" className="mb-2" />
        <SkeletonBar width="40%" />
      </div>
      <div className="flex flex-col gap-3">
        <div className="rounded-xl bg-card p-3.5">
          <SkeletonBar width={96} className="mb-3" />
          <div className="flex gap-3 py-2">
            <SkeletonBar width={44} className="!h-11 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-2">
              <SkeletonBar width="70%" />
              <SkeletonBar width="40%" />
            </div>
            <SkeletonBar width={72} />
          </div>
          <div className="mt-3 space-y-2 border-t border-surface-border-subtle pt-3">
            <SkeletonBar width="50%" />
            <SkeletonBar width="45%" />
            <SkeletonBar width="55%" />
          </div>
        </div>
        <div className="rounded-xl bg-card p-3.5">
          <SkeletonBar width={80} className="mb-3" />
          <SkeletonText lines={3} />
        </div>
      </div>
      {!narrow ? (
        <div className="flex flex-col gap-3">
          <div className="rounded-xl bg-card p-3.5">
            <SkeletonBar width={64} className="mb-3" />
            <SkeletonBar width="50%" className="mb-2" />
            <SkeletonBar width="40%" className="mb-3" />
            <div className="flex gap-2">
              <SkeletonBar width="50%" className="!h-8" />
              <SkeletonBar width="50%" className="!h-8" />
            </div>
          </div>
          <div className="rounded-xl bg-card p-3.5">
            <SkeletonBar width={80} className="mb-3" />
            <SkeletonText lines={3} />
          </div>
          <div className="rounded-xl bg-card p-3.5">
            <SkeletonBar width={56} className="mb-3" />
            <SkeletonBar width="100%" className="!h-14" />
          </div>
        </div>
      ) : null}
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
  onDeliveryDateChange,
  onNavigatePrev,
  onNavigateNext,
  canNavigatePrev,
  canNavigateNext,
}: Props) {
  const { t, locale } = useI18n()
  const stageLabel = useStageLabel()
  const { token } = useAuth()
  const queryScope = useQueryScope()
  const narrow = useBelow900()
  const workflowQ = useWorkflowQuery(token, queryScope)
  const inventorySettingsQ = useInventorySettingsQuery(token, queryScope)
  const shippingSettingsQ = useShippingSettingsQuery(token, queryScope)
  const packStation =
    inventorySettingsQ.data?.wmsEnabled === true || inventorySettingsQ.data?.wmsPackVerify === true
  const reservationMode =
    inventorySettingsQ.data?.reservationMode === 'PARCEL_ONLY' ? 'PARCEL_ONLY' : 'SHELF'
  const parcelOnly = reservationMode === 'PARCEL_ONLY'
  const [tab, setTab] = useState<TabId>('summary')

  const phoneKey = order?.phone ? phoneDigits(order.phone) : ''
  const phoneStatsQ = useQuery({
    queryKey: queryScope && phoneKey ? queryKeys.orders.phoneStats(queryScope, phoneKey) : ['orders', 'phoneStats', 'idle'],
    queryFn: () => fetchOrderPhoneStats(token!, order!.phone),
    enabled: Boolean(token && queryScope && phoneKey && open),
    staleTime: 60_000,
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
        printCount: order.printCount ?? detail?.printCount,
        fulfillmentProvider: order.fulfillmentProvider,
        packStation,
        reservationMode,
        openManifestId: openManifestIdOf(detail?.manifest),
        scheduleHeld: detail?.scheduleHeld === true,
      },
      role,
    )
  }, [order, detail, role, packStation, reservationMode])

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
  const requireDelegation = canEditAddress

  const currency = detail?.currency ?? 'TND'
  const lines =
    detail?.lines?.map((line, i) => {
      const gross = lineGross(line)
      const disc = lineDiscountAmount(line, line.discountPct ?? 0)
      const net = gross - disc
      const choices = offerChoices(variantOffers.offersOf(line.variantId), line.unitPrice)
      return {
        name: displayProductTitle(line.title, line.variantTitle, t('orders.productLine')),
        variant: line.variantTitle && !isDefaultVariantTitle(line.variantTitle) ? line.variantTitle : null,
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

  const carrierName =
    (detail ? orderCarrierName(detail, '') : '') ||
    (order && order.carrier && order.carrier !== '—' ? carrierDisplay(order.carrier, '') : '') ||
    ''
  const trackingNumber = detail?.trackingNumber || order?.trackingNumber || null
  const shortages = order?.shortages ?? detail?.shortages ?? null
  const parcelWait = order?.parcelWait ?? detail?.parcelWait ?? null
  const deliveryDay = detail?.deliveryNotBefore ?? null

  const historyCount =
    (detail?.statusHistory?.length ?? 0) +
    (detail?.confirmationAttempts?.length ?? 0) +
    (detail?.stockMovements?.length ?? 0) +
    (detail?.shipmentEvents?.length ?? 0)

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
        color: '#46a31c',
      })
    }
    return events
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
      .slice(0, 3)
  }, [detail, t])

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
  const reserveBannerSlot =
    Boolean(order) &&
    (showParcelBanner ||
      showStockBanner ||
      stockPreviewLoading ||
      (detailLoading &&
        (order?.status === 'stock' || order?.status === 'parcel' || PREPACK_STATUSES.has(order?.status ?? ''))))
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
                {isCod ? (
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

              <div className="mb-3 flex min-h-5 flex-wrap items-center gap-2 text-body-sm text-content-secondary">
                <span className="inline-block size-2 rounded-full bg-[#46a31c]" aria-hidden />
                {metaShop ? <span>{metaShop}</span> : null}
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
              </div>

              <div className="mb-2 flex min-h-[22px] flex-wrap gap-1.5">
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
                {(order.printCount ?? detail?.printCount ?? 0) > 1 ? (
                  <span className="rounded-md bg-info-soft px-1.5 py-0.5 text-body-xs text-info-strong">
                    {t('orderDrawer.reprinted', { count: order.printCount ?? detail?.printCount ?? 0 })}
                  </span>
                ) : null}
                {parcelOnly && PREPACK_STATUSES.has(order.status) ? (
                  <OrderPrepackChip orderId={order.internalId} canBeAvailable={order.status !== 'ready'} />
                ) : null}
              </div>

              {order.shipmentLastError ? (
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
                </div>
              ) : null}

              {order.hasUndefinedKit || detail?.hasUndefinedKit ? (
                <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-body-xs text-critical-strong">
                  <span>{t('orderDrawer.undefinedKit')}</span>
                  <Link
                    to="/app/products?tab=packs"
                    className="font-medium underline underline-offset-2"
                  >
                    {t('orderDrawer.undefinedKit.link')}
                  </Link>
                </div>
              ) : null}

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
            </header>

            {detailLoading && !detail ? (
              <OrderDrawerSkeleton narrow={narrow} />
            ) : tab === 'summary' ? (
              <div
                className={cn(
                  'min-h-0 flex-1 overflow-y-auto p-4',
                  'grid gap-3',
                  narrow ? 'grid-cols-1' : 'grid-cols-[1fr_296px] items-start',
                )}
              >
                {reserveBannerSlot ? (
                  <div className="col-span-full min-h-[72px]">
                    {showParcelBanner || showStockBanner ? (
                    <Banner
                      tone="warning"
                      icon={Package}
                      className="!rounded-xl bg-[#fff8cf] text-[#574100] shadow-none dark:bg-[rgba(255,228,92,0.11)] dark:text-[#fff0a3]"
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
                                            w.name.includes(l.name) ||
                                            l.name.includes(w.name),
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
                                      const label = linePackBannerLabel(w.name, display, w.qty)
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
                                  .map((s) => t('orderDrawer.shortageItem', { title: s.title, count: s.available }))
                                  .join(', '),
                              })
                            : order.stockHoldReason || detail?.stockHoldReason || t('orderDrawer.awaitingStock')
                      }
                      description={
                        showParcelBanner ? (
                          <div className="mt-1 flex flex-col gap-1.5">
                            <span>{preparedStockLineLabel(preparedStock)}</span>
                            <span className="block h-1 w-56 overflow-hidden rounded bg-black/10 dark:bg-white/10">
                              <span
                                className="block h-full bg-[#b28e00] dark:bg-[#ffe45c]"
                                style={{
                                  width: `${Math.min(100, (parcelReady / Math.max(1, parcelNeed || 1)) * 100)}%`,
                                }}
                              />
                            </span>
                          </div>
                        ) : undefined
                      }
                    />
                    ) : stockPreviewLoading || detailLoading ? (
                      <div
                        className={cn(
                          skeletonRootClass,
                          'rounded-xl bg-caution-soft/40 px-3 py-3',
                          'min-h-[64px] space-y-2',
                        )}
                        aria-hidden
                      >
                        <SkeletonBar width="62%" />
                        <SkeletonBar width="44%" />
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex min-w-0 flex-col gap-3">
                  <Card
                    title={t('orderDrawer.products')}
                    action={
                      <>
                        {lineCount > 0 ? (
                          <span className="ms-0.5 inline-flex h-5 items-center rounded-md bg-surface-secondary px-1.5 text-label-sm font-medium text-content-secondary">
                            {t(lineCount === 1 ? 'orderDrawer.linesUnits_one' : 'orderDrawer.linesUnits', {
                              lines: lineCount,
                              units: unitCount,
                            })}
                          </span>
                        ) : null}
                        <span className="ms-auto" />
                      </>
                    }
                  >
                    {lines.length === 0 ? (
                      <p className="text-body-sm text-content-secondary">{t('chart.empty')}</p>
                    ) : (
                      <ul>
                        {lines.map((p, i) => (
                          <li
                            key={`${p.name}-${i}`}
                            className={cn(
                              'grid items-start gap-3 py-2.5',
                              'grid-cols-[44px_1fr_auto]',
                              i > 0 && 'border-t border-surface-border-subtle',
                            )}
                          >
                            <div className="relative size-11 overflow-hidden rounded-lg bg-surface-secondary shadow-[0_0_0_1px_rgba(0,0,0,0.07)]">
                              {p.imageUrl ? (
                                <img src={p.imageUrl} alt="" className="size-full object-cover" />
                              ) : (
                                <span className="flex size-full items-center justify-center text-body-xs text-content-secondary">
                                  {(p.name || '?').slice(0, 2).toUpperCase()}
                                </span>
                              )}
                              <em className="absolute -end-1.5 -top-1.5 inline-grid min-w-[18px] place-items-center rounded-full bg-content px-1 text-details font-semibold not-italic text-card">
                                {p.qty}
                              </em>
                            </div>
                            <div className="min-w-0">
                              <p className="truncate font-medium text-content">{p.name}</p>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-body-xs text-content-secondary">
                                {p.variant ? <span>{p.variant}</span> : null}
                                <LinePackBadgesFromLine
                                  line={{
                                    quantity: p.qty,
                                    unitPrice: p.unitPrice,
                                    discountPct: p.discountPct,
                                    unitsPerItem: p.unitsPerItem,
                                  }}
                                  choices={p.choices}
                                />
                                {p.isBundle ? (
                                  <span className="inline-flex h-5 items-center rounded-md bg-caution-soft px-1.5 text-label-sm font-medium text-caution-strong">
                                    {p.bundleComponents?.length
                                      ? t('packs.badgeCount', { count: p.bundleComponents.length })
                                      : t('packs.badge')}
                                  </span>
                                ) : null}
                              </div>
                              {showStock ? (
                                <p className="mt-1 text-body-xs font-medium text-caution-strong">
                                  {stockPreviewLoading ? (
                                    <SkeletonBar width={160} className="!h-3" />
                                  ) : (
                                    (() => {
                                      const row = preparedStockForLine(p.stock, parcelOnly, {
                                        needFallback: Math.max(1, p.channelQty ?? 1),
                                      })
                                      if (row) return preparedStockLineLabel(row)
                                      return p.stock?.label ?? null
                                    })()
                                  )}
                                </p>
                              ) : null}
                            </div>
                            <div className={cn('min-w-[96px] text-end font-semibold tabular-nums', dt.nums)}>
                              {p.netLabel}
                              {p.discountPct > 0 ? (
                                <s className="block text-body-xs font-normal text-content-secondary">{p.grossLabel}</s>
                              ) : null}
                            </div>
                          </li>
                        ))}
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
                      <span className="text-end">
                        {feeIsFree ? t('orderDrawer.shippingOffered') : order.fee}
                      </span>
                      <span className="border-t border-dashed border-surface-border-subtle pt-1.5 text-body-md font-semibold text-content">
                        {t('orderDrawer.totalDue')}
                      </span>
                      <span className="border-t border-dashed border-surface-border-subtle pt-1.5 text-end text-body-md font-semibold">
                        {order.total}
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

                <div className="flex min-w-0 flex-col gap-3">
                  <Card
                    title={t('orderDrawer.customer')}
                    icon={<User className="size-3.5 text-content-secondary" aria-hidden />}
                  >
                    {order.customer && order.customer !== '—' ? (
                      <p className="text-body-md font-semibold text-content">{order.customer}</p>
                    ) : null}
                    {order.phone ? (
                      <div className="mt-1.5 flex items-center gap-2 tabular-nums">
                        <a
                          href={showPhone ? `tel:+216${phoneDigits(order.phone)}` : undefined}
                          className={cn(showPhone && 'hover:underline', dt.nums)}
                        >
                          {order.phone}
                        </a>
                        <IconButton
                          size="icon-sm"
                          icon={<Copy className="size-3.5" />}
                          label={t('ordersUi.list.copyPhone')}
                          onClick={() => copyText(phoneDigits(order.phone))}
                        />
                      </div>
                    ) : null}
                    {showPhone && order.phone ? (
                      <div className="mt-2.5 flex gap-1.5">
                        <Button asChild size="sm" variant="secondary" className="h-[30px] flex-1 rounded-lg">
                          <a href={`tel:+216${phoneDigits(order.phone)}`}>
                            <Phone className="size-3.5" />
                            {t('orderDrawer.call')}
                          </a>
                        </Button>
                        <Button asChild size="sm" variant="secondary" className="h-[30px] flex-1 rounded-lg">
                          <a
                            href={`https://wa.me/216${phoneDigits(order.phone)}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <MessageCircle className="size-3.5" />
                            {t('orderDrawer.whatsapp')}
                          </a>
                        </Button>
                      </div>
                    ) : null}
                    {phoneStatsQ.data && phoneStatsQ.data.orders > 0 ? (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        <span className="inline-flex h-5 items-center rounded-md bg-surface-secondary px-1.5 text-label-sm font-medium text-content-secondary">
                          {t(
                            phoneStatsQ.data.orders === 1
                              ? 'orderDrawer.ordersCount_one'
                              : 'orderDrawer.ordersCount',
                            { count: phoneStatsQ.data.orders },
                          )}
                        </span>
                        <span className="inline-flex h-5 items-center rounded-md bg-success-soft px-1.5 text-label-sm font-medium text-success-strong">
                          {t(
                            phoneStatsQ.data.delivered === 1
                              ? 'orderDrawer.deliveredCount_one'
                              : 'orderDrawer.deliveredCount',
                            { count: phoneStatsQ.data.delivered },
                          )}
                        </span>
                        <span className="inline-flex h-5 items-center rounded-md bg-surface-secondary px-1.5 text-label-sm font-medium text-content-secondary">
                          {t(
                            phoneStatsQ.data.returns === 0
                              ? 'orders.returns.count.zero'
                              : phoneStatsQ.data.returns === 1
                                ? 'orders.returns.count.one'
                                : 'orders.returns.count.other',
                            { count: phoneStatsQ.data.returns },
                          )}
                        </span>
                      </div>
                    ) : null}
                  </Card>

                  {(addressValue || carrierName || trackingNumber || detail?.manifest) && (
                    <Card
                      title={t('orderDrawer.delivery')}
                      icon={<MapPin className="size-3.5 text-content-secondary" aria-hidden />}
                    >
                      {addressValue ? (
                        <AddressCard
                          key={order.internalId}
                          value={addressValue}
                          requireDelegation={requireDelegation}
                          readOnly={!canEditAddress}
                          onSave={canEditAddress ? onAddressSave : undefined}
                          customerRaw={detail?.customerAddressRaw}
                          hideChrome
                          className="!mt-0 !rounded-none !border-0 !bg-transparent !p-0"
                        />
                      ) : null}

                      {(carrierName || trackingNumber || detail?.manifest) && (
                        <dl className="mt-3 grid grid-cols-[78px_1fr] gap-y-1.5 border-t border-surface-border-subtle pt-3 text-body-sm">
                          {carrierName ? (
                            <>
                              <dt className="text-content-secondary">{t('orderDrawer.carrier')}</dt>
                              <dd className="flex items-center gap-1.5 font-semibold">
                                <Truck className="size-3.5 text-content-secondary" aria-hidden />
                                {carrierName}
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
                            deliveryFee={detail?.deliveryFee ?? null}
                            deliveryAttempts={detail?.deliveryAttempts ?? 0}
                            onDone={onCarrierActionDone}
                          />
                        </div>
                      )}
                    </Card>
                  )}

                  <Card
                    title={t('orderDrawer.notes')}
                    icon={<StickyNote className="size-3.5 text-content-secondary" aria-hidden />}
                  >
                    <label className="mb-1 block text-body-xs text-content-secondary">
                      {t('orderDrawer.courierNote')}
                      <span className="ms-1">{t('orderDrawer.printed')}</span>
                    </label>
                    <textarea
                      value={drawerNotes}
                      disabled={!canEditNotes}
                      onChange={(e) => onNotesChange(e.target.value)}
                      onBlur={onNotesBlur}
                      rows={2}
                      placeholder={t('orderDrawer.courierNotePh')}
                      className="min-h-14 w-full resize-none rounded-lg bg-surface-secondary px-2.5 py-2 text-body-sm text-content outline-none placeholder:text-content-secondary focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50"
                    />
                    <label className="mb-1 mt-2.5 block text-body-xs text-content-secondary">
                      {t('orderDrawer.internalNote')}
                    </label>
                    <textarea
                      value={drawerInternalNote}
                      disabled={!canEditNotes}
                      onChange={(e) => onInternalNoteChange(e.target.value)}
                      onBlur={onInternalNoteBlur}
                      rows={2}
                      placeholder={t('orderDrawer.internalNotePh')}
                      className="min-h-9 w-full resize-none rounded-lg bg-surface-secondary px-2.5 py-2 text-body-sm text-content outline-none placeholder:text-content-secondary focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50"
                    />
                    <label className="mt-3 flex items-center justify-between gap-3 text-label">
                      <span className="min-w-0 font-medium text-content">{t('orderDrawer.allowOpening')}</span>
                      <Switch
                        checked={packageOpenChecked}
                        disabled={!canEditNotes}
                        disabledReason={!canEditNotes ? t('orderDrawer.notesLocked') : undefined}
                        onCheckedChange={onPackageOpenChange}
                      />
                    </label>
                  </Card>
                </div>
              </div>
            ) : (
              <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
                <section className="space-y-2">
                  <h3 className="text-body-xs uppercase tracking-wide text-content-secondary">
                    {t('orderDrawer.activityLog')}
                  </h3>
                  {order.internalId ? (
                    <ActivityHistoryPanel entityType={ORDER_ACTIVITY_ENTITY} entityId={order.internalId} />
                  ) : null}
                </section>
                <section className="space-y-2">
                  <h3 className="text-body-xs uppercase tracking-wide text-content-secondary">
                    {t('orderDrawer.statuses')}
                  </h3>
                  <ul className="max-h-48 space-y-1.5 overflow-auto rounded-lg border border-surface-border-subtle p-2 text-body-sm">
                    {(detail?.statusHistory ?? []).length === 0 ? (
                      <li className="text-content-secondary">{t('orderDrawer.noHistory')}</li>
                    ) : (
                      detail!.statusHistory.map((h) => (
                        <li key={h.id}>
                          <span className={cn(dt.nums, dt.secondary)}>{fmtShort(h.createdAt)}</span>
                          {' · '}
                          <span className="font-medium">
                            {orderStatusText(h.toStatus, t, h.toStatusLabel)}
                          </span>
                          {h.actorName ? (
                            <span className="text-content-secondary"> · {h.actorName}</span>
                          ) : null}
                          {h.reason ? (
                            <span className="text-content-secondary"> — {localizeStoredReason(h, t)}</span>
                          ) : null}
                        </li>
                      ))
                    )}
                  </ul>
                </section>
                <section className="space-y-2">
                  <h3 className="text-body-xs uppercase tracking-wide text-content-secondary">
                    {t('orderDrawer.confirmation')}
                  </h3>
                  <ul className="max-h-40 space-y-1.5 overflow-auto rounded-lg border border-surface-border-subtle p-2 text-body-sm">
                    {(detail?.confirmationAttempts ?? []).length === 0 ? (
                      <li className="text-content-secondary">{t('orderDrawer.noAttempts')}</li>
                    ) : (
                      detail!.confirmationAttempts!.map((a) => (
                        <li key={a.id}>
                          <span className={cn(dt.nums, dt.secondary)}>{fmtShort(a.createdAt)}</span>
                          {' · '}
                          <span className="font-medium">{confirmationOutcomeLabel(a.outcome, t)}</span>
                          <span className="text-content-secondary"> · {a.agentName}</span>
                          {a.reason ? (
                            <span className="text-content-secondary"> — {a.reason}</span>
                          ) : null}
                        </li>
                      ))
                    )}
                  </ul>
                </section>
                <section className="space-y-2">
                  <h3 className="text-body-xs uppercase tracking-wide text-content-secondary">
                    {t('orderDrawer.stockMovements')}
                  </h3>
                  <ul className="max-h-40 space-y-1.5 overflow-auto rounded-lg border border-surface-border-subtle p-2 text-body-sm">
                    {(detail?.stockMovements ?? []).length === 0 ? (
                      <li className="text-content-secondary">{t('products.movements.empty')}</li>
                    ) : (
                      detail!.stockMovements!.map((m) => (
                        <li key={m.id}>
                          <span className={cn(dt.nums, dt.secondary)}>{fmtShort(m.createdAt)}</span>
                          {' · '}
                          <span className="font-medium">{movementTypeLabel(t, m.type)}</span>
                          <span> {m.qty > 0 ? `+${m.qty}` : m.qty}</span>
                          {m.variant?.title || m.variant?.sku ? (
                            <span className="text-content-secondary">
                              {' '}
                              · {m.variant.title || m.variant.sku}
                            </span>
                          ) : null}
                        </li>
                      ))
                    )}
                  </ul>
                </section>
                {(detail?.shipmentEvents?.length ?? 0) > 0 ? (
                  <section className="space-y-2">
                    <h3 className="text-body-xs uppercase tracking-wide text-content-secondary">
                      {t('orderDrawer.tracking')}
                    </h3>
                    <ul className="max-h-48 space-y-1.5 overflow-auto rounded-lg border border-surface-border-subtle p-2 text-body-sm">
                      {detail!.shipmentEvents!.map((e, i) => {
                        const text = shipmentEventText(e, t)
                        return (
                          <li key={`${e.at}-${i}`} className="flex gap-2">
                            <span className={cn('shrink-0', dt.nums, dt.secondary)}>{fmtShort(e.at)}</span>
                            <span>
                              <span className="font-medium">{text.label}</span>
                              {text.detail ? (
                                <span className="text-content-secondary"> — {text.detail}</span>
                              ) : null}
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                  </section>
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
                            if (a.needsDialog || window.confirm(t('orderDrawer.destructiveConfirm'))) {
                              onAction(a, order.internalId)
                            }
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
