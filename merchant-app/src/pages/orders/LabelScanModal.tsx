import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Pencil,
  Printer,
  RotateCcw,
  ScanLine,
  Truck,
  WifiOff,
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
  Spinner,
  toast,
} from '@afterlead/ui'
import { formatMoney } from '@afterlead/shared'

import { useAuth } from '@/auth/auth-context'
import { QrCameraPane } from '@/components/scan/QrCameraPane'
import { LabelScanSkeleton } from '@/components/skeletons/page-skeletons'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { fetchShipperDivisions } from '@/lib/shipper-api'
import {
  deleteScanItem,
  fetchScanIndex,
  fetchScanMissing,
  fetchScanState,
  patchScanItem,
  postAddPrinted,
  postBordereauPrinted,
  postScan,
  postScanClose,
  postScanRetry,
  postScanSend,
  putScanFilter,
  type ScanCarrier,
  type ScanItem,
  type ScanMissingItem,
  type ScanResult,
  type ScanState,
} from '@/lib/scan-dispatch-api'
import { scanBeep } from '@/lib/scan-sounds'
import { fetchManifestPrintData, printLabelsFromClick } from '@/lib/shipping-api'
import { TN_GOVERNORATES } from '@/lib/tn-governorates'
import { useQueryScope } from '@/lib/use-query-scope'
import { useStoreScope } from '@/lib/use-store-scope'
import { cn } from '@/lib/utils'
import { printManifestPayloads } from '@/print/run-print'
import {
  applyScanResult,
  bagsFormat,
  BIG_FORMAT_MS,
  cleanRef,
  groupByCarrier,
  initialStep,
  isFixable,
  isResultView,
  issueText,
  oneLine,
  removeScanItem,
  replaceScanItem,
  resolveLocalScan,
  resultHeadline,
  isActivatable,
  sameScanOutcome,
  ScannerGuard,
  scanFeedback,
  sendProgress,
  summarizeItems,
  type BatchSummary,
  type CarrierGroup,
  type ScanBanner,
  type ScanNote,
  type ScanStep,
  type ScanTone,
} from '@/pages/orders/label-scan-view'

const TONE_PANEL: Record<ScanTone, string> = {
  ok: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100',
  warn: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100',
  err: 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100',
}

const TONE_FLASH: Record<ScanTone, string> = {
  ok: 'bg-emerald-500',
  warn: 'bg-amber-500',
  err: 'bg-red-500',
}

/** Scans are ignored when the camera reads the same code twice in a row within this window. */
const CAMERA_REPEAT_MS = 2500
const FLASH_MS = 550

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called when orders moved (after a send): the orders list reloads. */
  onOrdersChanged?: () => void
}

type Note = ScanNote & { key: number }
type Busy = 'send' | 'retry' | 'close' | 'labels' | 'add' | 'filter' | 'resume' | 'bordAll' | `bord:${string}`
type Guarded = <T>(kind: Busy, fn: () => Promise<T>, errorKey: MessageKey) => Promise<T | undefined>

function newSendKey(): string {
  try {
    return crypto.randomUUID()
  } catch {
    return `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`
  }
}

