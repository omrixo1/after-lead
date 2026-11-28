import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Pencil,
  Printer,
  RotateCcw,
  ScanLine,
  Truck,
  X,
  XCircle,
} from 'lucide-react'

import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  FilterSelect,
  FilterSelectItem,
  Input,
  toast,
} from '@afterlead/ui'
import { formatMoney } from '@afterlead/shared'

import { useAuth } from '@/auth/auth-context'
import { QrCameraPane } from '@/components/scan/QrCameraPane'
import { LabelScanSkeleton } from '@/components/skeletons/page-skeletons'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import {
  deleteScanItem,
  fetchScanMissing,
  fetchScanState,
  patchScanItem,
  postAddPrinted,
  postBordereauPrinted,
  postScan,
  postScanClose,
  postScanRetry,
  postScanSend,
  type ScanItem,
  type ScanState,
} from '@/lib/scan-dispatch-api'
import { scanBeep } from '@/lib/scan-sounds'
import { fetchManifestPrintData, printLabelsFromClick } from '@/lib/shipping-api'
import { TN_GOVERNORATES } from '@/lib/tn-governorates'
import { useQueryScope } from '@/lib/use-query-scope'
import { useStoreScope } from '@/lib/use-store-scope'
import { cn } from '@/lib/utils'
import { printManifestPayload } from '@/print/run-print'
import {
  applyScanResult,
  bagsFormat,
  BIG_FORMAT_MS,
  cleanRef,
  oneLine,
  pickCarrier,
  removeScanItem,
  replaceScanItem,
  scanFeedback,
  sendProgress,
  summarizeItems,
  type ScanNote,
  type ScanTone,
} from '@/pages/orders/label-scan-view'

const TONE_PANEL: Record<ScanTone, string> = {
  ok: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100',
  warn: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100',
  err: 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100',
}

/** Scans are ignored when the camera reads the same code twice in a row within this window. */
const CAMERA_REPEAT_MS = 2500

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called when orders moved (after a send, a retry): the orders list reloads. */
  onOrdersChanged?: () => void
}

type Note = ScanNote & { key: number }

type Busy = 'send' | 'retry' | 'add' | 'close' | 'labels' | `bord:${string}`

type Guarded = <T>(kind: Busy, fn: () => Promise<T>, errorKey: MessageKey) => Promise<T | undefined>

/**
 * « Scanner les colis »: scan the printed parcels of « À étiqueter », send the batch to a carrier, print the bordereau.
 * The batch is a server-side draft per user, so closing or refreshing never loses it.
 */
