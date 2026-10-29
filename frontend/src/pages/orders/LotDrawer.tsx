import { Link } from 'react-router-dom'
import {
  CheckCircle2,
  MoreHorizontal,
  Package,
  PackagePlus,
  Printer,
  ScanLine,
  Truck,
  X,
  XCircle,
} from 'lucide-react'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { formatRelativeAgoIso } from '@/lib/relative-ago'
import type { ShipmentLotRow } from '@/lib/shipping-lots-api'
import { cn } from '@/lib/utils'
import { statusMessageKey } from '@/pages/analytics/analytics-format'
import { formatLotCod } from '@/pages/orders/LotGroupHeader'

type Props = {
  lot: ShipmentLotRow
  busy?: boolean
  canAddOrdersManual: boolean
  onClose: () => void
  onPrintBordereaux: () => void
  onPrintLotLabel: () => void
  onAddOrders: () => void
  onCancelLot: () => void
  onAskClose: () => void
  onRemoveOrder: (orderId: string) => void
  onAskCartonRemove: (orderId: string, orderRef: string) => void
}

function orderStatusLabel(
  status: string,
  t: (k: MessageKey, vars?: Record<string, string | number>) => string,
) {
  const key = statusMessageKey(status) as MessageKey
  const label = t(key)
  return label === key ? status : label
}

function timelineLabel(
  action: string,
  t: (k: MessageKey, vars?: Record<string, string | number>) => string,
) {
  const key = `lots.timeline.${action.replace(/\./g, '_')}` as MessageKey
  const translated = t(key)
  return translated === key ? action : translated
}

function TimelineIcon({ action }: { action: string }) {
  const a = action.toLowerCase()
  if (a.includes('cancel')) return <XCircle className="size-3.5 text-red-500" />
  if (a.includes('close') || a.includes('handed') || a.includes('done'))
    return <CheckCircle2 className="size-3.5 text-emerald-500" />
  if (a.includes('attach') || a.includes('create'))
    return <PackagePlus className="size-3.5 text-sky-500" />
  if (a.includes('remove') || a.includes('detach'))
    return <X className="size-3.5 text-amber-600" />
  if (a.includes('print') || a.includes('reprint'))
    return <Printer className="size-3.5 text-neutral-500" />
  if (a.includes('verify')) return <CheckCircle2 className="size-3.5 text-sky-600" />
  return <Package className="size-3.5 text-neutral-400" />
}

