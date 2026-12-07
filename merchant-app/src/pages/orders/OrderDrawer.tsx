import { useMemo, useState, type ReactNode } from 'react'
import { lineDiscountAmount, lineGross } from '@afterlead/shared'
import { toast } from '@afterlead/ui'
import { Link } from 'react-router-dom'
import { Copy, MessageCircle, Phone, X } from 'lucide-react'

import { DrawerSkeleton } from '@/components/skeletons/page-skeletons'
import type { MembershipRole } from '@/auth/types'
import { dt, type StatusTone } from '@/components/data-table'
import {
  ActionFooter,
  partitionFooterActions,
} from '@/components/ui/action-footer'
import { Button, IconButton } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { ModalBody, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { OUTCOME_LABEL_KEYS } from '@/lib/confirmation-api'
import { localizeStoredReason } from '@/lib/movement-reasons'
import type { OrderDetail } from '@/lib/orders-api'
import { moneyLabel } from '@/lib/orders-api'
import { carrierDisplay, orderCarrierName } from '@/lib/carrier-label'
import { formatMoney } from '@/lib/money'
import { displayProductTitle, isDefaultVariantTitle } from '@/lib/variant-display'
import { cn } from '@/lib/utils'
import {
  getOrderActions,
  ORDER_ACTIVITY_ENTITY,
  notesEditable,
  openManifestIdOf,
  showLogisticsTab,
  showPhoneCallActions,
  showStockIndicators,
  type OrderAction,
  type OrderUiStatus,
} from '@/pages/orders/order-actions'
import { OrderStatusPill } from '@/pages/orders/OrderStatusPill'
import { ScheduledDeliveryCard } from '@/pages/orders/ScheduledDeliveryCard'
import { buildNextStatuses } from '@/pages/orders/order-status-menu'
import { RECONNECT_APPS_HREF, isReconnectPrepareFailure } from '@/pages/orders/prepare-dialog-logic'
import { orderStatusLabelKey } from '@/pages/orders/order-status-visuals'
import { useAuth } from '@/auth/auth-context'
import { useInventorySettingsQuery, useShippingSettingsQuery, useWorkflowQuery } from '@/lib/config-queries'
import { UI_TO_API_STATUS } from '@/lib/orders-api'
import { useQueryScope } from '@/lib/use-query-scope'
import { IntigoOrderActions } from '@/pages/orders/IntigoOrderActions'
import { OrderPrepackChip } from '@/pages/wms/handouts/OrderPrepackChip'
import { ActivityHistoryPanel } from '@/pages/settings/SettingsActivityPage'
import { appDateLocale } from '@/lib/date-format'
import { translateDiscountLabel } from '@/lib/discount-label'
import { useI18n } from '@/lib/i18n'
import { AddressCard } from '@/components/address/AddressCard'
import type { AddressValue } from '@/components/address/address-model'
import { shipmentEventText } from '@/lib/shipment-events'
import { orderStatusText, useStageLabel } from '@/lib/stage-label'
import { movementTypeLabel } from '@/lib/stock-movement-types'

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
}

type StockLine = {
  index: number
  tone?: 'green' | 'orange' | 'red' | string
  available?: number | null
  shelfAvailable?: number | null
  label?: string | null
}

type TabId = 'summary' | 'logistics' | 'history'

const PREPACK_STATUSES = new Set(['confirmed', 'stock', 'parcel', 'packing', 'ready'])

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  order: OrderDrawerRow | null
  detail: OrderDetail | null
  detailLoading?: boolean
  statusLabel: string
  statusTone: StatusTone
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
  shipBusy?: boolean
  onAction: (action: OrderAction, orderId: string) => void
  /** Rechargement après une action transporteur externe (Intigo). */
  onCarrierActionDone?: () => void
  /** Saves the delivery address (changed fields only). Absent = read-only. */
  onAddressSave?: (patch: Partial<AddressValue>) => Promise<unknown>
  /** « Livrer plus tard »: moves the delivery day (null = as soon as possible). Absent = read-only. */
  onDeliveryDateChange?: (date: string | null) => Promise<unknown>
}