export function LabelScanModal({ open, onOpenChange, onOrdersChanged }: Props) {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { boutiqueId } = useStoreScope()

  const stateKey = useMemo(() => (scope ? queryKeys.orders.scanDispatch(scope) : null), [scope])
  const missingKey = useMemo(() => (scope ? queryKeys.orders.scanMissing(scope) : null), [scope])

  const stateQ = useQuery({
    queryKey: stateKey ?? ['orders', 'scanDispatch', 'idle'],
    queryFn: () => fetchScanState(token!),
    enabled: open && Boolean(token && stateKey),
    staleTime: 0,
    refetchOnWindowFocus: false,
    // Bounded polling, only while a send is running: the progress « 8/12 envoyés ».
    refetchInterval: (q) => ((q.state.data as ScanState | undefined)?.sending ? 1500 : false),
  })
  const state = stateQ.data

  const [showMissing, setShowMissing] = useState(false)
  const missingQ = useQuery({
    queryKey: missingKey ?? ['orders', 'scanMissing', 'idle'],
    queryFn: () => fetchScanMissing(token!),
    enabled: open && showMissing && Boolean(token && missingKey),
    staleTime: 0,
  })

  const [code, setCode] = useState('')
  const [cameraOn, setCameraOn] = useState(false)
  const [flash, setFlash] = useState<{ tone: ScanTone; n: number } | null>(null)
  const [bigOrderId, setBigOrderId] = useState<string | null>(null)
  const [notes, setNotes] = useState<Note[]>([])
  const [carrierPick, setCarrierPick] = useState<string | null>(null)
  const [fixingId, setFixingId] = useState<string | null>(null)
  const [busy, setBusy] = useState<Busy | null>(null)

  const inputRef = useRef<HTMLInputElement>(null)
  const chain = useRef<Promise<void>>(Promise.resolve())
  const seq = useRef(0)
  const bigTimer = useRef<number | null>(null)
  const lastCamera = useRef<{ code: string; at: number }>({ code: '', at: 0 })
  const wasSending = useRef(false)

  const focusInput = useCallback(() => {
    window.setTimeout(() => inputRef.current?.focus(), 0)
  }, [])

  useEffect(() => {
    if (open) focusInput()
  }, [open, focusInput])

  useEffect(
    () => () => {
      if (bigTimer.current) window.clearTimeout(bigTimer.current)
    },
    [],
  )

  const setState = useCallback(
    (fn: (prev: ScanState) => ScanState) => {
      if (!stateKey) return
      qc.setQueryData<ScanState>(stateKey, (prev) => (prev ? fn(prev) : prev))
    },
    [qc, stateKey],
  )

  const refreshState = useCallback(() => {
    if (stateKey) void qc.invalidateQueries({ queryKey: stateKey })
    if (missingKey) void qc.invalidateQueries({ queryKey: missingKey })
  }, [qc, stateKey, missingKey])

  const pushNote = useCallback((note: ScanNote) => {
    seq.current += 1
    setNotes((prev) => [{ ...note, key: seq.current }, ...prev].slice(0, 20))
  }, [])

  const showBig = useCallback((orderId: string) => {
    setBigOrderId(orderId)
    if (bigTimer.current) window.clearTimeout(bigTimer.current)
    bigTimer.current = window.setTimeout(() => setBigOrderId(null), BIG_FORMAT_MS)
  }, [])

  const submitScan = useCallback(
    (raw: string) => {
      const barcode = raw.trim()
      if (!token || !barcode) return
      // One scan at a time: a USB scanner can fire several in a row, the order must be kept.
      chain.current = chain.current.then(async () => {
        try {
          const res = await postScan(token, { barcode, boutiqueId })
          const fb = scanFeedback(t, res)
          scanBeep(fb.tone)
          seq.current += 1
          setFlash({ tone: fb.tone, n: seq.current })
          setState((prev) => applyScanResult(prev, res))
          if (res.result === 'ok') showBig(res.item.orderId)
          if (fb.note) pushNote(fb.note)
        } catch {
          scanBeep('err')
          seq.current += 1
          setFlash({ tone: 'err', n: seq.current })
          pushNote({ tone: 'err', text: t('scanDispatch.error') })
        }
      })
    },
    [token, boutiqueId, t, setState, showBig, pushNote],
  )

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    const value = code
    setCode('')
    submitScan(value)
    focusInput()
  }

  function onCameraDecode(text: string) {
    const now = Date.now()
    if (lastCamera.current.code === text && now - lastCamera.current.at < CAMERA_REPEAT_MS) return
    lastCamera.current = { code: text, at: now }
    submitScan(text)
  }

  const items = state?.items ?? []
  const summary = useMemo(() => summarizeItems(items), [items])
  const carriers = state?.carriers ?? []
  const carrier = pickCarrier(carriers, carrierPick, state?.carrierAccountId ?? null)
  const progress = state ? sendProgress(state) : null
  const sending = Boolean(state?.sending)
  const bordereaux = state?.bordereaux ?? []

  // A send finished: reload the orders (they moved to « Prêt à expédier ») and tell how it went.
  useEffect(() => {
    if (!state) return
    if (wasSending.current && !state.sending) {
      onOrdersChanged?.()
      const ok = state.items.filter((i) => i.status === 'SENT').length
      const failed = state.items.filter((i) => i.status === 'FAILED').length
      if (ok > 0) {
        toast.success(t('scanDispatch.sentSummary', { count: ok, carrier: carrier?.name ?? '' }))
      }
      if (failed > 0) toast.error(t('scanDispatch.failedSummary', { count: failed }))
    }
    wasSending.current = state.sending
  }, [state, carrier?.name, onOrdersChanged, t])

  const run: Guarded = async (kind, fn, errorKey) => {
    setBusy(kind)
    try {
      return await fn()
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t(errorKey))
      return undefined
    } finally {
      setBusy(null)
      focusInput()
    }
  }

  async function onSend() {
    if (!token || !carrier) return
    const res = await run('send', () => postScanSend(token, carrier.id), 'scanDispatch.sendError')
    if (res) refreshState()
  }

  async function onRetry(orderId?: string) {
    if (!token) return
    const res = await run(
      'retry',
      () => postScanRetry(token, { carrierAccountId: carrier?.id, orderId }),
      'scanDispatch.retryError',
    )
    if (res) refreshState()
  }

  async function onAddPrinted() {
    if (!token) return
    const res = await run('add', () => postAddPrinted(token), 'scanDispatch.addAllPrinted.error')
    if (res) {
      toast.success(t('scanDispatch.addAllPrinted.done', { count: res.added }))
      refreshState()
    }
  }

  async function onRemove(orderId: string) {
    if (!token) return
    try {
      await deleteScanItem(token, orderId)
      setState((prev) => removeScanItem(prev, orderId))
      if (showMissing) void qc.invalidateQueries({ queryKey: missingKey ?? [] })
    } catch {
      toast.error(t('scanDispatch.removeError'))
    }
    focusInput()
  }

  async function onPrintBordereau(id: string) {
    if (!token) return
    setBusy(`bord:${id}`)
    try {
      const data = await fetchManifestPrintData(token, id)
      await printManifestPayload(data)
      void postBordereauPrinted(token, id).catch(() => undefined)
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t('scanDispatch.printBordereauError'))
    } finally {
      setBusy(null)
    }
  }

  async function onPrintCarrierLabels() {
    if (!token || summary.sentOrderIds.length === 0) return
    await run('labels', () => printLabelsFromClick(token, summary.sentOrderIds), 'scanDispatch.printCarrierLabelsError')
  }

  async function onNewBatch() {
    if (!token) return
    const res = await run('close', () => postScanClose(token), 'scanDispatch.error')
    if (res) {
      setNotes([])
      setShowMissing(false)
      refreshState()
    }
  }

  const canSend = Boolean(carrier) && summary.toSend > 0 && !sending && busy === null
  const allDone = items.length > 0 && summary.toSend === 0 && summary.sending === 0 && summary.failed === 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="h-[min(92vh,860px)] max-w-5xl bg-surface-2 sm:max-w-5xl"
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          focusInput()
        }}
      >
        <DialogHeader className="shrink-0 border-b border-neutral-200 px-5 py-4 pe-12 dark:border-neutral-800">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <DialogTitle className="flex items-center gap-2 text-base font-semibold">
              <ScanLine className="size-4" aria-hidden />
              {t('scanDispatch.title')}
              {carrier?.testMode ? (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                  {t('scanDispatch.testMode')}
                </span>
              ) : null}
            </DialogTitle>
            {state ? (
              <div className="flex items-center gap-3 text-[13px]">
                <span className="font-semibold tabular-nums">
                  {t('scanDispatch.counter', { scanned: state.scannedCount, printed: state.printedCount })}
                </span>
                <button
                  type="button"
                  className="text-[13px] font-medium underline-offset-2 hover:underline"
                  onClick={() => setShowMissing((v) => !v)}
                >
                  {showMissing ? t('scanDispatch.missing.back') : t('scanDispatch.missing.link')}
                </button>
              </div>
            ) : null}
          </div>
          <p className="text-[12px] text-neutral-500">{t('scanDispatch.subtitle')}</p>
        </DialogHeader>

        {stateQ.isPending || !state ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            {stateQ.isError ? (
              <p className="text-sm text-red-600">{t('scanDispatch.error')}</p>
            ) : (
              <LabelScanSkeleton />
            )}
          </div>
        ) : (
          <>
            <div className="shrink-0 space-y-3 px-5 pt-4">
              <form onSubmit={onSubmit} className="flex items-center gap-2">
                <Input
                  ref={inputRef}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder={t('scanDispatch.scan.placeholder')}
                  aria-label={t('scanDispatch.scan.label')}
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  className="h-14 flex-1 font-mono text-lg"
                  onBlur={() => {
                    // A scanner types into the focused field: take the focus back unless the user went to another control.
                    window.setTimeout(() => {
                      const a = document.activeElement
                      if (!a || a === document.body) inputRef.current?.focus()
                    }, 0)
                  }}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  className="h-14"
                  aria-pressed={cameraOn}
                  onClick={() => setCameraOn((v) => !v)}
                ><Camera />
                  {cameraOn ? t('scanDispatch.scan.cameraOff') : t('scanDispatch.scan.camera')}
                </Button>
              </form>
              {cameraOn ? (
                <QrCameraPane
                  active={cameraOn}
                  elementId="label-scan-camera"
                  onDecode={onCameraDecode}
                  className="mx-auto max-h-56 max-w-sm overflow-hidden rounded-lg"
                />
              ) : null}
              {flash ? (
                <div
                  key={flash.n}
                  aria-hidden
                  className={cn(
                    'h-1.5 rounded-full animate-in fade-in',
                    flash.tone === 'ok' && 'bg-emerald-500',
                    flash.tone === 'warn' && 'bg-amber-500',
                    flash.tone === 'err' && 'bg-red-500',
                  )}
                />
              ) : (
                <div className="h-1.5 rounded-full bg-neutral-200 dark:bg-neutral-800" aria-hidden />
              )}
            </div>

            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 py-3" aria-live="polite">
              {showMissing ? (
                <div className="space-y-2">
                  <h3 className="text-[13px] font-semibold">
                    {t('scanDispatch.missing.title', { count: missingQ.data?.total ?? 0 })}
                  </h3>
                  {missingQ.isPending ? (
                    <LabelScanSkeleton />
                  ) : missingQ.isError ? (
                    <p className="text-sm text-red-600">{t('scanDispatch.missing.error')}</p>
                  ) : missingQ.data.items.length === 0 ? (
                    <p className="text-sm text-neutral-500">{t('scanDispatch.missing.empty')}</p>
                  ) : (
                    missingQ.data.items.map((m) => (
                      <div
                        key={m.orderId}
                        className="flex items-center justify-between gap-3 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-[13px] dark:border-neutral-800 dark:bg-neutral-900"
                      >
                        <span className="font-mono font-semibold">#{cleanRef(m.ref)}</span>
                        <span className="min-w-0 flex-1 truncate">{m.customerName}</span>
                        <span className="text-neutral-500">{m.governorate ?? '—'}</span>
                        <span className="tabular-nums">{formatMoney(m.cod)}</span>
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <>
                  {notes.map((n) => (
                    <div
                      key={n.key}
                      className={cn(
                        'flex items-center gap-2 rounded-lg border px-3 py-2 text-[13px] font-medium',
                        TONE_PANEL[n.tone],
                      )}
                    >
                      {n.tone === 'err' ? (
                        <XCircle className="size-4 shrink-0" aria-hidden />
                      ) : (
                        <AlertTriangle className="size-4 shrink-0" aria-hidden />
                      )}
                      <span className="min-w-0 flex-1">{n.text}</span>
                      <button
                        type="button"
                        className="shrink-0 rounded p-0.5 hover:bg-black/5 dark:hover:bg-white/10"
                        aria-label={t('scanDispatch.dismiss')}
                        onClick={() => setNotes((prev) => prev.filter((x) => x.key !== n.key))}
                      >
                        <X className="size-3.5" aria-hidden />
                      </button>
                    </div>
                  ))}
                  {items.length === 0 && notes.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 py-12 text-neutral-500">
                      <ScanLine className="size-8" aria-hidden />
                      <p className="text-sm">{state.printedCount === 0 ? t('scanDispatch.list.empty') : t('scanDispatch.waiting')}</p>
                    </div>
                  ) : null}
                  {items.map((item) => (
                    <ScanLineRow
                      key={item.orderId}
                      item={item}
                      big={bigOrderId === item.orderId}
                      fixing={fixingId === item.orderId}
                      disabled={sending}
                      onRemove={() => void onRemove(item.orderId)}
                      onRetry={() => void onRetry(item.orderId)}
                      onFix={() => setFixingId((cur) => (cur === item.orderId ? null : item.orderId))}
                      onFixed={(next) => {
                        setState((prev) => replaceScanItem(prev, next))
                        setFixingId(null)
                        focusInput()
                      }}
                    />
                  ))}
                </>
              )}
            </div>

            <div className="shrink-0 space-y-3 border-t border-neutral-200 bg-card px-5 py-3 dark:border-neutral-800">
              {sending && progress ? (
                <div className="space-y-1" role="status">
                  <div className="flex items-center gap-2 text-[13px] font-medium">
                    <Truck className="size-4" aria-hidden />
                    {t('scanDispatch.progress', { done: progress.done, total: progress.total })}
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-[width]"
                      style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
                    />
                  </div>
                </div>
              ) : null}

              {summary.sent > 0 && !sending ? (
                <div className="flex flex-wrap items-center gap-2">
                  {bordereaux.map((b) => (
                    <Button
                      key={b.id}
                      type="button"
                      variant="secondary"
                      loading={busy === `bord:${b.id}`}
                      onClick={() => void onPrintBordereau(b.id)}
                    ><Printer />
                      {bordereaux.length > 1
                        ? t('scanDispatch.printBordereauCode', { code: b.code })
                        : t('scanDispatch.printBordereau')}
                    </Button>
                  ))}
                  {carrier?.labelRequired ? (
                    <Button
                      type="button"
                      variant="secondary"
                      loading={busy === 'labels'}
                      onClick={() => void onPrintCarrierLabels()}
                    ><Printer />
                      {t('scanDispatch.printCarrierLabels', { carrier: carrier.name })}
                    </Button>
                  ) : null}
                  {bordereaux.length === 1 ? (
                    <span className="text-[12px] text-neutral-500">{bordereaux[0]!.code}</span>
                  ) : null}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-2">
                {carriers.length === 0 ? (
                  <span className="text-[13px] text-amber-700 dark:text-amber-300">{t('scanDispatch.carrier.none')}</span>
                ) : (
                  <FilterSelect
                    className="w-56 text-[13px] font-medium"
                    aria-label={t('scanDispatch.carrier.label')}
                    value={carrier?.id ?? ''}
                    onValueChange={(v) => setCarrierPick(v)}
                    disabled={sending}
                  >
                    {carriers.map((c) => (
                      <FilterSelectItem key={c.id} value={c.id}>
                        {c.testMode ? `${c.name} · ${t('scanDispatch.testMode')}` : c.name}
                      </FilterSelectItem>
                    ))}
                  </FilterSelect>
                )}
                {!state.requireScan && !sending ? (
                  <Button
                    type="button"
                    variant="secondary"
                    loading={busy === 'add'}
                    onClick={() => void onAddPrinted()}
                  >
                    {t('scanDispatch.addAllPrinted')}
                  </Button>
                ) : null}
                <div className="ms-auto flex flex-wrap items-center gap-2">
                  {summary.failed > 0 && !sending ? (
                    <Button
                      type="button"
                      variant="secondary"
                      loading={busy === 'retry'}
                      onClick={() => void onRetry()}
                    ><RotateCcw />
                      {t('scanDispatch.retryAll', { count: summary.failed })}
                    </Button>
                  ) : null}
                  {allDone ? (
                    <Button type="button" variant="secondary" loading={busy === 'close'} onClick={() => void onNewBatch()}>
                      {t('scanDispatch.newBatch')}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="lg"
                    disabled={!canSend}
                    loading={busy === 'send' || sending}
                    onClick={() => void onSend()}
                  ><Truck />
                    {t('scanDispatch.send', { carrier: carrier?.name ?? '…', count: summary.toSend })}
                  </Button>
                </div>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function ScanLineRow({
  item,
  big,
  fixing,
  disabled,
  onRemove,
  onRetry,
  onFix,
  onFixed,
}: {
  item: ScanItem
  big: boolean
  fixing: boolean
  disabled: boolean
  onRemove: () => void
  onRetry: () => void
  onFix: () => void
  onFixed: (item: ScanItem) => void
}) {
  const { t } = useI18n()
  const failed = item.status === 'FAILED'
  const format = bagsFormat(t, item.bags)

  return (
    <div
      className={cn(
        'rounded-lg border bg-white text-[13px] dark:bg-neutral-900',
        failed
          ? TONE_PANEL.err
          : big
            ? cn(TONE_PANEL.ok, 'animate-in fade-in zoom-in-95')
            : 'border-neutral-200 dark:border-neutral-800',
      )}
    >
      <div className="flex items-center gap-3 px-3 py-2">
        <StatusIcon status={item.status} />
        <span className="w-16 shrink-0 font-mono font-semibold">#{cleanRef(item.ref)}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{item.customerName}</div>
          <div className="truncate text-[12px] text-neutral-500">
            {item.governorate ?? '—'}
            {item.status === 'SENT' && item.trackingNumber
              ? ` · ${t('scanDispatch.line.tracking', { tracking: item.trackingNumber })}`
              : ''}
          </div>
        </div>
        {big ? (
          <span className="shrink-0 text-2xl font-extrabold leading-none tracking-tight">{format}</span>
        ) : (
          <span className="shrink-0 text-[12px] font-semibold text-neutral-600 dark:text-neutral-300">{format}</span>
        )}
        <span className="w-28 shrink-0 text-end font-medium tabular-nums">
          {item.cod > 0 ? t('scanDispatch.line.cod', { amount: formatMoney(item.cod) }) : t('scanDispatch.line.noCod')}
        </span>
        {item.status === 'SCANNED' || failed ? (
          <button
            type="button"
            disabled={disabled}
            className="shrink-0 rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 disabled:opacity-40 dark:hover:bg-white/10"
            aria-label={t('scanDispatch.remove')}
            title={t('scanDispatch.remove')}
            onClick={onRemove}
          >
            <X className="size-4" aria-hidden />
          </button>
        ) : (
          <span className="size-6 shrink-0" aria-hidden />
        )}
      </div>
      {failed ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-red-200 px-3 py-2 dark:border-red-900">
          <span className="min-w-0 flex-1 text-[12px] font-medium">{oneLine(item.lastError ?? t('scanDispatch.status.FAILED'))}</span>
          <Button type="button" size="sm" variant="secondary" onClick={onFix} disabled={disabled}><Pencil />
            {t('scanDispatch.fix')}
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={onRetry} disabled={disabled}><RotateCcw />
            {t('scanDispatch.retry')}
          </Button>
        </div>
      ) : null}
      {failed && fixing ? <FixForm item={item} onSaved={onFixed} onCancel={onFix} /> : null}
    </div>
  )
}

function StatusIcon({ status }: { status: ScanItem['status'] }) {
  const { t } = useI18n()
  const label = t(`scanDispatch.status.${status}`)
  if (status === 'SENT' || status === 'SCANNED') {
    return <CheckCircle2 className="size-5 shrink-0 text-emerald-600" aria-label={label} />
  }
  if (status === 'SENDING') return <Truck className="size-5 shrink-0 text-neutral-500" aria-label={label} />
  return <XCircle className="size-5 shrink-0 text-red-600" aria-label={label} />
}

/** Fix what the carrier refused (usually phone or address) without leaving the modal. */
function FixForm({
  item,
  onSaved,
  onCancel,
}: {
  item: ScanItem
  onSaved: (item: ScanItem) => void
  onCancel: () => void
}) {
  const { t } = useI18n()
  const { token } = useAuth()
  const [phone, setPhone] = useState(item.customerPhone)
  const [gov, setGov] = useState(item.governorate ?? '')
  const [city, setCity] = useState(item.city ?? '')
  const [address, setAddress] = useState(item.address)
  const [saving, setSaving] = useState(false)

  async function save() {
    if (!token) return
    setSaving(true)
    try {
      const res = await patchScanItem(token, item.orderId, {
        customerPhone: phone.trim(),
        shippingGov: gov,
        shippingCity: city.trim(),
        shippingAddress: address.trim(),
      })
      toast.success(t('scanDispatch.fix.saved'))
      onSaved(res.item)
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t('scanDispatch.fix.error'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="grid gap-3 border-t border-red-200 bg-white/60 p-3 text-neutral-900 dark:border-red-900 dark:bg-neutral-900/60 dark:text-neutral-100 sm:grid-cols-2">
      <p className="text-[12px] font-semibold sm:col-span-2">{t('scanDispatch.fix.title', { ref: cleanRef(item.ref) })}</p>
      <label className="space-y-1 text-[12px] font-medium">
        {t('scanDispatch.fix.phone')}
        <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
      </label>
      <div className="space-y-1 text-[12px] font-medium">
        {t('scanDispatch.fix.gov')}
        <FilterSelect
          className="w-full text-[13px]"
          aria-label={t('scanDispatch.fix.gov')}
          value={gov}
          onValueChange={setGov}
        >
          {TN_GOVERNORATES.map((g) => (
            <FilterSelectItem key={g} value={g}>
              {g}
            </FilterSelectItem>
          ))}
        </FilterSelect>
      </div>
      <label className="space-y-1 text-[12px] font-medium">
        {t('scanDispatch.fix.city')}
        <Input value={city} onChange={(e) => setCity(e.target.value)} />
      </label>
      <label className="space-y-1 text-[12px] font-medium">
        {t('scanDispatch.fix.address')}
        <Input value={address} onChange={(e) => setAddress(e.target.value)} />
      </label>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          {t('scanDispatch.fix.cancel')}
        </Button>
        <Button type="button" size="sm" loading={saving} onClick={() => void save()}>
          {t('scanDispatch.fix.save')}
        </Button>
      </div>
    </div>
  )
}