export function LotDrawer({
  lot,
  busy,
  canAddOrdersManual,
  onClose,
  onPrintBordereaux,
  onPrintLotLabel,
  onAddOrders,
  onCancelLot,
  onAskClose,
  onRemoveOrder,
  onAskCartonRemove,
}: Props) {
  const { t, locale } = useI18n()
  const carrierName = (lot.carrierName ?? '').trim()
  const carrierLabel = carrierName || t('lots.noCarrier')
  const logoKey = lot.carrierKey || 'internal'
  const showScan =
    (lot.status === 'OPEN' || lot.status === 'CLOSED') && lot.orderCount > 0
  const verified = Boolean(lot.contentsVerifiedAt)
  const createdExact = new Date(lot.createdAt).toLocaleString(
    locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en-GB' : 'fr-TN',
  )

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={onClose}>
      <aside
        className="flex h-full w-full max-w-[480px] flex-col bg-white shadow-xl dark:bg-neutral-950"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={lot.ref}
      >
        <header className="shrink-0 border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h2
                  className="min-w-0 truncate font-mono text-[16px] font-semibold tracking-tight text-neutral-900 dark:text-white"
                  title={lot.ref}
                >
                  {lot.ref}
                </h2>
                <span
                  className={cn(
                    'inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[10px] font-semibold uppercase tracking-wide',
                    lot.status === 'OPEN' &&
                      'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
                    lot.status === 'CLOSED' &&
                      'bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200',
                    lot.status === 'HANDED_OVER' &&
                      'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200',
                    lot.status === 'DONE' &&
                      'bg-neutral-200 text-neutral-700 dark:bg-white/10 dark:text-neutral-300',
                    lot.status === 'CANCELLED' &&
                      'bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-200',
                  )}
                >
                  {t(`lots.status.${lot.status}` as MessageKey)}
                </span>
              </div>
              <p
                className="mt-1.5 min-w-0 text-[12px] leading-5 text-neutral-500 dark:text-neutral-400"
                title={[carrierLabel, lot.warehouseName, lot.createdByName, createdExact]
                  .filter(Boolean)
                  .join(' · ')}
              >
                <span className="inline-flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="inline-flex min-w-0 max-w-[40%] items-center gap-1 truncate">
                    {carrierName && lot.carrierKey ? (
                      <span
                        className={cn(
                          'inline-flex size-4 shrink-0 items-center justify-center overflow-hidden rounded',
                          appLogoBg(logoKey),
                        )}
                      >
                        <img src={appLogoSrc(logoKey)} alt="" className="size-3 object-contain" />
                      </span>
                    ) : (
                      <Truck className="size-3 shrink-0 opacity-60" />
                    )}
                    <span className="truncate">{carrierLabel}</span>
                  </span>
                  <span className="text-neutral-300 dark:text-neutral-600">·</span>
                  <span className="min-w-0 max-w-[30%] truncate">
                    {lot.warehouseName || '—'}
                  </span>
                  <span className="text-neutral-300 dark:text-neutral-600">·</span>
                  <span className="min-w-0 max-w-[25%] truncate">
                    {lot.createdByName || '—'}
                  </span>
                  <span className="text-neutral-300 dark:text-neutral-600">·</span>
                  <span className="shrink-0 tabular-nums">{createdExact}</span>
                </span>
              </p>
            </div>
            <button
              type="button"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-md hover:bg-neutral-100 dark:hover:bg-white/10"
              onClick={onClose}
              aria-label={t('lots.drawerClose')}
            >
              <X className="size-4" />
            </button>
          </div>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-auto p-4 text-[13px]">
          {(lot.flaggedCount ?? 0) > 0 ? (
            <p
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
              role="alert"
            >
              {t('lots.flaggedAlert', { n: lot.flaggedCount! })}
            </p>
          ) : null}
          {lot.labelNeedsReprintAt ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100">
              {t('lots.reprintNeeded')}{' '}
              <button type="button" className="font-medium underline" onClick={onPrintLotLabel}>
                {t('lots.reprintNow')}
              </button>
            </p>
          ) : null}

          <div className="grid grid-cols-2 gap-2">
            <SummaryCard label={t('lots.col.parcels')} value={String(lot.orderCount)} />
            <SummaryCard
              label={t('lots.cartons')}
              value={String(Math.max(1, lot.boxCount || 1))}
            />
            <SummaryCard
              label={t('lots.col.cod')}
              value={formatLotCod(lot.totalCod ?? 0, locale)}
            />
            <SummaryCard
              label={t('lots.verified')}
              value={
                verified
                  ? `${t('lots.verifiedYes')} · ${new Date(lot.contentsVerifiedAt!).toLocaleString(
                      locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en-GB' : 'fr-TN',
                    )}`
                  : t('lots.verifiedNo')
              }
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {showScan ? (
              <Link
                to={`/app/orders?status=ready&scanAction=pickup&lotId=${encodeURIComponent(lot.id)}`}
                className="inline-flex h-9 min-w-0 flex-1 basis-[140px] items-center justify-center gap-1.5 rounded-lg bg-neutral-900 px-3 text-[12px] font-medium text-white dark:bg-white dark:text-neutral-900"
              >
                <ScanLine className="size-3.5 shrink-0" />
                <span className="truncate">{t('lots.scanPickup')}</span>
              </Link>
            ) : null}
            <button
              type="button"
              disabled={busy}
              className="inline-flex h-9 min-w-0 flex-1 basis-[110px] items-center justify-center gap-1.5 rounded-lg border border-neutral-200 px-3 text-[12px] font-medium dark:border-neutral-700"
              onClick={onPrintBordereaux}
            >
              <Printer className="size-3.5 shrink-0" />
              <span className="truncate">{t('lots.printBordereaux')}</span>
            </button>
            <button
              type="button"
              disabled={busy}
              className="inline-flex h-9 min-w-0 flex-1 basis-[110px] items-center justify-center gap-1.5 rounded-lg border border-neutral-200 px-3 text-[12px] font-medium dark:border-neutral-700"
              onClick={onPrintLotLabel}
            >
              <Package className="size-3.5 shrink-0" />
              <span className="truncate">{t('lots.printLotLabel')}</span>
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger
                disabled={busy}
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-700"
                aria-label={t('orders.actionsCol')}
              >
                <MoreHorizontal className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {lot.status === 'OPEN' && canAddOrdersManual ? (
                  <DropdownMenuItem onSelect={onAddOrders}>{t('lots.addOrders')}</DropdownMenuItem>
                ) : null}
                {lot.status === 'OPEN' ? (
                  <DropdownMenuItem onSelect={onAskClose}>{t('lots.close')}</DropdownMenuItem>
                ) : null}
                {lot.status === 'OPEN' || lot.status === 'CLOSED' ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-red-600 focus:text-red-600"
                      onSelect={onCancelLot}
                    >
                      {t('lots.cancel')}
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <section>
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
              {t('lots.orders')}
            </h3>
            {(lot.orders ?? []).length === 0 ? (
              <p className="rounded-lg border border-dashed border-neutral-200 px-3 py-6 text-center text-[12px] text-neutral-500 dark:border-neutral-800">
                {t('lots.noOrders')}
              </p>
            ) : (
              <ul className="divide-y divide-neutral-100 overflow-hidden rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                {(lot.orders ?? []).map((o) => {
                  const flagged = Boolean(o.lotRemovalRequiredAt)
                  const ref = o.ref || o.id.slice(0, 8)
                  const statusLabel = orderStatusLabel(o.status, t)
                  return (
                    <li key={o.id} className="min-w-0 px-3 py-2.5">
                      <div className="flex min-w-0 items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px]">
                            <Link
                              to={`/app/orders?order=${encodeURIComponent(o.id)}`}
                              className="shrink-0 font-medium text-primary hover:underline"
                              title={ref}
                            >
                              {ref}
                            </Link>
                            <span
                              className="min-w-0 truncate text-neutral-800 dark:text-neutral-100"
                              title={o.customerName}
                            >
                              {o.customerName}
                            </span>
                            <span className="text-neutral-300 dark:text-neutral-600">·</span>
                            <span
                              className="min-w-0 truncate text-neutral-500"
                              title={o.shippingGov || '—'}
                            >
                              {o.shippingGov || '—'}
                            </span>
                          </div>
                          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5">
                            <span className="inline-flex max-w-full truncate rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-700 dark:bg-white/10 dark:text-neutral-200">
                              {statusLabel}
                            </span>
                            {flagged ? (
                              <span className="inline-flex rounded-md bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-800 dark:bg-red-950/40 dark:text-red-200">
                                {t('lots.badge.removal', { n: 1 })}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <span className="tabular-nums text-[12px] font-medium text-neutral-800 dark:text-neutral-100">
                            {formatLotCod(o.total, locale, o.currency)}
                          </span>
                          {flagged ? (
                            <button
                              type="button"
                              className="text-[11px] font-medium text-red-700 hover:underline"
                              onClick={() => onAskCartonRemove(o.id, ref)}
                            >
                              {t('lots.removeFromCarton')}
                            </button>
                          ) : lot.status === 'OPEN' ? (
                            <button
                              type="button"
                              className="text-[11px] text-red-600 hover:underline"
                              onClick={() => onRemoveOrder(o.id)}
                            >
                              {t('lots.removeOrder')}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          {(lot.timeline?.length ?? 0) > 0 ? (
            <section>
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                {t('lots.timelineTitle')}
              </h3>
              <ol className="space-y-3 border-s border-neutral-200 ps-3 dark:border-neutral-800">
                {lot.timeline!.map((ev, i) => {
                  const sansScan =
                    ev.metadata &&
                    (ev.metadata.sansScan === true || ev.metadata.manual === true)
                  const exact = new Date(ev.at).toLocaleString(
                    locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en-GB' : 'fr-TN',
                  )
                  const relative = formatRelativeAgoIso(ev.at, locale)
                  return (
                    <li key={`${ev.action}-${ev.at}-${i}`} className="relative min-w-0 ps-1">
                      <span className="absolute -start-[21px] top-0.5 inline-flex size-5 items-center justify-center rounded-full bg-white dark:bg-neutral-950">
                        <TimelineIcon action={ev.action} />
                      </span>
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span className="min-w-0 truncate font-medium text-neutral-900 dark:text-neutral-100">
                          {timelineLabel(ev.action, t)}
                        </span>
                        {sansScan ? (
                          <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                            {t('lots.timeline.sansScan')}
                          </span>
                        ) : null}
                      </div>
                      <div
                        className="mt-0.5 truncate text-[12px] text-neutral-500"
                        title={exact}
                      >
                        {relative}
                        {ev.actorUserId ? (
                          <span className="ms-1.5 font-mono text-[11px]" title={ev.actorUserId}>
                            · {ev.actorUserId.slice(0, 8)}
                          </span>
                        ) : null}
                      </div>
                    </li>
                  )
                })}
              </ol>
            </section>
          ) : null}
        </div>
      </aside>
    </div>
  )
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/60">
      <div className="truncate text-[11px] font-medium uppercase tracking-wide text-neutral-500">
        {label}
      </div>
      <div className="mt-0.5 truncate text-[14px] font-semibold tabular-nums text-neutral-900 dark:text-white" title={value}>
        {value}
      </div>
    </div>
  )
}