/**
 * « Scanner les colis »: 1 Scanner → 2 Envoyer. The carrier is chosen before printing (the label shows it): scanned
 * parcels are grouped by carrier and each group is sent to its own carrier, with one bordereau per carrier.
 * Every scan is checked at once for the carrier of its order; the batch lives on the server, so closing the window,
 * refreshing or losing the network never loses work; sending runs on the server and can be reopened at any time.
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
    // Back on the tab or the network: lines are read again (an order may have been cancelled or edited meanwhile).
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    // Bounded polling, only while a send runs: the progress « 8/12 envoyés ».
    refetchInterval: (q) => {
      const d = q.state.data as ScanState | undefined
      if (d?.sending) return 700
      // Parcels went out but the bordereau is still being created: look again until it exists.
      return d && isResultView(d) && d.bordereaux.length === 0 ? 1000 : false
    },
  })
  const state = stateQ.data

  // The printed labels, loaded once on open: a scan is answered from them at once (sound, flash, line) and the
  // server confirms right after. A label the list does not know goes to the server as before.
  const indexKey = useMemo(() => (scope ? queryKeys.orders.scanIndex(scope) : null), [scope])
  const indexQ = useQuery({
    queryKey: indexKey ?? ['orders', 'scanIndex', 'idle'],
    queryFn: () => fetchScanIndex(token!),
    enabled: open && Boolean(token && indexKey),
    staleTime: 0,
  })
  const indexEntries = indexQ.data?.entries
  const stateRef = useRef<ScanState | undefined>(undefined)
  stateRef.current = state
  const indexRef = useRef(indexEntries)
  indexRef.current = indexEntries
  /** Orders added on screen whose server confirmation is still on its way. */
  const consumed = useRef(new Set<string>())

  const [showMissing, setShowMissing] = useState(false)
  const missingQ = useQuery({
    queryKey: missingKey ?? ['orders', 'scanMissing', 'idle'],
    queryFn: () => fetchScanMissing(token!),
    enabled: open && showMissing && Boolean(token && missingKey),
    staleTime: 0,
  })

  const [step, setStep] = useState<ScanStep | null>(null)
  const [askResume, setAskResume] = useState(false)
  const [code, setCode] = useState('')
  const [cameraOn, setCameraOn] = useState(false)
  const [flash, setFlash] = useState<{ tone: ScanTone; n: number; fading: boolean } | null>(null)
  const [banner, setBanner] = useState<ScanBanner | null>(null)
  const [recentId, setRecentId] = useState<string | null>(null)
  const [notes, setNotes] = useState<Note[]>([])
  const [fixingId, setFixingId] = useState<string | null>(null)
  const [busy, setBusy] = useState<Busy | null>(null)

  const bodyRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const chain = useRef<Promise<void>>(Promise.resolve())
  const seq = useRef(0)
  const recentTimer = useRef<number | null>(null)
  const flashTimers = useRef<number[]>([])
  const lastCamera = useRef<{ code: string; at: number }>({ code: '', at: 0 })
  const wasSending = useRef(false)
  const sendKey = useRef(newSendKey())
  const confirming = useRef(false)
  const guard = useRef(new ScannerGuard())

  const items = state?.items ?? []
  const summary = useMemo(() => summarizeItems(items), [items])
  const carriers = state?.carriers ?? []
  const groups = useMemo(() => groupByCarrier(items), [items])
  const testMode = items.some((i) => carriers.find((c) => c.id === i.carrier?.id)?.testMode)
  const sending = Boolean(state?.sending)
  const resultView = state ? isResultView(state) : false
  const locked = sending || resultView
  const progress = state ? sendProgress(state) : null
  const bordereaux = state?.bordereaux ?? []

  /** Step 2 keeps the scan field focused (scanner, no mouse); the others park the focus on a neutral element. */
  const focusScan = useCallback(() => {
    window.setTimeout(() => inputRef.current?.focus(), 0)
  }, [])
  const focusNeutral = useCallback(() => {
    window.setTimeout(() => bodyRef.current?.focus(), 0)
  }, [])

  // Where to open: result / progress, the « resume ? » question, or straight to scanning.
  useEffect(() => {
    if (!state || step !== null) return
    const init = initialStep(state)
    setStep(init.step)
    setAskResume(init.askResume)
  }, [state, step])

  // A send started elsewhere (another tab) or finished: follow it.
  useEffect(() => {
    if (state && (state.sending || resultView) && step !== null && step !== 2) setStep(2)
  }, [state, resultView, step])

  useEffect(() => {
    if (!open || step === null) return
    if (step === 1 && !askResume) focusScan()
    else focusNeutral()
  }, [open, step, askResume, focusScan, focusNeutral])

  useEffect(
    () => () => {
      if (recentTimer.current) window.clearTimeout(recentTimer.current)
      for (const id of flashTimers.current) window.clearTimeout(id)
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

  const refreshState = useCallback(async () => {
    if (missingKey) void qc.invalidateQueries({ queryKey: missingKey })
    if (indexKey) void qc.invalidateQueries({ queryKey: indexKey })
    if (stateKey) await qc.invalidateQueries({ queryKey: stateKey })
  }, [qc, stateKey, missingKey, indexKey])

  const pushNote = useCallback((note: ScanNote) => {
    seq.current += 1
    setNotes((prev) => [{ ...note, key: seq.current }, ...prev].slice(0, 12))
  }, [])

  // Full-width flash: shows at once, then fades out.
  const fire = useCallback((tone: ScanTone) => {
    for (const id of flashTimers.current) window.clearTimeout(id)
    seq.current += 1
    const n = seq.current
    setFlash({ tone, n, fading: false })
    flashTimers.current = [
      window.setTimeout(() => setFlash((f) => (f && f.n === n ? { ...f, fading: true } : f)), 40),
      window.setTimeout(() => setFlash((f) => (f && f.n === n ? null : f)), FLASH_MS),
    ]
  }, [])

  const markRecent = useCallback((orderId: string) => {
    setRecentId(orderId)
    if (recentTimer.current) window.clearTimeout(recentTimer.current)
    recentTimer.current = window.setTimeout(() => setRecentId(null), BIG_FORMAT_MS)
  }, [])

  /** Sound + flash + banner + line highlight for one scan outcome (shown at once, then again only if the server disagrees). */
  const present = useCallback(
    (res: ScanResult) => {
      const fb = scanFeedback(t, res)
      // Three distinct sounds: ok / already scanned / error, so the packer need not look at the screen.
      scanBeep(fb.tone === 'ok' ? 'ok' : fb.tone === 'warn' ? 'double' : 'err')
      fire(fb.tone)
      setBanner(fb.banner)
      if (res.result === 'ok') markRecent(res.item.orderId)
      if (fb.note) pushNote(fb.note)
    },
    [t, fire, markRecent, pushNote],
  )

  const submitScan = useCallback(
    (raw: string) => {
      const barcode = raw.trim()
      if (!token || !barcode) return
      // Instant answer from the printed labels already on screen (no server round trip).
      const current = stateRef.current
      const local =
        current && indexRef.current ? resolveLocalScan(current, indexRef.current, barcode, consumed.current) : null
      if (local) {
        present(local)
        if (local.result === 'ok') {
          consumed.current.add(local.item.orderId)
          setState((prev) => applyScanResult(prev, local))
        }
      }
      // One scan at a time: a USB scanner can fire several in a row, the order must be kept.
      chain.current = chain.current.then(async () => {
        try {
          const res = await postScan(token, { barcode, boutiqueId })
          if (local?.result === 'ok') consumed.current.delete(local.item.orderId)
          if (local && sameScanOutcome(local, res)) {
            // The server agrees with what was shown: only its exact line / counters are taken.
            setState((prev) => applyScanResult(prev, res))
            return
          }
          // The server disagrees (or the screen could not tell): its answer is the truth.
          if (local?.result === 'ok') setState((prev) => removeScanItem(prev, local.item.orderId))
          present(res)
          setState((prev) => applyScanResult(prev, res))
        } catch {
          if (local?.result === 'ok') {
            consumed.current.delete(local.item.orderId)
            setState((prev) => removeScanItem(prev, local.item.orderId))
          }
          scanBeep('err')
          fire('err')
          const text = t('scanDispatch.error')
          setBanner({ tone: 'err', title: text, detail: '' })
          pushNote({ tone: 'err', text })
        }
      })
    },
    [token, boutiqueId, t, setState, fire, present, pushNote],
  )

  function onSubmitScan(e: React.FormEvent) {
    e.preventDefault()
    const value = code
    setCode('')
    submitScan(value)
    focusScan()
  }

  function onCameraDecode(text: string) {
    const now = Date.now()
    if (lastCamera.current.code === text && now - lastCamera.current.at < CAMERA_REPEAT_MS) return
    lastCamera.current = { code: text, at: now }
    submitScan(text)
  }

  // A send finished: reload the orders (they moved to « Prêt à expédier »).
  useEffect(() => {
    if (!state) return
    if (wasSending.current && !state.sending) onOrdersChanged?.()
    wasSending.current = state.sending
  }, [state, onOrdersChanged])

  const run: Guarded = async (kind, fn, errorKey) => {
    setBusy(kind)
    try {
      return await fn()
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t(errorKey))
      return undefined
    } finally {
      setBusy(null)
    }
  }

  // ——— scan: « Ne scanner que » ———

  async function onFilter(carrierAccountId: string | null) {
    if (!token || locked || carrierAccountId === (state?.filterCarrierAccountId ?? null)) return
    const res = await run('filter', () => putScanFilter(token, carrierAccountId), 'scanDispatch.filter.error')
    if (res) await refreshState()
    focusScan()
  }

  // ——— scan ———

  async function onRemove(orderId: string) {
    if (!token) return
    try {
      await deleteScanItem(token, orderId)
      setState((prev) => removeScanItem(prev, orderId))
      if (showMissing && missingKey) void qc.invalidateQueries({ queryKey: missingKey })
    } catch {
      toast.error(t('scanDispatch.removeError'))
    }
    focusScan()
  }

  async function onRetryLine(orderId: string) {
    if (!token) return
    const res = await run('retry', () => postScanRetry(token, { orderId }), 'scanDispatch.retryError')
    if (res) await refreshState()
    focusScan()
  }

  async function onAddPrinted() {
    if (!token) return
    const res = await run('add', () => postAddPrinted(token), 'scanDispatch.addAllPrinted.error')
    if (res) {
      toast.success(t('scanDispatch.addAllPrinted.done', { count: res.added }))
      await refreshState()
    }
    focusScan()
  }

  async function onResume(discard: boolean) {
    if (discard) {
      if (!token) return
      const res = await run('resume', () => postScanClose(token, { discard: true }), 'scanDispatch.resume.error')
      if (!res) return
      setNotes([])
      setBanner(null)
      await refreshState()
    }
    setAskResume(false)
  }

  // ——— send ———

  async function goConfirm() {
    if (summary.ready === 0) return
    // New intent, new key: a double click on « Confirmer » reuses it, so it can only send once.
    sendKey.current = newSendKey()
    setStep(2)
    await refreshState()
  }

  async function onConfirm() {
    if (!token || confirming.current) return
    // A scanner's Enter must never confirm a send.
    if (guard.current.isBlocked(Date.now())) return
    confirming.current = true
    setBusy('send')
    try {
      await postScanSend(token, { sendKey: sendKey.current })
      await refreshState()
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t('scanDispatch.sendError'))
      await refreshState()
    } finally {
      confirming.current = false
      setBusy(null)
    }
  }

  async function onPrintBordereau(id: string) {
    if (!token) return
    setBusy(`bord:${id}`)
    try {
      const data = await fetchManifestPrintData(token, id)
      await printManifestPayloads([data])
      void postBordereauPrinted(token, id).catch(() => undefined)
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t('scanDispatch.printBordereauError'))
    } finally {
      setBusy(null)
    }
  }

  /** Every carrier's bordereau in ONE document (a page per carrier, the carrier name in big letters on top). */
  async function onPrintAllBordereaux() {
    if (!token || bordereaux.length === 0) return
    setBusy('bordAll')
    try {
      const all = await Promise.all(bordereaux.map((b) => fetchManifestPrintData(token, b.id)))
      await printManifestPayloads(all)
      for (const b of bordereaux) void postBordereauPrinted(token, b.id).catch(() => undefined)
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t('scanDispatch.printBordereauError'))
    } finally {
      setBusy(null)
    }
  }

  // Carriers that want their own label after the send (« Étiquette transporteur requise »).
  const labelOrderIds = items
    .filter((i) => i.status === 'SENT' && carriers.find((c) => c.id === i.carrier?.id)?.labelRequired)
    .map((i) => i.orderId)

  async function onPrintCarrierLabels() {
    if (!token || labelOrderIds.length === 0) return
    await run('labels', () => printLabelsFromClick(token, labelOrderIds), 'scanDispatch.printCarrierLabelsError')
  }

  /** « Terminer »: the sent lines go to the history; the lines in error move to a new, small batch. */
  async function onFinish() {
    if (!token) return
    const res = await run('close', () => postScanClose(token), 'scanDispatch.result.finishError')
    if (!res) return
    setNotes([])
    setBanner(null)
    await refreshState()
    if (res.carried > 0) {
      setAskResume(false)
      setStep(1)
    } else {
      onOpenChange(false)
    }
  }

  // ——— keyboard: a scanner can never press a button ———

  function onKeyDownCapture(e: React.KeyboardEvent) {
    const blocked = guard.current.onKey(e.key, Date.now())
    const onButton = isActivatable(e.target)
    if (blocked && onButton) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  function onKeyUpCapture(e: React.KeyboardEvent) {
    if ((e.key === 'Enter' || e.key === ' ') && guard.current.isBlocked(Date.now())) {
      const onButton = isActivatable(e.target)
      if (onButton) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
  }

  const canStepTo = (target: ScanStep) => {
    if (locked || askResume) return false
    if (target === 2) return summary.ready > 0
    return true
  }

  function goStep(target: ScanStep) {
    if (!canStepTo(target) || target === step) return
    if (target === 2) void goConfirm()
    else setStep(target)
  }

  const offline = stateQ.isError && Boolean(state)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="h-[min(92vh,860px)] max-w-5xl bg-surface-2 sm:max-w-5xl"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onKeyDownCapture={onKeyDownCapture}
        onKeyUpCapture={onKeyUpCapture}
      >
        {flash ? (
          <div
            key={flash.n}
            aria-hidden
            className={cn(
              'pointer-events-none absolute inset-0 z-20 transition-opacity duration-500',
              TONE_FLASH[flash.tone],
              flash.fading ? 'opacity-0' : 'opacity-40',
            )}
          />
        ) : null}

        <DialogHeader className="shrink-0 gap-3 border-b border-neutral-200 px-5 py-4 pe-12 dark:border-neutral-800">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <DialogTitle className="flex items-center gap-2 text-base font-semibold">
              <ScanLine className="size-4" aria-hidden />
              {t('scanDispatch.title')}
              {testMode ? (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                  {t('scanDispatch.testMode')}
                </span>
              ) : null}
            </DialogTitle>
            {state && step === 1 && !askResume ? (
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
          <Stepper
            step={step ?? 1}
            canStepTo={canStepTo}
            onStep={goStep}
            hidden={!state || askResume}
          />
        </DialogHeader>

        {stateQ.isPending || !state || step === null ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            {stateQ.isError ? (
              <p className="text-sm text-red-600">{t('scanDispatch.offline')}</p>
            ) : (
              <LabelScanSkeleton />
            )}
          </div>
        ) : (
          <>
            {offline ? (
              <div className="flex shrink-0 items-center gap-2 border-b border-amber-300 bg-amber-50 px-5 py-2 text-[13px] font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
                <WifiOff className="size-4" aria-hidden />
                {t('scanDispatch.offline')}
              </div>
            ) : null}

            <div ref={bodyRef} tabIndex={-1} className="flex min-h-0 flex-1 flex-col outline-none">
              {askResume ? (
                <ResumeGate
                  count={items.length}
                  busy={busy === 'resume'}
                  onResume={() => void onResume(false)}
                  onDiscard={() => void onResume(true)}
                />
              ) : step === 1 ? (
                <ScanStepView
                  state={state}
                  groups={groups}
                  filterBusy={busy === 'filter'}
                  onFilter={(id) => void onFilter(id)}
                  code={code}
                  setCode={setCode}
                  inputRef={inputRef}
                  onSubmit={onSubmitScan}
                  cameraOn={cameraOn}
                  setCameraOn={setCameraOn}
                  onCameraDecode={onCameraDecode}
                  banner={banner}
                  notes={notes}
                  dismissNote={(key) => setNotes((prev) => prev.filter((n) => n.key !== key))}
                  showMissing={showMissing}
                  missing={missingQ}
                  recentId={recentId}
                  fixingId={fixingId}
                  setFixingId={setFixingId}
                  onRemove={(id) => void onRemove(id)}
                  onRetry={(id) => void onRetryLine(id)}
                  onFixed={(item, opts) => {
                    setState((prev) => replaceScanItem(prev, item))
                    if (opts?.settled) return
                    setFixingId(null)
                    // The big red banner was about this very problem: it turns green once the line is fixed.
                    const stillWrong = item.status === 'FAILED' || item.issue?.severity === 'error'
                    if (!stillWrong) {
                      setBanner((prev) =>
                        prev && prev.tone === 'err'
                          ? { tone: 'ok', title: t('scanDispatch.fix.saved'), detail: `#${cleanRef(item.ref)}` }
                          : prev,
                      )
                    }
                    focusScan()
                  }}
                  onAddPrinted={() => void onAddPrinted()}
                  addBusy={busy === 'add'}
                  refocus={focusScan}
                />
              ) : (
                <SendStepView
                  state={state}
                  summary={summary}
                  groups={groups}
                  resultView={resultView}
                  sending={sending}
                  progress={progress}
                />
              )}
            </div>

            <StepFooter
              step={step}
              askResume={askResume}
              summary={summary}
              hasLabelOrders={labelOrderIds.length > 0}
              resultView={resultView}
              sending={sending}
              bordereaux={bordereaux}
              busy={busy}
              onNext={() => void goConfirm()}
              onBack={() => setStep(1)}
              onConfirm={() => void onConfirm()}
              onPrintBordereau={(id) => void onPrintBordereau(id)}
              onPrintAll={() => void onPrintAllBordereaux()}
              onPrintLabels={() => void onPrintCarrierLabels()}
              onFinish={() => void onFinish()}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

// ——————————————————————————— stepper ———————————————————————————

function Stepper({
  step,
  canStepTo,
  onStep,
  hidden,
}: {
  step: ScanStep
  canStepTo: (s: ScanStep) => boolean
  onStep: (s: ScanStep) => void
  hidden: boolean
}) {
  const { t } = useI18n()
  if (hidden) return null
  const steps: Array<{ n: ScanStep; label: string; sub?: string }> = [
    { n: 1, label: t('scanDispatch.step.scan') },
    { n: 2, label: t('scanDispatch.step.send') },
  ]
  return (
    <ol className="flex items-center gap-2" aria-label={t('scanDispatch.step.aria')}>
      {steps.map((s, i) => {
        const active = s.n === step
        const done = s.n < step
        const enabled = canStepTo(s.n)
        return (
          <li key={s.n} className="flex min-w-0 flex-1 items-center gap-2">
            <button
              type="button"
              disabled={!enabled && !active}
              aria-current={active ? 'step' : undefined}
              onClick={() => onStep(s.n)}
              className={cn(
                'flex min-w-0 flex-1 items-center gap-2 rounded-lg border px-3 py-2 text-start transition-colors',
                active
                  ? 'border-neutral-900 bg-neutral-900 text-white dark:border-neutral-50 dark:bg-neutral-50 dark:text-neutral-900'
                  : 'border-neutral-200 bg-white text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200',
                !enabled && !active && 'opacity-50',
              )}
            >
              <span
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold',
                  active ? 'bg-white/20' : done ? 'bg-emerald-100 text-emerald-700' : 'bg-neutral-100 dark:bg-neutral-800',
                )}
              >
                {done ? <Check className="size-3.5" aria-hidden /> : s.n}
              </span>
              <span className="min-w-0 truncate text-[13px] font-semibold">
                {s.label}
                {s.sub ? <span className="ms-1 font-normal opacity-70">· {s.sub}</span> : null}
              </span>
            </button>
            {i < steps.length - 1 ? <span aria-hidden className="h-px w-3 shrink-0 bg-neutral-300 dark:bg-neutral-700" /> : null}
          </li>
        )
      })}
    </ol>
  )
}

// ——————————————————————————— resume ———————————————————————————

function ResumeGate({
  count,
  busy,
  onResume,
  onDiscard,
}: {
  count: number
  busy: boolean
  onResume: () => void
  onDiscard: () => void
}) {
  const { t } = useI18n()
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 py-10 text-center">
      <ScanLine className="size-10 text-neutral-500" aria-hidden />
      <div className="space-y-1">
        <h3 className="text-2xl font-bold">{t('scanDispatch.resume.title', { count })}</h3>
        <p className="text-[14px] text-neutral-500">{t('scanDispatch.resume.hint')}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button type="button" variant="secondary" size="lg" className="h-12 px-6" loading={busy} onClick={onDiscard}>
          {t('scanDispatch.resume.no')}
        </Button>
        <Button type="button" size="lg" className="h-12 px-8 text-base" onClick={onResume}>
          {t('scanDispatch.resume.yes')}
        </Button>
      </div>
    </div>
  )
}

// ——————————————————————————— step 1: scan ———————————————————————————

function ScanStepView({
  state,
  groups,
  filterBusy,
  onFilter,
  code,
  setCode,
  inputRef,
  onSubmit,
  cameraOn,
  setCameraOn,
  onCameraDecode,
  banner,
  notes,
  dismissNote,
  showMissing,
  missing,
  recentId,
  fixingId,
  setFixingId,
  onRemove,
  onRetry,
  onFixed,
  onAddPrinted,
  addBusy,
  refocus,
}: {
  state: ScanState
  groups: CarrierGroup[]
  filterBusy: boolean
  onFilter: (carrierAccountId: string | null) => void
  code: string
  setCode: (v: string) => void
  inputRef: React.RefObject<HTMLInputElement | null>
  onSubmit: (e: React.FormEvent) => void
  cameraOn: boolean
  setCameraOn: (v: boolean | ((p: boolean) => boolean)) => void
  onCameraDecode: (text: string) => void
  banner: ScanBanner | null
  notes: Note[]
  dismissNote: (key: number) => void
  showMissing: boolean
  missing: { data?: { items: ScanMissingItem[]; total: number }; isPending: boolean; isError: boolean }
  recentId: string | null
  fixingId: string | null
  setFixingId: (fn: (cur: string | null) => string | null) => void
  onRemove: (orderId: string) => void
  onRetry: (orderId: string) => void
  onFixed: (item: ScanItem, opts?: { settled?: boolean; reverted?: boolean }) => void
  onAddPrinted: () => void
  addBusy: boolean
  refocus: () => void
}) {
  const { t } = useI18n()
  return (
    <>
      <div className="shrink-0 space-y-3 px-5 pt-4">
        <ScanFilter
          carriers={state.carriers}
          value={state.filterCarrierAccountId}
          busy={filterBusy}
          onChange={onFilter}
        />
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
            onClick={() => {
              setCameraOn((v) => !v)
              refocus()
            }}
          >
            <Camera />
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
        {banner ? (
          <div
            role="status"
            className={cn(
              'rounded-xl border-2 px-5 py-4 text-center animate-in fade-in zoom-in-95',
              TONE_PANEL[banner.tone],
            )}
          >
            <div className={cn('font-extrabold leading-tight tracking-tight', banner.tone === 'ok' ? 'text-5xl' : 'text-2xl')}>
              {banner.title}
            </div>
            {banner.detail ? <div className="mt-1 text-[14px] font-medium opacity-80">{banner.detail}</div> : null}
          </div>
        ) : null}
        {!state.requireScan ? (
          <div className="flex justify-end">
            <Button type="button" variant="ghost" size="sm" loading={addBusy} onClick={onAddPrinted}>
              {t('scanDispatch.addAllPrinted')}
            </Button>
          </div>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 py-3" aria-live="polite">
        {showMissing ? (
          <div className="space-y-2">
            <h3 className="text-[13px] font-semibold">
              {t('scanDispatch.missing.title', { count: missing.data?.total ?? 0 })}
            </h3>
            {missing.isPending ? (
              <LabelScanSkeleton />
            ) : missing.isError ? (
              <p className="text-sm text-red-600">{t('scanDispatch.missing.error')}</p>
            ) : !missing.data || missing.data.items.length === 0 ? (
              <p className="text-sm text-neutral-500">{t('scanDispatch.missing.empty')}</p>
            ) : (
              missing.data.items.map((m) => (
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
                className={cn('flex items-center gap-2 rounded-lg border px-3 py-2 text-[13px] font-medium', TONE_PANEL[n.tone])}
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
                  onClick={() => dismissNote(n.key)}
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              </div>
            ))}
            {state.items.length === 0 && notes.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-12 text-neutral-500">
                <ScanLine className="size-8" aria-hidden />
                <p className="text-sm">{state.printedCount === 0 ? t('scanDispatch.list.empty') : t('scanDispatch.waiting')}</p>
              </div>
            ) : null}
            {groups.map((g) => (
              <CarrierSection key={g.key} group={g}>
                {g.items.map((item) => (
                  <ScanLineRow
                    key={item.orderId}
                    item={item}
                    recent={recentId === item.orderId}
                    fixing={fixingId === item.orderId}
                    onRemove={() => onRemove(item.orderId)}
                    onRetry={() => onRetry(item.orderId)}
                    onFix={() => setFixingId((cur) => (cur === item.orderId ? null : item.orderId))}
                    onFixed={onFixed}
                  />
                ))}
              </CarrierSection>
            ))}
          </>
        )}
      </div>
    </>
  )
}

/** « Ne scanner que : Intigo ▾ »: a parcel of another carrier is set aside (orange), not added. */
function ScanFilter({
  carriers,
  value,
  busy,
  onChange,
}: {
  carriers: ScanCarrier[]
  value: string | null
  busy: boolean
  onChange: (carrierAccountId: string | null) => void
}) {
  const { t } = useI18n()
  if (carriers.length < 2) return null
  return (
    <div className="flex items-center gap-2 text-[13px]">
      <span className="font-medium text-neutral-600 dark:text-neutral-300">{t('scanDispatch.filter.label')}</span>
      <FilterSelect
        className="w-56 text-[13px]"
        aria-label={t('scanDispatch.filter.label')}
        value={value ?? 'all'}
        disabled={busy}
        onValueChange={(v) => onChange(v === 'all' ? null : v)}
      >
        <FilterSelectItem value="all">{t('scanDispatch.filter.all')}</FilterSelectItem>
        {carriers.map((c) => (
          <FilterSelectItem key={c.id} value={c.id}>
            {c.name}
          </FilterSelectItem>
        ))}
      </FilterSelect>
    </div>
  )
}

/** One section per carrier: its name, the number of parcels and the COD total, then its lines. */
function CarrierSection({
  group,
  count,
  cod,
  children,
}: {
  group: CarrierGroup
  /** Override of the headline numbers (e.g. only the parcels to send). */
  count?: number
  cod?: number
  children?: React.ReactNode
}) {
  const { t } = useI18n()
  return (
    <section className="space-y-2" aria-label={group.name ?? t('scanDispatch.group.none')}>
      <header
        className={cn(
          'flex flex-wrap items-baseline justify-between gap-x-3 rounded-lg px-3 py-2',
          group.name
            ? 'bg-neutral-900 text-white dark:bg-neutral-50 dark:text-neutral-900'
            : 'bg-red-600 text-white',
        )}
      >
        <h4 className="flex items-center gap-2 text-[15px] font-extrabold tracking-tight">
          <Truck className="size-4" aria-hidden />
          {group.name ?? t('scanDispatch.group.none')}
        </h4>
        <span className="text-[13px] font-semibold tabular-nums opacity-90">
          {t('scanDispatch.group.meta', {
            count: count ?? group.count,
            amount: formatMoney(cod ?? group.cod),
          })}
        </span>
      </header>
      {children}
    </section>
  )
}

function ScanLineRow({
  item,
  recent,
  fixing,
  onRemove,
  onRetry,
  onFix,
  onFixed,
  readOnly,
}: {
  item: ScanItem
  recent?: boolean
  fixing?: boolean
  onRemove?: () => void
  onRetry?: () => void
  onFix?: () => void
  onFixed?: (item: ScanItem, opts?: { settled?: boolean; reverted?: boolean }) => void
  readOnly?: boolean
}) {
  const { t } = useI18n()
  const carrierName = item.carrier?.name ?? ''
  const failed = item.status === 'FAILED'
  const sent = item.status === 'SENT'
  const sendingNow = item.status === 'SENDING'
  const error = failed || item.issue?.severity === 'error'
  const warn = !error && item.issue?.severity === 'warn'
  const tone: ScanTone = error ? 'err' : warn ? 'warn' : 'ok'
  const reason = failed
    ? t('scanDispatch.failed.line', { carrier: carrierName, reason: oneLine(item.lastError ?? '') })
    : item.issue
      ? issueText(t, item.issue, carrierName)
      : null
  const fixable = failed || isFixable(item.issue)

  return (
    <div
      className={cn(
        'rounded-lg border text-[13px]',
        sent ? 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900' : TONE_PANEL[tone],
        recent && 'ring-2 ring-emerald-500',
      )}
    >
      <div className="flex items-center gap-3 px-3 py-2">
        {sendingNow ? (
          <Spinner className="size-5 shrink-0 text-neutral-500" />
        ) : error ? (
          <XCircle className="size-5 shrink-0 text-red-600" aria-hidden />
        ) : warn ? (
          <AlertTriangle className="size-5 shrink-0 text-amber-600" aria-hidden />
        ) : (
          <CheckCircle2 className="size-5 shrink-0 text-emerald-600" aria-hidden />
        )}
        <span className="w-16 shrink-0 font-mono font-semibold">#{cleanRef(item.ref)}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{item.customerName}</div>
          <div className="truncate text-[12px] opacity-70">
            {item.governorate ?? '—'}
            {sendingNow ? ` · ${t('scanDispatch.line.sending', { carrier: carrierName })}` : ''}
            {sent && item.trackingNumber ? ` · ${t('scanDispatch.line.tracking', { tracking: item.trackingNumber })}` : ''}
          </div>
        </div>
        <span className={cn('shrink-0 font-bold', recent ? 'text-xl' : 'text-[12px]')}>{bagsFormat(t, item.bags)}</span>
        <span className="w-28 shrink-0 text-end font-medium tabular-nums">
          {item.cod > 0 ? t('scanDispatch.line.cod', { amount: formatMoney(item.cod) }) : t('scanDispatch.line.noCod')}
        </span>
        {!readOnly && !sent && onRemove ? (
          <button
            type="button"
            className="shrink-0 rounded p-1 opacity-70 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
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
      {reason ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-current/15 px-3 py-2">
          <span className="min-w-0 flex-1 text-[13px] font-semibold">{reason}</span>
          {!readOnly && fixable && onFix ? (
            <Button type="button" size="sm" variant="secondary" onClick={onFix}>
              <Pencil />
              {t('scanDispatch.fix')}
            </Button>
          ) : null}
          {!readOnly && failed && onRetry ? (
            <Button type="button" size="sm" variant="secondary" onClick={onRetry}>
              <RotateCcw />
              {t('scanDispatch.retry')}
            </Button>
          ) : null}
        </div>
      ) : null}
      {!readOnly && fixing && fixable && onFix && onFixed ? <FixForm item={item} onSaved={onFixed} onCancel={onFix} /> : null}
    </div>
  )
}

/** Fix what is wrong (phone, address, zone) without leaving the modal. */
function FixForm({
  item,
  onSaved,
  onCancel,
}: {
  item: ScanItem
  onSaved: (item: ScanItem, opts?: { settled?: boolean; reverted?: boolean }) => void
  onCancel: () => void
}) {
  const { t } = useI18n()
  const { token } = useAuth()
  const [phone, setPhone] = useState(item.customerPhone)
  const [gov, setGov] = useState(item.governorate ?? '')
  const [city, setCity] = useState(item.city ?? '')
  const [address, setAddress] = useState(item.address)
  const scope = useQueryScope()
  // Délégation suggestions: the carrier's divisions, filtered by the chosen gouvernorat (as on the confirmation screen).
  const divisionsQ = useQuery({
    queryKey: scope ? queryKeys.config.settings(scope, 'shipperDivisions') : ['config', 'shipperDivisions', 'idle'],
    queryFn: () => fetchShipperDivisions(token!),
    enabled: Boolean(token && scope),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  })
  const divisions = divisionsQ.data
  const parent = divisions?.level1.find((r) => r.name.toLowerCase() === gov.trim().toLowerCase())
  const delegationOptions = divisions
    ? (parent ? divisions.level2.filter((r) => r.parent_id === parent.id) : divisions.level2).map((r) => r.name)
    : []
  const listId = `scan-fix-delegations-${item.orderId}`

  // Optimistic: the line turns green and the form closes at once; the server answer replaces it, a refusal restores it.
  function save() {
    if (!token) return
    const next = { phone: phone.trim(), gov, city: city.trim(), address: address.trim() }
    onSaved({
      ...item,
      customerPhone: next.phone,
      governorate: next.gov || null,
      city: next.city || null,
      address: next.address,
      issue: null,
    })
    toast.success(t('scanDispatch.fix.saved'))
    void patchScanItem(token, item.orderId, {
      customerPhone: next.phone,
      shippingGov: next.gov,
      shippingCity: next.city,
      shippingAddress: next.address,
    })
      .then((res) => onSaved(res.item, { settled: true }))
      .catch((e) => {
        onSaved(item, { settled: true, reverted: true })
        toast.error(e instanceof Error && e.message ? e.message : t('scanDispatch.fix.error'))
      })
  }

  return (
    <div className="grid gap-3 border-t border-current/15 bg-white/70 p-3 text-neutral-900 dark:bg-neutral-900/70 dark:text-neutral-100 sm:grid-cols-2">
      <p className="text-[12px] font-semibold sm:col-span-2">{t('scanDispatch.fix.title', { ref: cleanRef(item.ref) })}</p>
      <label className="space-y-1 text-[12px] font-medium">
        {t('scanDispatch.fix.phone')}
        <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
      </label>
      <div className="space-y-1 text-[12px] font-medium">
        {t('scanDispatch.fix.gov')}
        <FilterSelect className="w-full text-[13px]" aria-label={t('scanDispatch.fix.gov')} value={gov} onValueChange={setGov}>
          {TN_GOVERNORATES.map((g) => (
            <FilterSelectItem key={g} value={g}>
              {g}
            </FilterSelectItem>
          ))}
        </FilterSelect>
      </div>
      <label className="space-y-1 text-[12px] font-medium">
        {t('scanDispatch.fix.city')}
        <Input
          value={city}
          onChange={(e) => setCity(e.target.value)}
          list={delegationOptions.length ? listId : undefined}
          dir="auto"
        />
        {delegationOptions.length ? (
          <datalist id={listId}>
            {delegationOptions.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        ) : null}
      </label>
      <label className="space-y-1 text-[12px] font-medium">
        {t('scanDispatch.fix.address')}
        <Input value={address} onChange={(e) => setAddress(e.target.value)} />
      </label>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          {t('scanDispatch.fix.cancel')}
        </Button>
        <Button type="button" size="sm" onClick={save}>
          {t('scanDispatch.fix.save')}
        </Button>
      </div>
    </div>
  )
}

// ——————————————————————————— step 2: send ———————————————————————————

function SendStepView({
  state,
  summary,
  groups,
  resultView,
  sending,
  progress,
}: {
  state: ScanState
  summary: BatchSummary
  groups: CarrierGroup[]
  resultView: boolean
  sending: boolean
  progress: { done: number; total: number } | null
}) {
  const { t } = useI18n()

  if (sending) {
    const pct = progress && progress.total ? (progress.done / progress.total) * 100 : 0
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-5 px-8 py-10 text-center" role="status">
        <Truck className="size-10 text-neutral-500" aria-hidden />
        <h3 className="text-3xl font-bold tabular-nums">
          {progress ? t(progress.total === 1 ? 'scanDispatch.progress.one' : 'scanDispatch.progress', { done: progress.done, total: progress.total }) : t('scanDispatch.confirm.sending')}
        </h3>
        <div className="h-2 w-full max-w-md overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
          <div className="h-full rounded-full bg-emerald-500 transition-[width]" style={{ width: `${pct}%` }} />
        </div>
        <p className="text-[13px] text-neutral-500">{t('scanDispatch.confirm.keepOpen')}</p>
      </div>
    )
  }

  if (resultView) {
    const failedLines = state.items.filter((i) => i.status === 'FAILED' || (i.status === 'SCANNED' && i.issue?.severity === 'error'))
    const sentLines = state.items.filter((i) => i.status === 'SENT')
    const hasErrors = failedLines.length > 0
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="shrink-0 space-y-1 px-6 py-6 text-center">
          <h3 className={cn('text-4xl font-extrabold tracking-tight', hasErrors ? 'text-neutral-900 dark:text-neutral-50' : 'text-emerald-600')}>
            {resultHeadline(t, summary)}
          </h3>
          {hasErrors ? <p className="text-[14px] text-neutral-500">{t('scanDispatch.result.failedHint')}</p> : null}
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-3">
          {failedLines.length > 0 ? (
            <div className="space-y-2">
              {failedLines.map((i) => (
                <ScanLineRow key={i.orderId} item={i} readOnly />
              ))}
            </div>
          ) : null}
          {groupByCarrier(sentLines).map((g) => (
            <CarrierSection key={g.key} group={g}>
              {g.items.map((i) => (
                <ScanLineRow key={i.orderId} item={i} readOnly />
              ))}
            </CarrierSection>
          ))}
        </div>
      </div>
    )
  }

  // Confirmation: one screen, no surprises. Each carrier gets its own group and its own bordereau.
  const sendGroups = groups.filter((g) => g.summary.ready > 0)
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-8 py-8">
      <div className="space-y-2 text-center">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">{t('scanDispatch.confirm.title')}</h3>
        <div className="text-4xl font-extrabold tracking-tight">
          {t('scanDispatch.confirm.summary', { count: summary.ready })}
        </div>
        <div className="text-2xl font-bold tabular-nums">{t('scanDispatch.confirm.cod', { amount: formatMoney(summary.readyCod) })}</div>
      </div>
      <div className="mx-auto w-full max-w-2xl space-y-3">
        {sendGroups.map((g) => (
          <CarrierSection key={g.key} group={g} count={g.summary.ready} cod={g.summary.readyCod} />
        ))}
      </div>
      <div className="mx-auto w-full max-w-2xl space-y-2 text-center">
        {summary.blocked > 0 ? (
          <p className="rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-[14px] font-semibold text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100">
            {summary.blocked === 1
              ? t('scanDispatch.confirm.errors.one')
              : t('scanDispatch.confirm.errors', { count: summary.blocked })}
          </p>
        ) : null}
        {summary.changed > 0 ? (
          <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-[13px] font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
            {t('scanDispatch.confirm.changed', { count: summary.changed })}
          </p>
        ) : null}
      </div>
    </div>
  )
}

// ——————————————————————————— footer: one primary button per step ———————————————————————————

function StepFooter({
  step,
  askResume,
  summary,
  hasLabelOrders,
  resultView,
  sending,
  bordereaux,
  busy,
  onNext,
  onBack,
  onConfirm,
  onPrintBordereau,
  onPrintAll,
  onPrintLabels,
  onFinish,
}: {
  step: ScanStep
  askResume: boolean
  summary: BatchSummary
  hasLabelOrders: boolean
  resultView: boolean
  sending: boolean
  bordereaux: ScanState['bordereaux']
  busy: Busy | null
  onNext: () => void
  onBack: () => void
  onConfirm: () => void
  onPrintBordereau: (id: string) => void
  onPrintAll: () => void
  onPrintLabels: () => void
  onFinish: () => void
}) {
  const { t } = useI18n()
  if (askResume) return null
  const primary = 'h-12 min-w-44 px-6 text-base'

  let left: React.ReactNode = null
  let right: React.ReactNode = null

  if (step === 1) {
    left =
      summary.blocked > 0 ? (
        <span className="text-[13px] font-semibold text-red-700 dark:text-red-300">
          {t(summary.blocked === 1 ? 'scanDispatch.step2.blocked.one' : 'scanDispatch.step2.blocked', { count: summary.blocked })}
        </span>
      ) : summary.ready === 0 ? (
        <span className="text-[13px] text-neutral-500">{t('scanDispatch.step2.none')}</span>
      ) : null
    right = (
      <Button type="button" size="lg" className={primary} disabled={summary.ready === 0} onClick={onNext}>
        {t('scanDispatch.next.count', { count: summary.ready })}
      </Button>
    )
  } else if (sending) {
    right = (
      <Button type="button" size="lg" className={primary} disabled loading>
        {t('scanDispatch.confirm.sending')}
      </Button>
    )
  } else if (resultView) {
    const hasErrors = summary.failed + summary.blocked > 0
    left = (
      <Button type="button" variant="ghost" size="lg" className="h-12" loading={busy === 'close'} onClick={onFinish}>
        {hasErrors ? t('scanDispatch.result.fixErrors') : t('scanDispatch.result.finish')}
      </Button>
    )
    right = (
      <div className="flex flex-wrap items-center justify-end gap-2">
        {hasLabelOrders ? (
          <Button type="button" variant="secondary" size="lg" className="h-12" loading={busy === 'labels'} onClick={onPrintLabels}>
            <Printer />
            {t('scanDispatch.printCarrierLabels')}
          </Button>
        ) : null}
        {bordereaux.length > 1 ? (
          <Button type="button" size="lg" className={primary} loading={busy === 'bordAll'} onClick={onPrintAll}>
            <Printer />
            {t('scanDispatch.printAllBordereaux')}
          </Button>
        ) : null}
        {bordereaux.length === 0 && summary.sent > 0 ? (
          // The bordereau is still being created: the button is there, waiting (never missing after a send).
          <Button type="button" size="lg" className={primary} disabled loading>
            <Printer />
            {t('scanDispatch.printBordereau')}
          </Button>
        ) : null}
        {bordereaux.map((b) => (
          <Button
            key={b.id}
            type="button"
            size="lg"
            variant={bordereaux.length > 1 ? 'secondary' : undefined}
            className={bordereaux.length > 1 ? 'h-12' : primary}
            loading={busy === `bord:${b.id}`}
            onClick={() => onPrintBordereau(b.id)}
          >
            <Printer />
            {bordereaux.length > 1
              ? t('scanDispatch.printBordereauCarrier', { carrier: b.carrierName ?? b.code })
              : t('scanDispatch.printBordereau')}
          </Button>
        ))}
      </div>
    )
  } else {
    left = (
      <Button type="button" variant="secondary" size="lg" className="h-12" disabled={busy === 'send'} onClick={onBack}>
        {t('scanDispatch.back')}
      </Button>
    )
    right = (
      <Button
        type="button"
        size="lg"
        className={primary}
        disabled={summary.ready === 0 || busy !== null}
        loading={busy === 'send'}
        onClick={onConfirm}
      >
        <Truck />
        {t('scanDispatch.confirm.button', { count: summary.ready })}
      </Button>
    )
  }

  return (
    <div className="flex shrink-0 items-center justify-between gap-3 border-t border-neutral-200 bg-card px-5 py-3 dark:border-neutral-800">
      <div className="min-w-0">{left}</div>
      <div className="shrink-0">{right}</div>
    </div>
  )
}
