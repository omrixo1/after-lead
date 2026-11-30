import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { formatMoney, shortScanRaw } from '@afterlead/shared'
import { Camera, Copy, ExternalLink, Package, ScanLine, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { QrCameraPane } from '@/components/scan/QrCameraPane'
import { ScanModalErrorBoundary } from '@/components/scan/ScanModalErrorBoundary'
import { useScanWedge } from '@/components/scan/useScanWedge'
import { useAuth } from '@/auth/auth-context'
import { Button, ButtonKbd } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { localizeStoredReason } from '@/lib/movement-reasons'
import {
  lookupOrder,
  type OrderLookupGuidance,
  type OrderLookupOrder,
  type OrderLookupResult,
} from '@/lib/orders-api'
import { resolveScan } from '@/lib/scan-api'
import { getShipmentLot, type ShipmentLotRow } from '@/lib/shipping-lots-api'
import { scanBeep } from '@/lib/scan-sounds'
import { cn } from '@/lib/utils'
import { appDateLocale } from '@/lib/date-format'
import { orderCarrierName } from '@/lib/carrier-label'
import { OUTCOME_LABEL_KEYS } from '@/lib/confirmation-api'
import { apiMessageText, guidanceText } from '@/lib/api-text'
import { getAppLocale, useI18n, type MessageKey } from '@/lib/i18n'
import { governorateLabel } from '@/lib/governorate-labels'
import { shipmentEventText } from '@/lib/shipment-events'
import { workflowStatusKey } from '@/lib/stage-label'

type SessionEntry = {
  id: string
  at: number
  code: string
  ok: boolean
  title: string
  orderId?: string
  lotId?: string
  result?: OrderLookupResult
  lot?: ShipmentLotRow
}

function looksLikeLotScan(raw: string) {
  const s = raw.trim()
  return (
    s.startsWith('l_') ||
    /\/s\/l_/i.test(s) ||
    /^LOT-\d{6}-\d+/i.test(s)
  )
}

function money(total?: number, currency?: string) {
  if (total == null) return '—'
  return formatMoney(Number(total), currency || 'TND')
}

function fmtDate(iso?: string | null) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString(appDateLocale(getAppLocale()), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function guidanceClass(tone: OrderLookupGuidance['tone']) {
  switch (tone) {
    case 'danger':
      return 'border-red-600 bg-red-600 text-white'
    case 'warning':
      return 'border-amber-500 bg-amber-50 text-amber-950 dark:bg-amber-950/40 dark:text-amber-100'
    case 'success':
      return 'border-emerald-600 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-100'
    case 'info':
      return 'border-sky-500 bg-sky-50 text-sky-950 dark:bg-sky-950/40 dark:text-sky-100'
    default:
      return 'border-neutral-300 bg-neutral-50 text-neutral-800 dark:border-white/15 dark:bg-white/[0.04] dark:text-neutral-200'
  }
}

function statusText(status: string, t: (key: MessageKey) => string): string {
  const key = workflowStatusKey(status)
  return key ? t(key) : status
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

function Kv({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] uppercase tracking-wide text-neutral-400">{label}</dt>
      <dd className="truncate text-[13px] text-neutral-900 dark:text-neutral-100">{value || '—'}</dd>
    </div>
  )
}

function LotSheet({
  lot,
  onOpen,
}: {
  lot: ShipmentLotRow
  onOpen: () => void
}) {
  const { t } = useI18n()
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-sky-500 bg-sky-50 px-3 py-3 text-sky-950 dark:bg-sky-950/40 dark:text-sky-100">
        <p className="flex items-center gap-2 text-[15px] font-semibold leading-snug">
          <Package className="size-4" />
          {t('scanUi.lookup.lotTitle', { ref: lot.ref })}
        </p>
        <p className="mt-1 text-[12px] opacity-90">
          {lot.carrierName || '—'} · {lot.warehouseName || '—'} · {t(`lots.status.${lot.status}` as MessageKey)}
        </p>
      </div>
      <Section title={t('scanUi.lookup.contents')}>
        <dl className="grid grid-cols-2 gap-2">
          <Kv
            label={t('scanUi.lookup.parcels')}
            value={
              lot.capacity == null || lot.capacity <= 0
                ? `${lot.orderCount}`
                : `${lot.orderCount}/${lot.capacity}`
            }
          />
          <Kv
            label="COD"
            value={
              lot.totalCod != null
                ? formatMoney(lot.totalCod)
                : '—'
            }
          />
          <Kv label={t('scanUi.lookup.boxes')} value={String(lot.boxCount)} />
          <Kv
            label={t('scanUi.lookup.created')}
            value={fmtDate(lot.createdAt)}
          />
        </dl>
        <ul className="mt-2 max-h-48 divide-y divide-neutral-100 overflow-auto rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
          {(lot.orders ?? []).map((o) => (
            <li key={o.id} className="flex justify-between px-2.5 py-1.5 text-[12px]">
              <span className="font-medium">{o.ref || o.id.slice(0, 8)}</span>
              <span className="text-neutral-500">{statusText(o.status, t)}</span>
            </li>
          ))}
        </ul>
      </Section>
      <Button type="button" onClick={onOpen} className="w-full">
        <ExternalLink />
        {t('scanUi.lookup.openLot')}
      </Button>
    </div>
  )
}

function OrderSheet({
  order,
  guidance,
  onOpen,
  onCopy,
}: {
  order: OrderLookupOrder
  guidance: OrderLookupGuidance
  onOpen: () => void
  onCopy: () => void
}) {
  const { locale, t } = useI18n()
  const ref = order.externalNumber || order.id.slice(0, 10)
  const banner = guidanceText(guidance, locale, t)

  return (
    <div className="space-y-4">
      <div className={cn('rounded-xl border px-3 py-3', guidanceClass(guidance.tone))}>
        <p className="text-[15px] font-semibold leading-snug">{banner.title}</p>
        {banner.detail ? (
          <p className="mt-1 text-[12px] opacity-90">{banner.detail}</p>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={onOpen}>
          <ExternalLink />
          {t('scanUi.lookup.openOrder')}
        </Button>
        <Button type="button" variant="secondary" onClick={onCopy}>
          <Copy />
          {t('scanUi.lookup.copyRef')}
        </Button>
      </div>

      <Section title={t('scanUi.lookup.order')}>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">
          <Kv label={t('scanUi.col.ref')} value={<span className="font-mono">{ref}</span>} />
          <Kv
            label={t('scanUi.lookup.source')}
            value={order.connection?.name || order.source || '—'}
          />
          <Kv label={t('scanUi.lookup.orderCreated')} value={fmtDate(order.createdAt)} />
          <Kv label={t('scanUi.col.total')} value={money(order.total, order.currency)} />
          <Kv label="COD" value={t('scanUi.lookup.yes')} />
          <Kv label={t('scanUi.lookup.payment')} value={t('scanUi.lookup.codOnDelivery')} />
        </dl>
      </Section>

      <Section title={t('scanUi.lookup.customer')}>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
          <Kv label={t('scanUi.lookup.name')} value={order.customerName} />
          <Kv label={t('scanUi.lookup.phone')} value={order.phone} />
          <Kv label={t('scanUi.col.governorate')} value={governorateLabel(order.governorate, locale)} />
          <Kv label={t('scanUi.lookup.city')} value={order.city} />
          <div className="col-span-2">
            <Kv label={t('scanUi.lookup.address')} value={order.address} />
          </div>
          <div className="col-span-2">
            <Kv label={t('scanUi.lookup.deliveryNote')} value={order.deliveryNote} />
          </div>
          <Kv
            label={t('scanUi.lookup.packageOpen')}
            value={
              order.packageOpen == null ? '—' : order.packageOpen ? t('scanUi.lookup.allowed') : t('scanUi.lookup.no')
            }
          />
        </dl>
      </Section>

      <Section title={t('scanUi.col.products')}>
        <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-100 dark:divide-white/10 dark:border-white/10">
          {(order.lines ?? []).length === 0 ? (
            <li className="px-3 py-2 text-[12px] text-neutral-400">{t('scanUi.lookup.noProducts')}</li>
          ) : (
            order.lines.map((l, i) => (
              <li key={`${l.sku ?? l.title}-${i}`} className="flex items-center gap-3 px-3 py-2">
                {l.imageUrl ? (
                  <img
                    src={l.imageUrl}
                    alt=""
                    className="size-10 shrink-0 rounded-md object-cover"
                  />
                ) : (
                  <div className="size-10 shrink-0 rounded-md bg-neutral-100 dark:bg-white/10" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium">{l.title}</p>
                  {l.variantTitle ? (
                    <p className="truncate text-[11px] text-neutral-500">{l.variantTitle}</p>
                  ) : null}
                </div>
                <div className="shrink-0 text-end text-[12px]">
                  <p>×{l.quantity}</p>
                  <p className="text-neutral-500">{money(l.unitPrice, order.currency)}</p>
                </div>
              </li>
            ))
          )}
        </ul>
      </Section>

      <Section title={t('scanUi.lookup.logistics')}>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
          <Kv label={t('scanUi.lookup.warehouse')} value={order.warehouse?.name} />
          <Kv label={t('scanUi.lookup.carrier')} value={orderCarrierName(order, t('lots.noCarrier'))} />
          <Kv label={t('scanUi.lookup.tracking')} value={order.trackingNumber} />
          <Kv
            label={t('scanUi.lookup.label')}
            value={
              order.printCount
                ? t('scanUi.lookup.printedTimes', { count: order.printCount, date: fmtDate(order.labelPrintedAt) })
                : t('scanUi.lookup.notPrinted')
            }
          />
          <Kv
            label={t('scanUi.lookup.manifest')}
            value={
              order.manifest
                ? `#${order.manifest.code} · ${order.manifest.status}`
                : '—'
            }
          />
          <Kv
            label={t('scanUi.lookup.manifestDate')}
            value={order.manifest ? fmtDate(order.manifest.createdAt) : '—'}
          />
          <Kv label={t('scanUi.lookup.courier')} value={order.manifest?.courierLabel} />
        </dl>
        {(order.shipmentEvents?.length ?? 0) > 0 ? (
          <ul className="mt-2 max-h-36 space-y-1.5 overflow-auto rounded-lg border border-neutral-100 p-2 text-[12px] dark:border-white/10">
            {order.shipmentEvents!.map((e, i) => {
              const text = shipmentEventText(e, t)
              return (
                <li key={`${e.at}-${i}`} className="flex gap-2">
                  <span className="shrink-0 tabular-nums text-neutral-400">{fmtDate(e.at)}</span>
                  <span>
                    <span className="font-medium">{text.label}</span>
                    {text.detail ? (
                      <span className="text-neutral-500"> — {text.detail}</span>
                    ) : null}
                  </span>
                </li>
              )
            })}
          </ul>
        ) : null}
      </Section>

      <Section title={t('scanUi.lookup.history')}>
        <ul className="max-h-40 space-y-1.5 overflow-auto rounded-lg border border-neutral-100 p-2 text-[12px] dark:border-white/10">
          {(order.statusHistory ?? []).length === 0 ? (
            <li className="text-neutral-400">{t('scanUi.lookup.noStatus')}</li>
          ) : (
            order.statusHistory.map((h) => (
              <li key={h.id}>
                <span className="tabular-nums text-neutral-400">{fmtDate(h.createdAt)}</span>
                {' · '}
                <span className="font-medium">
                  {workflowStatusKey(h.toStatus) ? statusText(h.toStatus, t) : h.toStatusLabel || h.toStatus}
                </span>
                {h.actorName ? (
                  <span className="text-neutral-500"> · {h.actorName}</span>
                ) : null}
                {h.reason ? (
                  <span className="text-neutral-500"> — {localizeStoredReason(h, t)}</span>
                ) : null}
              </li>
            ))
          )}
        </ul>
        {(order.confirmationAttempts?.length ?? 0) > 0 ? (
          <div className="mt-2">
            <p className="mb-1 text-[11px] font-medium text-neutral-500">
              {t('scanUi.lookup.confirmationAttempts')}
            </p>
            <ul className="max-h-28 space-y-1 overflow-auto rounded-lg border border-neutral-100 p-2 text-[12px] dark:border-white/10">
              {order.confirmationAttempts!.map((a) => (
                <li key={a.id}>
                  <span className="tabular-nums text-neutral-400">{fmtDate(a.createdAt)}</span>
                  {' · '}
                  <span className="font-medium">{OUTCOME_LABEL_KEYS[a.outcome] ? t(OUTCOME_LABEL_KEYS[a.outcome]!) : a.outcome}</span>
                  <span className="text-neutral-500"> · {a.agentName}</span>
                  {a.reason ? (
                    <span className="text-neutral-500"> — {a.reason}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {(order.stockMovements?.length ?? 0) > 0 ? (
          <div className="mt-2">
            <p className="mb-1 text-[11px] font-medium text-neutral-500">
              {t('scanUi.lookup.stockMovements')}
            </p>
            <ul className="max-h-28 space-y-1 overflow-auto rounded-lg border border-neutral-100 p-2 text-[12px] dark:border-white/10">
              {order.stockMovements!.map((m) => (
                <li key={m.id}>
                  <span className="tabular-nums text-neutral-400">{fmtDate(m.createdAt)}</span>
                  {' · '}
                  <span className="font-medium">{m.type}</span>
                  <span> {m.qty > 0 ? `+${m.qty}` : m.qty}</span>
                  {m.variant?.title || m.variant?.sku ? (
                    <span className="text-neutral-500">
                      {' '}
                      · {m.variant.title || m.variant.sku}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Section>

      <Section title={t('scanUi.lookup.notes')}>
        <dl className="grid gap-2">
          <Kv label={t('scanUi.lookup.courierNote')} value={order.deliveryNote} />
          <Kv label={t('scanUi.lookup.internalNote')} value={order.internalNote} />
        </dl>
      </Section>
    </div>
  )
}

export function GlobalScanner() {
  const { token } = useAuth()
  const { t } = useI18n()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [camera, setCamera] = useState(false)
  const [value, setValue] = useState('')
  const [flash, setFlash] = useState<'ok' | 'warn' | 'err' | null>(null)
  const [flashSeq, setFlashSeq] = useState(0)
  const sessionRef = useRef<SessionEntry[]>([])
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [session, setSession] = useState<SessionEntry[]>([])
  sessionRef.current = session
  const [current, setCurrent] = useState<OrderLookupResult | null>(null)
  const [currentLot, setCurrentLot] = useState<ShipmentLotRow | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const submitRef = useRef<(raw?: string) => void>(() => undefined)

  const submit = useCallback(
    async (rawIn?: string) => {
      const raw = (rawIn ?? value).trim()
      if (!raw || !token || busy) return
      setBusy(true)
      setValue('')
      try {
        if (looksLikeLotScan(raw)) {
          const resolved = await resolveScan(token, { raw, context: 'default' })
          if (resolved.kind === 'lot' && resolved.lotId) {
            const lot = await getShipmentLot(token, resolved.lotId)
            scanBeep('ok')
            setFlashSeq((n) => n + 1)
            setFlash('ok')
            setCurrent(null)
            setCurrentLot(lot)
            setSession((prev) =>
              [
                {
                  id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                  at: Date.now(),
                  code: raw,
                  ok: true,
                  title: lot.ref,
                  lotId: lot.id,
                  lot,
                },
                ...prev,
              ].slice(0, 40),
            )
            return
          }
        }

        const res = await lookupOrder(token, raw)
        const ok = res.kind === 'found'
        const duplicate = ok && sessionRef.current.some((e) => e.code === raw)
        scanBeep(ok ? 'ok' : 'err')
        setFlashSeq((n) => n + 1)
        setFlash(ok ? (duplicate ? 'warn' : 'ok') : 'err')
        setCurrentLot(null)
        setCurrent(res)
        const title =
          res.kind === 'found'
            ? res.order.externalNumber ||
              res.order.customerName ||
              guidanceText(res.guidance, getAppLocale(), t).title
            : apiMessageText(res, getAppLocale(), t)
        setSession((prev) =>
          [
            {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              at: Date.now(),
              code: raw,
              ok,
              title,
              orderId: res.kind === 'found' ? res.order.id : undefined,
              result: res,
            },
            ...prev,
          ].slice(0, 40),
        )
      } catch (e) {
        scanBeep('err')
        setFlashSeq((n) => n + 1)
        setFlash('err')
        const fail: OrderLookupResult = {
          kind: 'not_found',
          code: raw,
          message: e instanceof Error ? e.message : t('scanUi.lookup.notRecognized'),
        }
        setCurrentLot(null)
        setCurrent(fail)
        setSession((prev) =>
          [
            {
              id: `${Date.now()}`,
              at: Date.now(),
              code: raw,
              ok: false,
              title: fail.message,
              result: fail,
            },
            ...prev,
          ].slice(0, 40),
        )
      } finally {
        setBusy(false)
        setTimeout(() => inputRef.current?.focus(), 30)
        setTimeout(() => setFlash(null), 600)
      }
    },
    [busy, token, value, t],
  )

  submitRef.current = submit

  useScanWedge({
    enabled: open && !camera,
    onScan: (raw) => {
      void submitRef.current(raw)
    },
  })

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        setOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    function onLookup(e: Event) {
      const detail = (e as CustomEvent<{ code?: string }>).detail
      setOpen(true)
      setCamera(false)
      if (detail?.code?.trim()) {
        setTimeout(() => void submitRef.current(detail.code!.trim()), 80)
      }
    }
    window.addEventListener('erp:open-package-lookup', onLookup)
    return () => window.removeEventListener('erp:open-package-lookup', onLookup)
  }, [])

  useEffect(() => {
    if (open && !camera) {
      setTimeout(() => inputRef.current?.focus(), 50)
    }
  }, [open, camera])

  function close() {
    setOpen(false)
    setCamera(false)
  }

  function openOrder(orderId: string) {
    close()
    navigate(`/app/orders?order=${encodeURIComponent(orderId)}`)
  }

  function openLot(lotId: string) {
    close()
    navigate(`/app/orders/lots?lot=${encodeURIComponent(lotId)}`)
  }

  async function copyRef(order: OrderLookupOrder) {
    const ref = (order.externalNumber || order.id).replace(/^#+/, '')
    try {
      await navigator.clipboard.writeText(ref)
      setCopied(true)
      setTimeout(() => setCopied(false), 1200)
    } catch {
      /* ignore */
    }
  }

  const historyCompact = session.slice(current || currentLot ? 1 : 0)

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        onClick={() => setOpen(true)}
        title={t('scanUi.lookup.buttonTitle')}
      >
        <ScanLine />
        {t('scanUi.lookup.button')}
        <ButtonKbd>⌘B</ButtonKbd>
      </Button>

      <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
          <DialogContent
            overlayClassName="z-[80] bg-black/40"
            onOpenAutoFocus={(e) => {
              e.preventDefault()
              inputRef.current?.focus()
            }}
            className={cn(
              'z-[80] max-h-[92vh] max-w-xl border-surface-border bg-surface-2 shadow-2xl',
              flash === 'ok' && 'ring-4 ring-emerald-400',
              flash === 'err' && 'ring-4 ring-red-500',
            )}
          >
            <ScanModalErrorBoundary
              rows={session.map((l) => ({ id: l.id, raw: l.code, message: l.title }))}
              onRetry={() => setCamera(false)}
            >
              <div className="flex shrink-0 items-center justify-between border-b border-neutral-100 px-4 py-3 dark:border-white/10">
                <div>
                  <DialogTitle className="text-[14px] font-semibold tracking-normal">{t('orders.lookupTitle')}</DialogTitle>
                  <DialogDescription className="text-[11px] text-neutral-500">{t('orders.lookupHint')}</DialogDescription>
                </div>
                <button
                  type="button"
                  onClick={close}
                  aria-label={t('common.close')}
                  className="rounded-md p-1 hover:bg-neutral-100 dark:hover:bg-white/10"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
                <div
                  key={flashSeq}
                  className={cn(
                    'space-y-3 rounded-xl',
                    flash === 'ok' && 'motion-flash-ok',
                    flash === 'warn' && 'motion-flash-warn',
                    flash === 'err' && 'motion-flash-err',
                  )}
                >
                <input
                  ref={inputRef}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void submit()
                    }
                  }}
                  placeholder={t('scanUi.lookup.placeholder')}
                  aria-label={t('orders.lookupTitle')}
                  className="h-11 w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 text-[15px] outline-none focus:border-neutral-400 dark:border-white/10 dark:bg-white/[0.04]"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                />

                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" variant="secondary" size="sm" onClick={() => setCamera((v) => !v)}>
                    <Camera />
                    {camera ? t('scanUi.lookup.closeCamera') : t('scanUi.camera')}
                  </Button>
                  <Button
                    type="button"
                    disabled={busy || !value.trim()}
                    onClick={() => void submit()}
                    className="ms-auto"
                  >
                    {t('scanUi.identify')}
                  </Button>
                  {copied ? (
                    <span className="text-[11px] text-emerald-600">{t('scanUi.lookup.refCopied')}</span>
                  ) : null}
                </div>

                <QrCameraPane
                  active={camera && open}
                  elementId="al-global-lookup-qr"
                  onDecode={(decoded) => {
                    void submitRef.current(decoded)
                  }}
                  className="overflow-hidden rounded-xl bg-black"
                />
                </div>

                {current?.kind === 'not_found' && !currentLot ? (
                  <div
                    key={`err-${flashSeq}`}
                    className="motion-shake rounded-xl border border-red-200 bg-red-50 px-3 py-3 dark:border-red-900/50 dark:bg-red-950/30"
                  >
                    <p className="text-[14px] font-semibold text-red-800 dark:text-red-200">
                      {apiMessageText(current, getAppLocale(), t, t('scanUi.lookup.notRecognized'))}
                    </p>
                    <p className="mt-1 truncate font-mono text-[11px] text-neutral-500" dir="ltr">
                      {shortScanRaw(current.code)}
                    </p>
                  </div>
                ) : null}

                {currentLot ? (
                  <LotSheet lot={currentLot} onOpen={() => openLot(currentLot.id)} />
                ) : null}

                {current?.kind === 'found' && current.labelStale ? (
                  <div
                    key={`stale-${flashSeq}`}
                    role="status"
                    className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[13px] font-semibold text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200"
                  >
                    {t('scanUi.lookup.labelStale')}
                  </div>
                ) : null}

                {current?.kind === 'found' ? (
                  <OrderSheet
                    order={current.order}
                    guidance={current.guidance}
                    onOpen={() => openOrder(current.order.id)}
                    onCopy={() => void copyRef(current.order)}
                  />
                ) : null}

                {historyCompact.length > 0 ? (
                  <div className="rounded-xl border border-neutral-100 dark:border-white/10">
                    <div className="flex items-center justify-between border-b border-neutral-100 px-3 py-1.5 text-[11px] text-neutral-500 dark:border-white/10">
                      <span>{t('scanUi.lookup.sessionScans')}</span>
                      <span className="tabular-nums">
                        {t('scanUi.lookup.scanCount', { count: session.length })}
                      </span>
                    </div>
                    <ul className="max-h-36 overflow-auto text-[12px]">
                      {historyCompact.map((l) => (
                        <li key={l.id}>
                          <button
                            type="button"
                            onClick={() => {
                              if (l.lot) {
                                setCurrent(null)
                                setCurrentLot(l.lot)
                              } else if (l.result) {
                                setCurrentLot(null)
                                setCurrent(l.result)
                              }
                            }}
                            className={cn(
                              'flex w-full items-center gap-2 border-b border-neutral-50 px-3 py-1.5 text-start last:border-0 hover:bg-neutral-50 dark:border-white/5 dark:hover:bg-white/[0.04]',
                              l.ok
                                ? 'text-emerald-800 dark:text-emerald-200'
                                : 'text-red-700 dark:text-red-300',
                            )}
                          >
                            <span className="min-w-0 flex-1 truncate font-medium">
                              {l.title}
                            </span>
                            <span className="shrink-0 text-neutral-400">
                              {shortScanRaw(l.code, 20)}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {!current && !currentLot && session.length === 0 ? (
                  <p className="text-center text-[12px] text-neutral-400">
                    {t('scanUi.lookup.idle')}
                  </p>
                ) : null}
              </div>
            </ScanModalErrorBoundary>
          </DialogContent>
      </Dialog>
    </>
  )
}