/** Local 8-digit number (« 92447177 »), whether the stored phone carries +216 or not. */
function phoneDigits(phone: string) {
  const digits = phone.replace(/\D/g, '')
  return digits.length > 8 && digits.startsWith('216') ? digits.slice(3) : digits
}

function formatPct(pct: number) {
  return String(Math.round(pct * 10) / 10).replace('.', ',')
}

function fmtDate(iso?: string | null) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString(appDateLocale('fr'), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-body-xs uppercase tracking-wide text-content-secondary">
        {title}
      </h3>
      {children}
    </section>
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
  shipBusy,
  onAction,
  onCarrierActionDone,
  onAddressSave,
  onDeliveryDateChange,
}: Props) {
  const { t } = useI18n()
  const stageLabel = useStageLabel()
  const { token } = useAuth()
  const queryScope = useQueryScope()
  const workflowQ = useWorkflowQuery(token, queryScope)
  const inventorySettingsQ = useInventorySettingsQuery(token, queryScope)
  const shippingSettingsQ = useShippingSettingsQuery(token, queryScope)
  const packStation =
    inventorySettingsQ.data?.wmsEnabled === true || inventorySettingsQ.data?.wmsPackVerify === true
  const reservationMode =
    inventorySettingsQ.data?.reservationMode === 'PARCEL_ONLY' ? 'PARCEL_ONLY' : 'SHELF'
  const parcelOnly = reservationMode === 'PARCEL_ONLY'
  const [tab, setTab] = useState<TabId>('summary')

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
  }, [order, detail, role, packStation, reservationMode, t])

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

  const footerParts = useMemo(
    () => partitionFooterActions(footerActions),
    [footerActions],
  )

  const packageOpenChecked =
    detail?.packageOpen != null
      ? detail.packageOpen
      : order?.packageOpen != null
        ? order.packageOpen
        : packageOpenDefault

  const showPhone = order ? showPhoneCallActions(order.status) : false
  const showLogistics = order ? showLogisticsTab(order.status) : false
  const canEditNotes = order ? notesEditable(order.status) : false
  const showStock = order ? showStockIndicators(order.status) : false

  const activeTab: TabId =
    tab === 'logistics' && !showLogistics ? 'summary' : tab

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
  // Gouvernorat + délégation are mandatory on every editable order (confirming needs them, whatever the carrier).
  const requireDelegation = canEditAddress

  const lines =
    detail?.lines?.map((line, i) => ({
      name: displayProductTitle(line.title, line.variantTitle, t('orders.productLine')),
      variant: line.variantTitle && !isDefaultVariantTitle(line.variantTitle) ? line.variantTitle : null,
      qty: line.quantity,
      unitsHint:
        line.unitsPerItem && line.unitsPerItem > 1
          ? t('qcand.lineHint', {
              items: line.channelQuantity ?? Math.round(line.quantity / line.unitsPerItem),
              variant: line.variantTitle ?? '',
              units: line.quantity,
            })
          : null,
      price: moneyLabel(line.unitPrice, detail.currency),
      discountPct: line.discountPct ?? 0,
      netTotal: moneyLabel(
        lineGross(line) - lineDiscountAmount(line, line.discountPct ?? 0),
        detail.currency,
      ),
      imageUrl: line.imageUrl,
      isBundle: Boolean(line.isBundle),
      bundleComponents: line.bundleComponents ?? [],
      stock: stockLines?.find((l) => l.index === i),
    })) ?? []

  const discountLabelText = translateDiscountLabel(order?.discountLabel, t)
  // Same field as the list: the detail first, then the row; « Sans livreur » only when neither has a livreur
  // (the label used to win as soon as the detail had none, hiding the livreur the list showed).
  const carrierName =
    (detail ? orderCarrierName(detail, '') : '') ||
    (order && order.carrier !== '—' ? carrierDisplay(order.carrier, '') : '') ||
    t('lots.noCarrier')
  const trackingNumber = detail?.trackingNumber || order?.trackingNumber || null

  function copyText(text: string) {
    void navigator.clipboard?.writeText(text).then(() => toast.success(t('orders.copied')))
  }

  const deliveryDay = detail?.deliveryNotBefore ?? null
  const shortages = order?.shortages ?? detail?.shortages ?? null
  const parcelWait = order?.parcelWait ?? detail?.parcelWait ?? null

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="flex w-full flex-col gap-0 overflow-hidden bg-surface-2 p-0 sm:max-w-[480px] dark:text-content"
      >
        {order ? (
          <>
            <ModalHeader
              title={order.customer}
              description={order.date}
              onClose={() => onOpenChange(false)}
            >
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className={cn('font-mono text-badge', dt.secondary)}>#{order.id}</span>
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
                {detailLoading ? <span className="text-body-xs text-content-secondary">…</span> : null}
              </div>
            </ModalHeader>
            <div className="flex flex-wrap items-center gap-2 border-b border-surface-border-subtle px-4 py-2 text-body-md dark:border-surface-border">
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
              {(order.printCount ?? detail?.printCount ?? 0) > 1 ? (
                <span className="rounded-md bg-info-soft px-1.5 py-0.5 text-body-xs text-info-strong">
                  {t('orderDrawer.reprinted', { count: order.printCount ?? detail?.printCount ?? 0 })}
                </span>
              ) : null}
              {parcelOnly && PREPACK_STATUSES.has(order.status) ? (
                <OrderPrepackChip orderId={order.internalId} canBeAvailable={order.status !== 'ready'} />
              ) : null}
            </div>

            {detailLoading && !detail ? <DrawerSkeleton /> : null}

            {!parcelOnly && order.status === 'stock' && (shortages?.length || order.stockHoldReason) ? (
              <div className="border-b border-transparent bg-warning-soft px-4 py-2.5 text-body-sm text-warning-strong">
                {shortages?.length
                  ? t('orderDrawer.waitingFor', {
                      items: shortages
                        .map((s) => t('orderDrawer.shortageItem', { title: s.title, count: s.available }))
                        .join(', '),
                    })
                  : order.stockHoldReason || detail?.stockHoldReason || t('orderDrawer.awaitingStock')}
              </div>
            ) : null}

            {parcelOnly && (order.status === 'parcel' || (parcelWait?.length ?? 0) > 0) ? (
              <div className="border-b border-transparent bg-caution-soft px-4 py-2.5 text-body-sm text-caution-strong">
                {parcelWait?.length
                  ? t('orderDrawer.waitingForParcels', {
                      items: parcelWait
                        .map((w) => t('orderDrawer.parcelWaitItem', { title: w.name, count: w.qty }))
                        .join(', '),
                    })
                  : t('orderDrawer.awaitingParcel')}
              </div>
            ) : null}

            {order.shipmentLastError ? (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-critical-soft px-4 py-2 text-body-xs text-critical-strong">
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

            <div className="flex shrink-0 gap-1 border-b border-surface-border-subtle px-3 pt-2 dark:border-surface-border">
              {(
                [
                  { id: 'summary' as const, label: t('orderDrawer.tab.summary') },
                  ...(showLogistics
                    ? [{ id: 'logistics' as const, label: t('orderDrawer.tab.logistics') }]
                    : []),
                  { id: 'history' as const, label: t('orderDrawer.tab.history') },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTab(tab.id)}
                  className={cn(
                    'rounded-t-lg px-3 py-2 text-button',
                    activeTab === tab.id
                      ? 'bg-fill text-content'
                      : 'text-content-secondary hover:text-content',
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <ModalBody className="flex-1 space-y-5 px-4 py-4 text-button">
              {activeTab === 'summary' ? (
                <>
                  {showPhone ? (
                    <div className="rounded-xl border border-surface-border p-3 dark:border-white/10">
                      <div className="flex items-center gap-1">
                        <a
                          href={`tel:+216${phoneDigits(order.phone)}`}
                          className={cn('text-chart-value hover:underline', dt.nums, dt.primary)}
                        >
                          {order.phone}
                        </a>
                        <IconButton
                          icon={<Copy />}
                          label={t('ordersUi.list.copyPhone')}
                          onClick={() => copyText(phoneDigits(order.phone))}
                        />
                      </div>
                      <div className="mt-2 flex gap-2">
                        <Button asChild size="lg" className="h-9 flex-1">
                          <a href={`tel:+216${phoneDigits(order.phone)}`}>
                            <Phone />
                            {t('orderDrawer.call')}
                          </a>
                        </Button>
                        <Button
                          asChild
                          size="lg"
                          className="h-9 flex-1 border-transparent bg-success-strong text-on-inverse shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_1px_2px_rgba(0,0,0,0.12)] hover:opacity-90"
                        >
                          <a
                            href={`https://wa.me/216${phoneDigits(order.phone)}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <MessageCircle />
                            WhatsApp
                          </a>
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  <Section title={t('orderDrawer.customer')}>
                    <p className="font-medium">{order.customer}</p>
                    {!showPhone && order.phone ? (
                      <p className="flex items-center gap-1">
                        <a
                          href={`tel:+216${phoneDigits(order.phone)}`}
                          className={cn('hover:underline', dt.nums, dt.secondary)}
                        >
                          {order.phone}
                        </a>
                        <IconButton
                          size="icon-sm"
                          icon={<Copy />}
                          label={t('ordersUi.list.copyPhone')}
                          onClick={() => copyText(phoneDigits(order.phone))}
                        />
                      </p>
                    ) : null}
                  </Section>
                  {addressValue ? (
                    <AddressCard
                      key={order.internalId}
                      value={addressValue}
                      requireDelegation={requireDelegation}
                      readOnly={!canEditAddress}
                      onSave={canEditAddress ? onAddressSave : undefined}
                      customerRaw={detail?.customerAddressRaw}
                    />
                  ) : null}
                  {deliveryDay ? (
                    <Section title={t('scheduledDelivery.drawer.title')}>
                      <ScheduledDeliveryCard
                        key={`${order.internalId}:${deliveryDay}`}
                        day={deliveryDay}
                        held={detail?.scheduleHeld === true}
                        recallBeforeShip={detail?.recallBeforeShip !== false}
                        leadDays={shippingSettingsQ.data?.scheduledPrepLeadDays ?? 1}
                        onChange={onDeliveryDateChange}
                      />
                    </Section>
                  ) : null}

                  {carrierName || trackingNumber || detail?.manifest ? (
                    <Section title={t('orderDrawer.shipping')}>
                      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-body-md">
                        <dt className="text-content-secondary">{t('orderDrawer.carrier')}</dt>
                        <dd className="min-w-0 truncate font-medium">{carrierName || '—'}</dd>
                        <dt className="text-content-secondary">{t('orderDrawer.tracking')}</dt>
                        <dd className="flex min-w-0 items-center gap-1">
                          <span className={cn('truncate', dt.nums)}>{trackingNumber || '—'}</span>
                          {trackingNumber ? (
                            <IconButton
                              size="icon-sm"
                              icon={<Copy />}
                              label={t('orderDrawer.copyTracking')}
                              onClick={() => copyText(trackingNumber)}
                            />
                          ) : null}
                        </dd>
                        <dt className="text-content-secondary">{t('orderDrawer.manifest')}</dt>
                        <dd className="min-w-0 truncate">
                          {detail?.manifest
                            ? `#${detail.manifest.code}`
                            : '—'}
                        </dd>
                      </dl>
                    </Section>
                  ) : null}

                  <Section title={t('orderDrawer.products')}>
                    <ul className="space-y-2">
                      {lines.length === 0 ? (
                        <li className="text-content-secondary">—</li>
                      ) : (
                        lines.map((p, i) => {
                          const toneCls =
                            p.stock?.tone === 'green'
                              ? 'bg-success-strong'
                              : p.stock?.tone === 'orange'
                                ? 'bg-warning-strong'
                                : p.stock?.tone === 'red'
                                  ? 'bg-critical-strong'
                                  : 'bg-fill-active'
                          return (
                            <li
                              key={`${p.name}-${i}`}
                              className="flex items-center justify-between gap-2 rounded-lg bg-surface-secondary px-2.5 py-2"
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                {showStock ? (
                                  <span
                                    className={cn('size-2 shrink-0 rounded-full', toneCls)}
                                  />
                                ) : null}
                                <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-fill">
                                  {p.imageUrl ? (
                                    <img
                                      src={p.imageUrl}
                                      alt=""
                                      className="size-full object-cover"
                                    />
                                  ) : (
                                    <span className="text-body-xs text-content-secondary">
                                      {(p.name || '?').slice(0, 2).toUpperCase()}
                                    </span>
                                  )}
                                </span>
                                <span className="min-w-0">
                                  <span className="flex items-center gap-1.5">
                                    <span className="block truncate font-medium">{p.name}</span>
                                    {p.isBundle ? (
                                      <span className="shrink-0 rounded-md bg-caution-soft px-1.5 py-0.5 text-body-xs uppercase tracking-wide text-caution-strong">
                                        {t('packs.badge')}
                                      </span>
                                    ) : null}
                                  </span>
                                  <span className="text-body-sm text-content-secondary">
                                    {p.variant ? `${p.variant} · ` : ''}
                                    {t(p.qty > 1 ? 'offers.units' : 'offers.unit', { count: p.qty })}
                                    {p.discountPct > 0 ? ` ${t('orderDrawer.lineDiscount', { pct: formatPct(p.discountPct) })}` : ''}
                                    {` · ${p.netTotal}`}
                                    {showStock && p.stock?.available != null
                                      ? parcelOnly
                                        ? p.stock.shelfAvailable != null
                                          ? ` · ${t('orderDrawer.stockParcelShelf', {
                                              parcels: p.stock.available,
                                              stock: p.stock.shelfAvailable,
                                            })}`
                                          : ` · ${t('orderDrawer.available', { count: p.stock.available })}`
                                        : ` · ${t('orderDrawer.available', { count: p.stock.available })}`
                                      : showStock && p.stock?.label
                                        ? ` · ${p.stock.label}`
                                        : ''}
                                  </span>
                                  {p.unitsHint ? (
                                    <span className="block text-body-xs text-info-strong">{p.unitsHint}</span>
                                  ) : null}
                                  {p.isBundle && p.bundleComponents.length ? (
                                    <ul className="mt-1 space-y-0.5 text-body-xs text-content-secondary">
                                      {p.bundleComponents.map((c) => (
                                        <li key={c.variantId}>
                                          ×{c.qty * p.qty} {c.title || c.variantId.slice(0, 8)}
                                        </li>
                                      ))}
                                    </ul>
                                  ) : null}
                                </span>
                              </span>
                            </li>
                          )
                        })
                      )}
                    </ul>
                    {order.discount ? (
                      <>
                        <div className="mt-2 flex justify-between text-body-md">
                          <span className="text-content-secondary">{t('orderDrawer.subtotal')}</span>
                          <span className={dt.nums}>{order.subtotal}</span>
                        </div>
                        <div className="mt-1 flex justify-between text-body-md">
                          <span className="text-content-secondary">
                            {discountLabelText ?? t('orderDrawer.discount')}
                          </span>
                          <span className={cn('text-success-strong', dt.nums)}>{order.discount}</span>
                        </div>
                      </>
                    ) : null}
                    <div className="mt-2 flex justify-between text-body-md">
                      <span className="text-content-secondary">{t('orderDrawer.deliveryFee')}</span>
                      <span className={dt.nums}>{order.fee}</span>
                    </div>
                    <div className="mt-1 flex justify-between text-body-md">
                      <span>{t('orderDrawer.total')}</span>
                      <span className={dt.nums}>{order.total}</span>
                    </div>
                  </Section>

                  <div>
                    <label className="mb-1 block text-label-sm font-medium text-content-secondary">
                      {t('orderDrawer.courierNote')}
                      <span className="ms-1 font-normal text-content-secondary">{t('orderDrawer.printed')}</span>
                    </label>
                    <textarea
                      value={drawerNotes}
                      disabled={!canEditNotes}
                      onChange={(e) => onNotesChange(e.target.value)}
                      onBlur={onNotesBlur}
                      rows={2}
                      placeholder={t('orderDrawer.courierNotePh')}
                      className="w-full resize-none rounded-lg border border-surface-border bg-white px-3 py-2 text-body-md outline-none focus:border-surface-border-strong disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-label-sm font-medium text-content-secondary">
                      {t('orderDrawer.internalNote')}
                      <span className="ms-1 font-normal text-content-secondary">{t('orderDrawer.neverPrinted')}</span>
                    </label>
                    <textarea
                      value={drawerInternalNote}
                      disabled={!canEditNotes}
                      onChange={(e) => onInternalNoteChange(e.target.value)}
                      onBlur={onInternalNoteBlur}
                      rows={2}
                      placeholder={t('orderDrawer.internalNotePh')}
                      className="w-full resize-none rounded-lg border border-surface-border bg-white px-3 py-2 text-body-md outline-none focus:border-surface-border-strong disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04]"
                    />
                  </div>
                  <label className="flex items-center justify-between gap-3 text-label">
                    <span className="min-w-0 font-medium text-content">
                      {t('orderDrawer.allowOpening')}
                    </span>
                    <Switch
                      checked={packageOpenChecked}
                      disabled={!canEditNotes}
                      disabledReason={
                        !canEditNotes
                          ? t('orderDrawer.notesLocked')
                          : undefined
                      }
                      onCheckedChange={onPackageOpenChange}
                    />
                  </label>
                </>
              ) : null}

              {activeTab === 'logistics' && showLogistics ? (
                <Section title={t('orderDrawer.tab.logistics')}>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
                    <div>
                      <dt className="text-body-xs uppercase text-content-secondary">{t('orderDrawer.warehouse')}</dt>
                      <dd className="flex flex-wrap items-center gap-2">
                        <span>
                          {detail?.warehouse?.name || order.warehouseName || '—'}
                        </span>
                        {actions.some((a) => a.id === 'change_warehouse') ? (
                          <button
                            type="button"
                            className="text-body-xs text-primary underline-offset-2 hover:underline"
                            onClick={() => {
                              const a = actions.find((x) => x.id === 'change_warehouse')
                              if (a) onAction(a, order.internalId)
                            }}
                          >
                            {t('orderDrawer.change')}
                          </button>
                        ) : null}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-body-xs uppercase text-content-secondary">
                        {t('orderDrawer.carrier')}
                      </dt>
                      <dd>
                        {carrierName || '—'}
                      </dd>
                    </div>
                    {detail?.carrierStatus?.raw ? (
                      <div>
                        <dt className="text-body-xs uppercase text-content-secondary">
                          {t('orderDrawer.carrierStatus')}
                        </dt>
                        <dd>
                          <code className="rounded bg-fill px-1 py-0.5 text-body-xs">
                            {detail.carrierStatus.raw}
                          </code>
                        </dd>
                      </div>
                    ) : null}
                    {detail?.carrierStatus?.stageName ? (
                      <div>
                        <dt className="text-body-xs uppercase text-content-secondary">
                          {t('orderDrawer.matchingStage')}
                        </dt>
                        <dd>
                          {stageLabel({
                            name: detail.carrierStatus.stageName,
                            globalStatus: detail.carrierStatus.stageStatus,
                            nameI18n: detail.carrierStatus.stageNameI18n,
                          })}
                        </dd>
                      </div>
                    ) : null}
                    <div>
                      <dt className="text-body-xs uppercase text-content-secondary">{t('orderDrawer.tracking')}</dt>
                      <dd className={dt.nums}>
                        {detail?.trackingNumber || order.trackingNumber || '—'}
                      </dd>
                    </div>
                    {detail?.lot?.ref || order.lotRef ? (
                      <div>
                        <dt className="text-body-xs uppercase text-content-secondary">{t('orderDrawer.lot')}</dt>
                        <dd>
                          <Link
                            to="/app/orders?stage=ready"
                            className="font-medium text-primary hover:underline"
                          >
                            {detail?.lot?.ref || order.lotRef}
                          </Link>
                        </dd>
                      </div>
                    ) : null}
                    <div>
                      <dt className="text-body-xs uppercase text-content-secondary">{t('orderDrawer.label')}</dt>
                      <dd>
                        {(detail?.printCount ?? order.printCount ?? 0) > 0
                          ? t('orderDrawer.labelPrinted', {
                              count: detail?.printCount ?? order.printCount ?? 0,
                              date: fmtDate(detail?.labelPrintedAt ?? order.labelPrintedAt),
                            })
                          : t('orderDrawer.notPrinted')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-body-xs uppercase text-content-secondary">{t('orderDrawer.manifest')}</dt>
                      <dd>
                        {detail?.manifest
                          ? `#${detail.manifest.code}`
                          : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-body-xs uppercase text-content-secondary">
                        {t('orderDrawer.manifestDate')}
                      </dt>
                      <dd>
                        {detail?.manifest
                          ? fmtDate(detail.manifest.createdAt)
                          : '—'}
                      </dd>
                    </div>
                  </dl>
                  {(detail?.deliveryFee != null ||
                    detail?.returnFee != null ||
                    detail?.relanceFees != null ||
                    detail?.otherFees != null) && (
                    <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-surface-border-subtle pt-3 dark:border-white/10">
                      {(
                        [
                          {
                            label: t('orderDrawer.deliveryFee'),
                            fee: detail?.deliveryFee,
                            source: detail?.deliveryFeeSource,
                          },
                          {
                            label: t('orderDrawer.returnFee'),
                            fee: detail?.returnFee,
                            source: detail?.returnFeeSource,
                          },
                          {
                            label: t('orderDrawer.relanceFee'),
                            fee: detail?.relanceFees,
                            source: detail?.relanceFeesSource,
                          },
                          {
                            label: t('orderDrawer.otherFees'),
                            fee: detail?.otherFees,
                            source: detail?.otherFeesSource,
                          },
                        ] as const
                      )
                        .filter((row) => row.fee != null)
                        .map((row) => (
                          <div key={row.label}>
                            <dt className="text-body-xs uppercase text-content-secondary">
                              {row.label}
                            </dt>
                            <dd className="flex flex-wrap items-center gap-1.5">
                              <span className={dt.nums}>{formatMoney(Number(row.fee))}</span>
                              {row.source ? (
                                <span
                                  className={cn(
                                    'rounded px-1 py-0.5 text-body-xs',
                                    row.source === 'API' || row.source === 'MANUAL'
                                      ? 'bg-success-soft text-success-strong'
                                      : 'bg-warning-soft text-warning-strong',
                                  )}
                                >
                                  {row.source === 'API' || row.source === 'MANUAL'
                                    ? t('orderDrawer.actual')
                                    : t('orderDrawer.estimated')}
                                </span>
                              ) : null}
                            </dd>
                          </div>
                        ))}
                      {detail?.costDiscrepancy ? (
                        <div className="col-span-2 text-body-sm text-warning-strong">
                          {t('orderDrawer.costDiscrepancy')}
                          {detail.costDiscrepancyAmount != null
                            ? ` · ${formatMoney(detail.costDiscrepancyAmount)}`
                            : ''}
                        </div>
                      ) : null}
                    </dl>
                  )}
                  {(order.carrier === 'intigo' || detail?.carrier === 'intigo') ? (
                    <IntigoOrderActions
                      orderId={order.internalId}
                      trackingNumber={detail?.trackingNumber || order.trackingNumber || null}
                      carrierStatusRaw={detail?.carrierStatusRaw ?? null}
                      carrierUpdatedAt={detail?.carrierUpdatedAt ?? null}
                      uiStatus={order.status}
                      districtFallback={detail?.carrierDistrictFallback ?? null}
                      deliveryFee={detail?.deliveryFee ?? null}
                      deliveryAttempts={detail?.deliveryAttempts ?? 0}
                      onDone={onCarrierActionDone}
                    />
                  ) : null}
                  {(detail?.shipmentEvents?.length ?? 0) > 0 ? (
                    <ul className="mt-3 max-h-48 space-y-1.5 overflow-auto rounded-lg border border-surface-border-subtle p-2 text-body-sm dark:border-white/10">
                      {detail!.shipmentEvents!.map((e, i) => {
                        const text = shipmentEventText(e, t)
                        return (
                          <li key={`${e.at}-${i}`} className="flex gap-2">
                            <span className={cn('shrink-0', dt.nums, dt.secondary)}>
                              {fmtDate(e.at)}
                            </span>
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
                  ) : null}
                </Section>
              ) : null}

              {activeTab === 'history' ? (
                <>
                  <Section title={t('orderDrawer.activityLog')}>
                    {order.internalId ? (
                      <ActivityHistoryPanel entityType={ORDER_ACTIVITY_ENTITY} entityId={order.internalId} />
                    ) : (
                      <p className="text-body-sm text-content-secondary">—</p>
                    )}
                  </Section>
                  <Section title={t('orderDrawer.statuses')}>
                    <ul className="max-h-48 space-y-1.5 overflow-auto rounded-lg border border-surface-border-subtle p-2 text-body-sm dark:border-white/10">
                      {(detail?.statusHistory ?? []).length === 0 ? (
                        <li className="text-content-secondary">{t('orderDrawer.noHistory')}</li>
                      ) : (
                        detail!.statusHistory.map((h) => (
                          <li key={h.id}>
                            <span className={cn(dt.nums, dt.secondary)}>
                              {fmtDate(h.createdAt)}
                            </span>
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
                  </Section>
                  <Section title={t('orderDrawer.confirmation')}>
                    <ul className="max-h-40 space-y-1.5 overflow-auto rounded-lg border border-surface-border-subtle p-2 text-body-sm dark:border-white/10">
                      {(detail?.confirmationAttempts ?? []).length === 0 ? (
                        <li className="text-content-secondary">{t('orderDrawer.noAttempts')}</li>
                      ) : (
                        detail!.confirmationAttempts!.map((a) => (
                          <li key={a.id}>
                            <span className={cn(dt.nums, dt.secondary)}>
                              {fmtDate(a.createdAt)}
                            </span>
                            {' · '}
                            <span className="font-medium">
                              {OUTCOME_LABEL_KEYS[a.outcome] ? t(OUTCOME_LABEL_KEYS[a.outcome]!) : a.outcome}
                            </span>
                            <span className="text-content-secondary"> · {a.agentName}</span>
                            {a.reason ? (
                              <span className="text-content-secondary"> — {a.reason}</span>
                            ) : null}
                          </li>
                        ))
                      )}
                    </ul>
                  </Section>
                  <Section title={t('orderDrawer.stockMovements')}>
                    <ul className="max-h-40 space-y-1.5 overflow-auto rounded-lg border border-surface-border-subtle p-2 text-body-sm dark:border-white/10">
                      {(detail?.stockMovements ?? []).length === 0 ? (
                        <li className="text-content-secondary">{t('products.movements.empty')}</li>
                      ) : (
                        detail!.stockMovements!.map((m) => (
                          <li key={m.id}>
                            <span className={cn(dt.nums, dt.secondary)}>
                              {fmtDate(m.createdAt)}
                            </span>
                            {' · '}
                            <span className="font-medium">
                              {movementTypeLabel(t, m.type)}
                            </span>
                            <span>
                              {' '}
                              {m.qty > 0 ? `+${m.qty}` : m.qty}
                            </span>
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
                  </Section>
                </>
              ) : null}
            </ModalBody>

            {footerActions.length > 0 ? (
              <ActionFooter
                narrow
                primary={
                  footerParts.primary
                    ? {
                        id: footerParts.primary.id,
                        label: footerParts.primary.label,
                        disabled: shipBusy,
                        onSelect: () => onAction(footerParts.primary!, order.internalId),
                      }
                    : null
                }
                secondary={
                  footerParts.secondary
                    ? {
                        id: footerParts.secondary.id,
                        label: footerParts.secondary.label,
                        disabled: shipBusy,
                        onSelect: () => onAction(footerParts.secondary!, order.internalId),
                      }
                    : null
                }
                more={footerParts.more.map((a) => ({
                  id: a.id,
                  label: a.label,
                  disabled: shipBusy,
                  destructive: a.destructive,
                  // Si l’action ouvre déjà un dialogue métier (motif…), pas de double confirm.
                  needsConfirm: Boolean(a.destructive && !a.needsDialog),
                  confirmTitle: a.destructive ? a.label : undefined,
                  confirmDescription: a.destructive
                    ? t('orderDrawer.destructiveConfirm')
                    : undefined,
                  confirmLabel: a.destructive ? a.label : undefined,
                  onSelect: () => onAction(a, order.internalId),
                }))}
              />
            ) : null}
          </>
        ) : (
          <div className="flex items-center justify-center p-8 text-content-secondary">
            <X className="me-2 size-4" />
            {t('orderDrawer.loading')}
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
