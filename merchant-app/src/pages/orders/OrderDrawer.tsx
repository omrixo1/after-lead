import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { MessageCircle, Phone, X } from 'lucide-react'

import { DrawerSkeleton } from '@/components/skeletons/page-skeletons'
import type { MembershipRole } from '@/auth/types'
import { dt, type StatusTone } from '@/components/data-table'
import {
  ActionFooter,
  partitionFooterActions,
} from '@/components/ui/action-footer'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { OUTCOME_LABELS } from '@/lib/confirmation-api'
import type { OrderDetail } from '@/lib/orders-api'
import { moneyLabel } from '@/lib/orders-api'
import { formatMoney } from '@/lib/money'
import { displayProductTitle } from '@/lib/variant-display'
import { cn } from '@/lib/utils'
import {
  getOrderActions,
  MANIFEST_STATUS_FR,
  notesEditable,
  showLogisticsTab,
  showPhoneCallActions,
  showStockIndicators,
  type OrderAction,
  type OrderUiStatus,
} from '@/pages/orders/order-actions'
import { OrderStatusPill } from '@/pages/orders/OrderStatusPill'
import { IntigoOrderActions } from '@/pages/orders/IntigoOrderActions'
import { ActivityHistoryPanel } from '@/pages/settings/SettingsActivityPage'
import { appDateLocale } from '@/lib/date-format'
import { useI18n } from '@/lib/i18n'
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
  packageOpen?: boolean | null
  lotId?: string | null
  lotRef?: string | null
}

type StockLine = {
  index: number
  tone?: 'green' | 'orange' | 'red' | string
  available?: number | null
  label?: string | null
}

type TabId = 'summary' | 'logistics' | 'history'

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
}

function phoneDigits(phone: string) {
  return phone.replace(/\D/g, '')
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
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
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
}: Props) {
  const { t } = useI18n()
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
      },
      role,
    )
  }, [order, detail, role])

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

  const locationParts = order
    ? [order.governorate, order.city, order.address].filter(
        (p) => p && p !== '—' && String(p).trim(),
      )
    : []

  const lines =
    detail?.lines?.map((line, i) => ({
      name: displayProductTitle(line.title, line.variantTitle),
      variant:
        line.variantTitle && !/^default(\s*title)?$/i.test(line.variantTitle.trim())
          ? line.variantTitle
          : null,
      qty: line.quantity,
      price: moneyLabel(line.unitPrice, detail.currency),
      imageUrl: line.imageUrl,
      stock: stockLines?.find((l) => l.index === i),
    })) ?? []

  const shortages = order?.shortages ?? detail?.shortages ?? null

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 overflow-hidden bg-white p-0 sm:max-w-[480px] dark:bg-neutral-950 dark:text-neutral-100"
      >
        {order ? (
          <>
            <SheetHeader className="border-b border-neutral-100 pe-12 dark:border-neutral-800">
              <div className="flex flex-wrap items-center gap-2">
                <SheetTitle className="text-[16px]">{order.customer}</SheetTitle>
                <span className={cn('font-mono text-[12px]', dt.secondary)}>
                  #{order.id}
                </span>
                <OrderStatusPill
                  label={statusLabel}
                  tone={tone}
                  icon={order.status === 'paid' ? 'check' : undefined}
                  actions={actions}
                  onAction={(a) => onAction(a, order.internalId)}
                />
                {detailLoading ? (
                  <span className="text-[11px] text-neutral-400">…</span>
                ) : null}
              </div>
              <SheetDescription className="flex flex-wrap items-center gap-2">
                <span>{order.date}</span>
                <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
                  {order.channelName ?? order.source}
                </span>
                {order.boutiqueName ? (
                  <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
                    {order.boutiqueName}
                  </span>
                ) : null}
                {order.externalChangedAt || detail?.externalChangedAt ? (
                  <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                    Modifiée sur la boutique
                  </span>
                ) : null}
                {detail?.probableDuplicate ? (
                  <span className="rounded-md bg-violet-100 px-1.5 py-0.5 text-[11px] font-semibold text-violet-900 dark:bg-violet-950/50 dark:text-violet-200">
                    Doublon probable
                  </span>
                ) : null}
                {(order.printCount ?? detail?.printCount ?? 0) > 1 ? (
                  <span className="rounded-md bg-sky-100 px-1.5 py-0.5 text-[11px] font-semibold text-sky-900 dark:bg-sky-950/50 dark:text-sky-200">
                    Réimprimé ×{order.printCount ?? detail?.printCount}
                  </span>
                ) : null}
              </SheetDescription>
            </SheetHeader>

            {detailLoading && !detail ? <DrawerSkeleton /> : null}

            {order.status === 'stock' && (shortages?.length || order.stockHoldReason) ? (
              <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-[12px] text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100">
                {shortages?.length
                  ? `En attente de : ${shortages
                      .map((s) => `${s.title} (${s.available} dispo)`)
                      .join(', ')}`
                  : order.stockHoldReason || detail?.stockHoldReason || 'En attente de stock'}
              </div>
            ) : null}

            {order.shipmentLastError ? (
              <div className="border-b border-red-100 px-4 py-2 text-[11px] text-red-600 dark:border-red-900/40">
                Erreur sync : {order.shipmentLastError}
              </div>
            ) : null}

            <div className="flex shrink-0 gap-1 border-b border-neutral-100 px-3 pt-2 dark:border-neutral-800">
              {(
                [
                  { id: 'summary' as const, label: 'Résumé' },
                  ...(showLogistics
                    ? [{ id: 'logistics' as const, label: 'Logistique' }]
                    : []),
                  { id: 'history' as const, label: 'Historique' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={cn(
                    'rounded-t-lg px-3 py-2 text-[12px] font-medium',
                    activeTab === t.id
                      ? 'bg-neutral-100 text-neutral-900 dark:bg-white/10 dark:text-white'
                      : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200',
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 text-[13px]">
              {activeTab === 'summary' ? (
                <>
                  {showPhone ? (
                    <div className="rounded-xl border border-neutral-200 p-3 dark:border-white/10">
                      <div className={cn('text-[20px] font-semibold', dt.nums, dt.primary)}>
                        {order.phone}
                      </div>
                      <div className="mt-2 flex gap-2">
                        <Button asChild size="lg" className="h-9 flex-1">
                          <a href={`tel:+216${phoneDigits(order.phone)}`}>
                            <Phone />
                            Appeler
                          </a>
                        </Button>
                        <Button
                          asChild
                          size="lg"
                          className="h-9 flex-1 border-transparent bg-emerald-600 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_1px_2px_rgba(0,0,0,0.12)] hover:bg-emerald-700 hover:shadow-[0_2px_6px_rgba(0,0,0,0.14)] dark:bg-emerald-600 dark:text-white dark:hover:bg-emerald-700"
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
                  ) : order.phone ? (
                    <p className={cn('text-[13px]', dt.nums, dt.secondary)}>
                      {order.phone}
                    </p>
                  ) : null}

                  {locationParts.length > 0 ? (
                    <Section title="Client">
                      <p className="font-medium">{order.customer}</p>
                      {!showPhone && order.phone ? (
                        <p className={cn(dt.nums, dt.secondary)}>{order.phone}</p>
                      ) : null}
                      <p className="text-neutral-600 dark:text-neutral-300">
                        {locationParts.join(' · ')}
                      </p>
                    </Section>
                  ) : null}

                  <Section title="Produits">
                    <ul className="space-y-2">
                      {lines.length === 0 ? (
                        <li className="text-neutral-400">—</li>
                      ) : (
                        lines.map((p, i) => {
                          const toneCls =
                            p.stock?.tone === 'green'
                              ? 'bg-emerald-500'
                              : p.stock?.tone === 'orange'
                                ? 'bg-amber-500'
                                : p.stock?.tone === 'red'
                                  ? 'bg-red-500'
                                  : 'bg-neutral-300'
                          return (
                            <li
                              key={`${p.name}-${i}`}
                              className="flex items-center justify-between gap-2 rounded-lg bg-neutral-50 px-2.5 py-2 dark:bg-white/[0.04]"
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                {showStock ? (
                                  <span
                                    className={cn('size-2 shrink-0 rounded-full', toneCls)}
                                  />
                                ) : null}
                                <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-neutral-200/80 dark:bg-white/10">
                                  {p.imageUrl ? (
                                    <img
                                      src={p.imageUrl}
                                      alt=""
                                      className="size-full object-cover"
                                    />
                                  ) : (
                                    <span className="text-[10px] font-semibold text-neutral-400">
                                      {(p.name || '?').slice(0, 2).toUpperCase()}
                                    </span>
                                  )}
                                </span>
                                <span className="min-w-0">
                                  <span className="block truncate font-medium">{p.name}</span>
                                  <span className="text-[12px] text-neutral-500">
                                    {p.variant ? `${p.variant} · ` : ''}×{p.qty}
                                    {showStock && p.stock?.available != null
                                      ? ` · dispo ${p.stock.available}`
                                      : showStock && p.stock?.label
                                        ? ` · ${p.stock.label}`
                                        : ''}
                                  </span>
                                </span>
                              </span>
                              <span className={cn('font-medium', dt.nums)}>{p.price}</span>
                            </li>
                          )
                        })
                      )}
                    </ul>
                    <div className="mt-2 flex justify-between text-[13px]">
                      <span className="text-neutral-500">Frais de livraison</span>
                      <span className={dt.nums}>{order.fee}</span>
                    </div>
                    <div className="mt-1 flex justify-between text-[14px] font-semibold">
                      <span>Total</span>
                      <span className={dt.nums}>{order.total}</span>
                    </div>
                  </Section>

                  <div>
                    <label className="mb-1 block text-[12px] font-medium text-neutral-600 dark:text-neutral-300">
                      Remarque livreur
                      <span className="ms-1 font-normal text-neutral-400">(imprimée)</span>
                    </label>
                    <textarea
                      value={drawerNotes}
                      disabled={!canEditNotes}
                      onChange={(e) => onNotesChange(e.target.value)}
                      onBlur={onNotesBlur}
                      rows={2}
                      placeholder="ex. appeler avant, après 17h"
                      className="w-full resize-none rounded-lg border border-neutral-200 bg-white px-3 py-2 text-[13px] outline-none focus:border-neutral-400 disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] font-medium text-neutral-600 dark:text-neutral-300">
                      Note interne
                      <span className="ms-1 font-normal text-neutral-400">
                        (jamais imprimée)
                      </span>
                    </label>
                    <textarea
                      value={drawerInternalNote}
                      disabled={!canEditNotes}
                      onChange={(e) => onInternalNoteChange(e.target.value)}
                      onBlur={onInternalNoteBlur}
                      rows={2}
                      placeholder="Visible uniquement en interne"
                      className="w-full resize-none rounded-lg border border-neutral-200 bg-white px-3 py-2 text-[13px] outline-none focus:border-neutral-400 disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04]"
                    />
                  </div>
                  <label className="flex items-center justify-between gap-3 text-[13px]">
                    <span className="min-w-0 font-medium text-neutral-800 dark:text-neutral-100">
                      Autoriser l’ouverture du colis
                    </span>
                    <Switch
                      checked={packageOpenChecked}
                      disabled={!canEditNotes}
                      disabledReason={
                        !canEditNotes
                          ? 'Notes non modifiables à ce statut'
                          : undefined
                      }
                      onCheckedChange={onPackageOpenChange}
                    />
                  </label>
                </>
              ) : null}

              {activeTab === 'logistics' && showLogistics ? (
                <Section title="Logistique">
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
                    <div>
                      <dt className="text-[10px] uppercase text-neutral-400">Entrepôt</dt>
                      <dd className="flex flex-wrap items-center gap-2">
                        <span>
                          {detail?.warehouse?.name || order.warehouseName || '—'}
                        </span>
                        {actions.some((a) => a.id === 'change_warehouse') ? (
                          <button
                            type="button"
                            className="text-[11px] font-medium text-primary underline-offset-2 hover:underline"
                            onClick={() => {
                              const a = actions.find((x) => x.id === 'change_warehouse')
                              if (a) onAction(a, order.internalId)
                            }}
                          >
                            Changer…
                          </button>
                        ) : null}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] uppercase text-neutral-400">
                        Transporteur
                      </dt>
                      <dd>
                        {detail?.carrier ||
                          (order.carrier !== '—' ? order.carrier : null) ||
                          '—'}
                      </dd>
                    </div>
                    {detail?.carrierStatus?.raw ? (
                      <div>
                        <dt className="text-[10px] uppercase text-neutral-400">
                          Statut transporteur
                        </dt>
                        <dd>
                          <code className="rounded bg-neutral-100 px-1 py-0.5 text-[11px] dark:bg-white/10">
                            {detail.carrierStatus.raw}
                          </code>
                        </dd>
                      </div>
                    ) : null}
                    {detail?.carrierStatus?.stageName ? (
                      <div>
                        <dt className="text-[10px] uppercase text-neutral-400">
                          Étape correspondante
                        </dt>
                        <dd>{detail.carrierStatus.stageName}</dd>
                      </div>
                    ) : null}
                    <div>
                      <dt className="text-[10px] uppercase text-neutral-400">Tracking</dt>
                      <dd className={dt.nums}>
                        {detail?.trackingNumber || order.trackingNumber || '—'}
                      </dd>
                    </div>
                    {detail?.lot?.ref || order.lotRef ? (
                      <div>
                        <dt className="text-[10px] uppercase text-neutral-400">Lot</dt>
                        <dd>
                          <Link
                            to={`/app/orders/lots?lot=${encodeURIComponent(detail?.lot?.id || order.lotId || '')}`}
                            className="font-medium text-primary hover:underline"
                          >
                            {detail?.lot?.ref || order.lotRef}
                          </Link>
                        </dd>
                      </div>
                    ) : null}
                    <div>
                      <dt className="text-[10px] uppercase text-neutral-400">Bordereau</dt>
                      <dd>
                        {(detail?.printCount ?? order.printCount ?? 0) > 0
                          ? `${detail?.printCount ?? order.printCount}× · dern. ${fmtDate(detail?.labelPrintedAt ?? order.labelPrintedAt)}`
                          : 'Non imprimé'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] uppercase text-neutral-400">Manifeste</dt>
                      <dd>
                        {detail?.manifest
                          ? `#${detail.manifest.code} · ${MANIFEST_STATUS_FR[detail.manifest.status] ?? detail.manifest.status}`
                          : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] uppercase text-neutral-400">
                        Date manifeste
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
                    <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-neutral-100 pt-3 dark:border-white/10">
                      {(
                        [
                          {
                            label: 'Frais de livraison',
                            fee: detail?.deliveryFee,
                            source: detail?.deliveryFeeSource,
                          },
                          {
                            label: 'Frais de retour',
                            fee: detail?.returnFee,
                            source: detail?.returnFeeSource,
                          },
                          {
                            label: 'Frais de relance',
                            fee: detail?.relanceFees,
                            source: detail?.relanceFeesSource,
                          },
                          {
                            label: 'Autres frais',
                            fee: detail?.otherFees,
                            source: detail?.otherFeesSource,
                          },
                        ] as const
                      )
                        .filter((row) => row.fee != null)
                        .map((row) => (
                          <div key={row.label}>
                            <dt className="text-[10px] uppercase text-neutral-400">
                              {row.label}
                            </dt>
                            <dd className="flex flex-wrap items-center gap-1.5">
                              <span className={dt.nums}>{formatMoney(Number(row.fee))}</span>
                              {row.source ? (
                                <span
                                  className={cn(
                                    'rounded px-1 py-0.5 text-[10px] font-medium',
                                    row.source === 'API' || row.source === 'MANUAL'
                                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200'
                                      : 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-100',
                                  )}
                                >
                                  {row.source === 'API' || row.source === 'MANUAL'
                                    ? 'Réel'
                                    : 'Estimé'}
                                </span>
                              ) : null}
                            </dd>
                          </div>
                        ))}
                      {detail?.costDiscrepancy ? (
                        <div className="col-span-2 text-[12px] text-amber-700 dark:text-amber-300">
                          Écart de coût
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
                      uiStatus={order.status}
                      districtFallback={detail?.carrierDistrictFallback ?? null}
                      deliveryFee={detail?.deliveryFee ?? null}
                      deliveryAttempts={detail?.deliveryAttempts ?? 0}
                      onDone={onCarrierActionDone}
                    />
                  ) : null}
                  {(detail?.shipmentEvents?.length ?? 0) > 0 ? (
                    <ul className="mt-3 max-h-48 space-y-1.5 overflow-auto rounded-lg border border-neutral-100 p-2 text-[12px] dark:border-white/10">
                      {detail!.shipmentEvents!.map((e, i) => (
                        <li key={`${e.at}-${i}`} className="flex gap-2">
                          <span className={cn('shrink-0', dt.nums, dt.secondary)}>
                            {fmtDate(e.at)}
                          </span>
                          <span>
                            <span className="font-medium">{e.label}</span>
                            {e.detail ? (
                              <span className="text-neutral-500"> — {e.detail}</span>
                            ) : null}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </Section>
              ) : null}

              {activeTab === 'history' ? (
                <>
                  <Section title="Journal d’activité">
                    {order.internalId ? (
                      <ActivityHistoryPanel entityType="Order" entityId={order.internalId} />
                    ) : (
                      <p className="text-[12px] text-neutral-400">—</p>
                    )}
                  </Section>
                  <Section title="Statuts">
                    <ul className="max-h-48 space-y-1.5 overflow-auto rounded-lg border border-neutral-100 p-2 text-[12px] dark:border-white/10">
                      {(detail?.statusHistory ?? []).length === 0 ? (
                        <li className="text-neutral-400">Aucun historique</li>
                      ) : (
                        detail!.statusHistory.map((h) => (
                          <li key={h.id}>
                            <span className={cn(dt.nums, dt.secondary)}>
                              {fmtDate(h.createdAt)}
                            </span>
                            {' · '}
                            <span className="font-medium">
                              {h.toStatusLabel || h.toStatus}
                            </span>
                            {h.actorName ? (
                              <span className="text-neutral-500"> · {h.actorName}</span>
                            ) : null}
                            {h.reason ? (
                              <span className="text-neutral-500"> — {h.reason}</span>
                            ) : null}
                          </li>
                        ))
                      )}
                    </ul>
                  </Section>
                  <Section title="Confirmation">
                    <ul className="max-h-40 space-y-1.5 overflow-auto rounded-lg border border-neutral-100 p-2 text-[12px] dark:border-white/10">
                      {(detail?.confirmationAttempts ?? []).length === 0 ? (
                        <li className="text-neutral-400">Aucune tentative</li>
                      ) : (
                        detail!.confirmationAttempts!.map((a) => (
                          <li key={a.id}>
                            <span className={cn(dt.nums, dt.secondary)}>
                              {fmtDate(a.createdAt)}
                            </span>
                            {' · '}
                            <span className="font-medium">
                              {OUTCOME_LABELS[a.outcome] || a.outcome}
                            </span>
                            <span className="text-neutral-500"> · {a.agentName}</span>
                            {a.reason ? (
                              <span className="text-neutral-500"> — {a.reason}</span>
                            ) : null}
                          </li>
                        ))
                      )}
                    </ul>
                  </Section>
                  <Section title="Mouvements de stock">
                    <ul className="max-h-40 space-y-1.5 overflow-auto rounded-lg border border-neutral-100 p-2 text-[12px] dark:border-white/10">
                      {(detail?.stockMovements ?? []).length === 0 ? (
                        <li className="text-neutral-400">{t('products.movements.empty')}</li>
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
                              <span className="text-neutral-500">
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
            </div>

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
                    ? 'Cette action est définitive. Continuer ?'
                    : undefined,
                  confirmLabel: a.destructive ? a.label : undefined,
                  onSelect: () => onAction(a, order.internalId),
                }))}
              />
            ) : null}
          </>
        ) : (
          <div className="flex items-center justify-center p-8 text-neutral-400">
            <X className="me-2 size-4" />
            Chargement…
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
