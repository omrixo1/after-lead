import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Camera, CheckCircle2, Printer, ScanLine, Truck, WifiOff, X, XCircle } from 'lucide-react'

import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Input,
  PageHeader,
  Skeleton,
  Spinner,
  toast,
} from '@afterlead/ui'
import { formatMoney } from '@afterlead/shared'

import { useAuth } from '@/auth/auth-context'
import { QrCameraPane } from '@/components/scan/QrCameraPane'
import { ShipPageSkeleton } from '@/components/skeletons/page-skeletons'
import { useInventorySettingsQuery } from '@/lib/config-queries'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import {
  deleteScanItem,
  fetchScanIndex,
  fetchScanMissing,
  fetchScanPrinted,
  fetchScanState,
  fetchScanToPrint,
  postScan,
  postScanClose,
  postScanRetry,
  postScanSend,
  type ScanResult,
  type ScanState,
} from '@/lib/scan-dispatch-api'
import { scanBeep } from '@/lib/scan-sounds'
import { openManifestsPdf, openPendingPdfTab, printLabelsFromClick } from '@/lib/shipping-api'
import { useQueryScope } from '@/lib/use-query-scope'
import { useStoreScope } from '@/lib/use-store-scope'
import { cn } from '@/lib/utils'
import { CarrierSection, ScanLineRow, TONE_PANEL } from '@/pages/orders/ship-parts'
import {
  applyScanResult,
  BIG_FORMAT_MS,
  cleanRef,
  groupByCarrier,
  isActivatable,
  isResultView,
  removeScanItem,
  replaceScanItem,
  resolveLocalScan,
  resultHeadline,
  sameScanOutcome,
  ScannerGuard,
  scanFeedback,
  sendProgress,
  summarizeItems,
  type ScanBanner,
  type ScanNote,
  type ScanTone,
} from '@/pages/orders/label-scan-view'

const TONE_FLASH: Record<ScanTone, string> = {
  ok: 'bg-emerald-500',
  warn: 'bg-amber-500',
  err: 'bg-red-500',
}

/** Scans are ignored when the camera reads the same code twice in a row within this window. */
const CAMERA_REPEAT_MS = 2500
const FLASH_MS = 550

type Note = ScanNote & { key: number }
type Busy = 'print' | 'send' | 'retry' | 'close' | 'resume' | 'bord'

function newSendKey(): string {
  try {
    return crypto.randomUUID()
  } catch {
    return `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`
  }
}

/**
 * « Expédition › Expédier »: ONE page, three steps from top to bottom — 1 Imprimer (every label not printed yet, one
 * button) → 2 Scanner (the field is always focused) → 3 Envoyer (the button states what it will do: that is the
 * confirmation). The batch lives on the server: a refresh, a closed tab or a lost network never loses work, and a send
 * keeps running without the page.
 */
export function ShipPage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { boutiqueId } = useStoreScope()
  const inventoryQ = useInventorySettingsQuery(token, scope)
  const parcelOnly = inventoryQ.data?.reservationMode === 'PARCEL_ONLY'
  const active = Boolean(token && scope && parcelOnly)

  const stateKey = useMemo(() => (scope ? queryKeys.orders.scanDispatch(scope) : null), [scope])
  const indexKey = useMemo(() => (scope ? queryKeys.orders.scanIndex(scope) : null), [scope])
  const missingKey = useMemo(() => (scope ? queryKeys.orders.scanMissing(scope) : null), [scope])
  const toPrintKey = useMemo(() => (scope ? queryKeys.orders.scanToPrint(scope) : null), [scope])
  const printedKey = useMemo(() => (scope ? queryKeys.orders.scanPrinted(scope) : null), [scope])

  const stateQ = useQuery({
    queryKey: stateKey ?? ['orders', 'scanDispatch', 'idle'],
    queryFn: () => fetchScanState(token!),
    enabled: active && Boolean(stateKey),
    staleTime: 0,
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

  // The printed labels, loaded once: a scan is answered from them at once (sound, flash, line); the server confirms.
  const indexQ = useQuery({
    queryKey: indexKey ?? ['orders', 'scanIndex', 'idle'],
    queryFn: () => fetchScanIndex(token!),
    enabled: active && Boolean(indexKey),
    staleTime: 0,
  })
  const toPrintQ = useQuery({
    queryKey: toPrintKey ?? ['orders', 'scanToPrint', 'idle'],
    queryFn: () => fetchScanToPrint(token!),
    enabled: active && Boolean(toPrintKey),
    staleTime: 0,
    refetchOnWindowFocus: true,
  })
  const [showMissing, setShowMissing] = useState(false)
  const missingQ = useQuery({
    queryKey: missingKey ?? ['orders', 'scanMissing', 'idle'],
    queryFn: () => fetchScanMissing(token!),
    enabled: active && showMissing && Boolean(missingKey),
    staleTime: 0,
  })
  const [reprintOpen, setReprintOpen] = useState(false)
  const printedQ = useQuery({
    queryKey: printedKey ?? ['orders', 'scanPrinted', 'idle'],
    queryFn: () => fetchScanPrinted(token!),
    enabled: active && reprintOpen && Boolean(printedKey),
    staleTime: 0,
  })

  const stateRef = useRef<ScanState | undefined>(undefined)
  stateRef.current = state
  const indexRef = useRef(indexQ.data?.entries)
  indexRef.current = indexQ.data?.entries
  /** Orders added on screen whose server confirmation is still on its way. */
  const consumed = useRef(new Set<string>())

  const [code, setCode] = useState('')
  const [cameraOn, setCameraOn] = useState(false)
  const [flash, setFlash] = useState<{ tone: ScanTone; n: number; fading: boolean } | null>(null)
  const [banner, setBanner] = useState<ScanBanner | null>(null)
  const [recentId, setRecentId] = useState<string | null>(null)
  const [notes, setNotes] = useState<Note[]>([])
  const [fixingId, setFixingId] = useState<string | null>(null)
  const [busy, setBusy] = useState<Busy | null>(null)
  const [resumed, setResumed] = useState<number | null>(null)

  const inputRef = useRef<HTMLInputElement>(null)
  const chain = useRef<Promise<void>>(Promise.resolve())
  const seq = useRef(0)
  const recentTimer = useRef<number | null>(null)
  const flashTimers = useRef<number[]>([])
  const lastCamera = useRef<{ code: string; at: number }>({ code: '', at: 0 })
  /** One intent = one key: a double click on « Envoyer » reuses it, so it can only send once. */
  const sendKey = useRef<string | null>(null)
  const confirming = useRef(false)
  const guard = useRef(new ScannerGuard())
  /** Tab opened from the click on « Envoyer »: the bordereau PDF goes in it once the send is done. */
  const bordTab = useRef<Window | null>(null)
  const awaitingBordereau = useRef(false)

  const items = state?.items ?? []
  const summary = useMemo(() => summarizeItems(items), [items])
  const carriers = state?.carriers ?? []
  const multiCarrier = carriers.length > 1
  const groups = useMemo(() => groupByCarrier(items), [items])
  const sending = Boolean(state?.sending)
  const resultView = state ? isResultView(state) : false
  const locked = sending || resultView
  const progress = state ? sendProgress(state) : null
  const bordereaux = state?.bordereaux ?? []
  const testMode = items.some((i) => carriers.find((c) => c.id === i.carrier?.id)?.testMode)
  const toPrint = toPrintQ.data
  const toPrintCount = toPrint?.orderIds.length ?? 0

  const focusScan = useCallback(() => {
    window.setTimeout(() => inputRef.current?.focus(), 0)
  }, [])

  // The scan field is the only thing the packer needs: focused on arrival, when the page is shown again and when a
  // finished send is closed.
  useEffect(() => {
    if (state && !locked) focusScan()
  }, [Boolean(state), locked, focusScan]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    window.addEventListener('focus', focusScan)
    return () => window.removeEventListener('focus', focusScan)
  }, [focusScan])

  // A batch found on arrival (refresh, other tab): taken over, said once.
  const resumedChecked = useRef(false)
  useEffect(() => {
    if (!state || resumedChecked.current) return
    resumedChecked.current = true
    const open = state.items.filter((i) => i.status !== 'SENT').length
    if (open > 0 && !isResultView(state)) setResumed(open)
  }, [state])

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

  const refreshAll = useCallback(async () => {
    const keys = [missingKey, indexKey, toPrintKey, printedKey]
    for (const key of keys) if (key) void qc.invalidateQueries({ queryKey: key })
    if (stateKey) await qc.invalidateQueries({ queryKey: stateKey })
  }, [qc, stateKey, missingKey, indexKey, toPrintKey, printedKey])

  const pushNote = useCallback((note: ScanNote) => {
    seq.current += 1
    setNotes((prev) => [{ ...note, key: seq.current }, ...prev].slice(0, 6))
  }, [])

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

  /** Sound + flash + banner + line highlight for one scan outcome. */
  const present = useCallback(
    (res: ScanResult) => {
      const fb = scanFeedback(t, res)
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
            setState((prev) => applyScanResult(prev, res))
            return
          }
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
    if (locked) return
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

  // A send finished: the orders list is out of date.
  const wasSending = useRef(false)
  useEffect(() => {
    if (!state) return
    if (wasSending.current && !state.sending) void qc.invalidateQueries({ queryKey: ['orders'] })
    wasSending.current = state.sending
  }, [state, qc])

  // The send started HERE is done: the bordereau (one PDF for all carriers) opens in the tab opened by the click.
  useEffect(() => {
    if (!awaitingBordereau.current || !state || !token || state.sending) return
    if (!resultView) return
    if (bordereaux.length === 0) {
      // Nothing reached a carrier: no bordereau to wait for.
      if (summary.sent === 0) {
        bordTab.current?.close()
        bordTab.current = null
        awaitingBordereau.current = false
      }
      return
    }
    awaitingBordereau.current = false
    const tab = bordTab.current
    bordTab.current = null
    void openManifestsPdf(
      token,
      bordereaux.map((b) => b.id),
      tab,
    ).catch((e) => {
      tab?.close()
      toast.error(e instanceof Error && e.message ? e.message : t('ship.sent.error'))
    })
  }, [state, token, resultView, bordereaux, summary.sent, t])

  async function guarded<T>(kind: Busy, fn: () => Promise<T>, errorKey: MessageKey): Promise<T | undefined> {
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

  // ——— 1 · print ———

  function onPrint(ids: string[]) {
    if (!token || ids.length === 0 || busy) return
    setBusy('print')
    void printLabelsFromClick(token, ids)
      .then((res) => {
        toast.success(res.message || t('shippingUi.print.pdfOpened', { count: res.count ?? ids.length }))
        return refreshAll()
      })
      .catch((e) => toast.error(e instanceof Error && e.message ? e.message : t('ship.print.error')))
      .finally(() => {
        setBusy(null)
        focusScan()
      })
  }

  // ——— 2 · scan ———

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
    const res = await guarded('retry', () => postScanRetry(token, { orderId }), 'scanDispatch.retryError')
    if (res) {
      // A new confirmation: the key of the previous send would answer with the job that already ran.
      sendKey.current = null
      await refreshAll()
    }
    focusScan()
  }

  async function onStartOver() {
    if (!token) return
    const res = await guarded('resume', () => postScanClose(token, { discard: true }), 'ship.scan.startOverError')
    if (!res) return
    setResumed(null)
    setNotes([])
    setBanner(null)
    await refreshAll()
    focusScan()
  }

  // ——— 3 · send ———

  function onSend() {
    if (summary.ready === 0) return
    startSend()
  }

  function startSend() {
    if (!token || confirming.current) return
    // A scanner's Enter must never confirm a send.
    if (guard.current.isBlocked(Date.now())) return
    confirming.current = true
    if (!sendKey.current) sendKey.current = newSendKey()
    // Opened from the click so the browser lets it through; the bordereau goes in once the send is done.
    bordTab.current?.close()
    bordTab.current = openPendingPdfTab()
    awaitingBordereau.current = true
    setBusy('send')
    postScanSend(token, { sendKey: sendKey.current })
      .then(() => refreshAll())
      .catch((e) => {
        bordTab.current?.close()
        bordTab.current = null
        awaitingBordereau.current = false
        toast.error(e instanceof Error && e.message ? e.message : t('scanDispatch.sendError'))
        return refreshAll()
      })
      .finally(() => {
        confirming.current = false
        setBusy(null)
      })
  }

  function onReprintBordereau() {
    if (!token || bordereaux.length === 0) return
    const tab = openPendingPdfTab()
    setBusy('bord')
    void openManifestsPdf(
      token,
      bordereaux.map((b) => b.id),
      tab,
    )
      .catch((e) => {
        tab?.close()
        toast.error(e instanceof Error && e.message ? e.message : t('ship.sent.error'))
      })
      .finally(() => setBusy(null))
  }

  /** « Terminer »: the sent lines go to the history; the lines in error move to a new, small batch. */
  async function onFinish() {
    if (!token) return
    const res = await guarded('close', () => postScanClose(token), 'scanDispatch.result.finishError')
    if (!res) return
    sendKey.current = null
    setNotes([])
    setBanner(null)
    await refreshAll()
    focusScan()
  }

  /** After a send: the parcels fixed since go to a new batch and are sent right away (the button text is the confirmation). */
  async function onSendFixed() {
    if (!token || guard.current.isBlocked(Date.now())) return
    const res = await guarded('close', () => postScanClose(token), 'scanDispatch.result.finishError')
    if (!res) return
    sendKey.current = null
    setNotes([])
    setBanner(null)
    startSend()
  }

  // ——— keyboard: a scanner can never press a button ———

  function onKeyDownCapture(e: React.KeyboardEvent) {
    const blocked = guard.current.onKey(e.key, Date.now())
    if (blocked && isActivatable(e.target)) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  function onKeyUpCapture(e: React.KeyboardEvent) {
    if ((e.key === 'Enter' || e.key === ' ') && guard.current.isBlocked(Date.now()) && isActivatable(e.target)) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  if (inventoryQ.isSuccess && !parcelOnly) {
    return (
      <div className="mx-auto max-w-2xl space-y-3 p-6 text-center">
        <p className="text-sm text-neutral-600 dark:text-neutral-300">{t('ship.parcelOnly')}</p>
        <Link to="/app/orders" className="text-sm font-medium text-primary hover:underline">
          {t('ship.backToOrders')}
        </Link>
      </div>
    )
  }

  if (!state || stateQ.isPending || !inventoryQ.isSuccess) {
    return (
      <div className="p-4">
        {stateQ.isError ? <p className="text-sm text-red-600">{t('scanDispatch.offline')}</p> : <ShipPageSkeleton />}
      </div>
    )
  }

  const offline = stateQ.isError
  const failedLines = items.filter(
    (i) => i.status === 'FAILED' || (i.status === 'SCANNED' && i.issue?.severity === 'error'),
  )
  const sentLines = items.filter((i) => i.status === 'SENT')
  // Lines fixed after a send (no longer in error, not sent yet): shown so nothing disappears from the list.
  const fixedLines = items.filter((i) => i.status !== 'SENT' && !failedLines.includes(i))
  const readyGroups = groups.filter((g) => g.summary.ready > 0)

  return (
    <div
      className="relative mx-auto flex min-h-full w-full max-w-4xl flex-col gap-4 p-4"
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

      <PageHeader
        title={t('ship.title')}
        help={t('ship.subtitle')}
        meta={
          testMode ? (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
              {t('scanDispatch.testMode')}
            </span>
          ) : null
        }
      />

      {offline ? (
        <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-[13px] font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          <WifiOff className="size-4" aria-hidden />
          {t('scanDispatch.offline')}
        </div>
      ) : null}

      {/* ——— 1 · IMPRIMER ——— */}
      <StepCard n={1} title={t('ship.step1')} done={!locked && toPrintQ.isSuccess && toPrintCount === 0 && state.printedCount > 0}>
        {toPrintQ.isPending ? (
          <p className="text-sm text-neutral-500">{t('ship.print.loading')}</p>
        ) : toPrintCount > 0 ? (
          <div className="space-y-2">
            <Button
              type="button"
              size="lg"
              className="h-16 w-full text-lg font-bold"
              disabled={locked || busy !== null}
              loading={busy === 'print'}
              onClick={() => onPrint(toPrint!.orderIds)}
            >
              <Printer />
              {t(toPrintCount === 1 ? 'ship.print.button.one' : 'ship.print.button', { count: toPrintCount })}
            </Button>
            <p className="text-[13px] text-neutral-500">
              {t('ship.print.hint')}
              {toPrint!.reprintCount > 0 ? ` ${t('ship.print.reprintCount', { count: toPrint!.reprintCount })}` : ''}
            </p>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-[15px] font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="size-5" aria-hidden />
            {state.printedCount > 0
              ? t('ship.print.done', { count: state.printedCount })
              : t('ship.print.nothing')}
          </p>
        )}
        <button
          type="button"
          className="mt-2 text-[13px] font-medium text-neutral-600 underline-offset-2 hover:underline dark:text-neutral-300"
          disabled={locked}
          onClick={() => setReprintOpen(true)}
        >
          {t('ship.print.reprintLink')}
        </button>
      </StepCard>

      {/* ——— 2 · SCANNER ——— */}
      <StepCard
        n={2}
        title={t('ship.step2')}
        aside={
          <div className="flex items-center gap-4">
            <span className="text-2xl font-extrabold tabular-nums" aria-live="polite">
              {t('ship.scan.counter', { scanned: state.scannedCount, total: Math.max(state.scannedCount, state.printedCount + sentLines.length) })}
            </span>
            <button
              type="button"
              className="text-[13px] font-medium underline-offset-2 hover:underline"
              onClick={() => setShowMissing((v) => !v)}
            >
              {showMissing ? t('scanDispatch.missing.back') : t('scanDispatch.missing.link')}
            </button>
          </div>
        }
      >
        {resumed ? (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-[13px] dark:border-neutral-800 dark:bg-neutral-900">
            <span>{t('ship.scan.resumed', { count: resumed })}</span>
            <button
              type="button"
              className="font-medium underline-offset-2 hover:underline"
              disabled={busy === 'resume'}
              onClick={() => void onStartOver()}
            >
              {t('ship.scan.startOver')}
            </button>
          </div>
        ) : null}

        <form onSubmit={onSubmitScan} className="flex items-center gap-2">
          <Input
            ref={inputRef}
            value={code}
            disabled={locked}
            onChange={(e) => setCode(e.target.value)}
            placeholder={t('scanDispatch.scan.placeholder')}
            aria-label={t('scanDispatch.scan.label')}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            className="h-16 flex-1 font-mono text-xl"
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
            className="h-16"
            disabled={locked}
            aria-pressed={cameraOn}
            onClick={() => {
              setCameraOn((v) => !v)
              focusScan()
            }}
          >
            <Camera />
            {cameraOn ? t('scanDispatch.scan.cameraOff') : t('scanDispatch.scan.camera')}
          </Button>
        </form>
        <p className="mt-1.5 text-[12px] text-neutral-500">{t('ship.scan.hint')}</p>
        {cameraOn ? (
          <QrCameraPane
            active={cameraOn}
            elementId="ship-scan-camera"
            onDecode={onCameraDecode}
            className="mx-auto mt-3 max-h-56 max-w-sm overflow-hidden rounded-lg"
          />
        ) : null}

        {banner && !locked ? (
          <div
            role="status"
            className={cn(
              'mt-3 rounded-xl border-2 px-5 py-4 text-center animate-in fade-in zoom-in-95',
              TONE_PANEL[banner.tone],
            )}
          >
            <div className={cn('font-extrabold leading-tight tracking-tight', banner.tone === 'ok' ? 'text-5xl' : 'text-2xl')}>
              {banner.title}
            </div>
            {banner.detail ? <div className="mt-1 text-[14px] font-medium opacity-80">{banner.detail}</div> : null}
          </div>
        ) : null}

        <div className="mt-3 space-y-2" aria-live="polite">
          {showMissing ? (
            <div className="space-y-2">
              <h3 className="text-[13px] font-semibold">
                {t('scanDispatch.missing.title', { count: missingQ.data?.total ?? 0 })}
              </h3>
              {missingQ.isPending ? (
                <Spinner className="size-5 text-neutral-500" />
              ) : missingQ.isError ? (
                <p className="text-sm text-red-600">{t('scanDispatch.missing.error')}</p>
              ) : !missingQ.data || missingQ.data.items.length === 0 ? (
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
                    onClick={() => setNotes((prev) => prev.filter((x) => x.key !== n.key))}
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                </div>
              ))}
              {items.length === 0 && notes.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-8 text-neutral-500">
                  <ScanLine className="size-8" aria-hidden />
                  <p className="text-sm">{state.printedCount === 0 ? t('ship.scan.needPrint') : t('ship.scan.empty')}</p>
                </div>
              ) : null}
              {resultView ? (
                <>
                  {failedLines.map((i) => (
                    <ScanLineRow
                      key={i.orderId}
                      item={i}
                      fixing={fixingId === i.orderId}
                      onRetry={() => void onRetryLine(i.orderId)}
                      onRemove={() => void onRemove(i.orderId)}
                      onFix={() => setFixingId((cur) => (cur === i.orderId ? null : i.orderId))}
                      onFixed={(item, opts) => {
                        setState((prev) => replaceScanItem(prev, item))
                        if (!opts?.settled) setFixingId(null)
                      }}
                    />
                  ))}
                  {fixedLines.map((i) => renderLine(i.orderId))}
                  {multiCarrier
                    ? groupByCarrier(sentLines).map((g) => (
                        <CarrierSection key={g.key} group={g}>
                          {g.items.map((i) => (
                            <ScanLineRow key={i.orderId} item={i} readOnly />
                          ))}
                        </CarrierSection>
                      ))
                    : sentLines.map((i) => <ScanLineRow key={i.orderId} item={i} readOnly />)}
                </>
              ) : multiCarrier ? (
                groups.map((g) => (
                  <CarrierSection key={g.key} group={g}>
                    {g.items.map((item) => renderLine(item.orderId))}
                  </CarrierSection>
                ))
              ) : (
                items.map((item) => renderLine(item.orderId))
              )}
            </>
          )}
        </div>
      </StepCard>

      {/* ——— 3 · ENVOYER (always in view) ——— */}
      <div className="sticky bottom-0 z-10 -mx-4 mt-auto border-t border-neutral-200 bg-card/95 px-4 py-3 backdrop-blur dark:border-neutral-800">
        <div className="mx-auto w-full max-w-4xl">
          <StepCard n={3} title={t('ship.step3')} flat>
            {sending ? (
              <div className="space-y-2 text-center" role="status">
                <div className="text-2xl font-bold tabular-nums">
                  {progress
                    ? t(progress.total === 1 ? 'scanDispatch.progress.one' : 'scanDispatch.progress', {
                        done: progress.done,
                        total: progress.total,
                      })
                    : t('ship.send.sending')}
                </div>
                <div className="mx-auto h-2 w-full max-w-md overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-[width]"
                    style={{ width: `${progress && progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
                  />
                </div>
                <p className="text-[12px] text-neutral-500">{t('ship.send.keepOpen')}</p>
              </div>
            ) : resultView ? (
              <div className="space-y-3">
                <h3
                  className={cn(
                    'text-center text-3xl font-extrabold tracking-tight',
                    summary.failed + summary.blocked > 0 ? '' : 'text-emerald-600',
                  )}
                >
                  {resultHeadline(t, summary)}
                </h3>
                {summary.failed + summary.blocked > 0 ? (
                  <p className="text-center text-[13px] text-neutral-500">{t('scanDispatch.result.failedHint')}</p>
                ) : null}
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {bordereaux.length === 0 && summary.sent > 0 ? (
                    <Button type="button" size="lg" className="h-12" disabled loading>
                      {t('ship.sent.waiting')}
                    </Button>
                  ) : null}
                  {bordereaux.length > 0 ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="lg"
                      className="h-12"
                      loading={busy === 'bord'}
                      onClick={onReprintBordereau}
                    >
                      <Printer />
                      {t('ship.sent.reprint')}
                    </Button>
                  ) : null}
                  <Button type="button" size="lg" className="h-12 px-6" loading={busy === 'close'} onClick={() => void (fixedLines.length > 0 && summary.failed + summary.blocked === 0 ? onSendFixed() : onFinish())}>
                    {summary.failed + summary.blocked > 0
                      ? t('ship.sent.fixErrors')
                      : fixedLines.length > 0
                        ? t('ship.sent.sendFixed', { count: fixedLines.length })
                        : t('ship.sent.finish')}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <Button
                  type="button"
                  size="lg"
                  className="h-16 w-full whitespace-normal text-lg font-bold"
                  disabled={summary.ready === 0 || busy !== null}
                  loading={busy === 'send'}
                  onClick={onSend}
                >
                  <Truck />
                  {sendLabel()}
                </Button>
                {multiCarrier && readyGroups.length > 1 ? (
                  <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[13px] text-neutral-600 dark:text-neutral-300">
                    {readyGroups.map((g) => (
                      <li key={g.key}>
                        <span className="font-semibold">{g.name}</span>
                        {' · '}
                        {t('ship.send.sentTo', { count: g.summary.ready, amount: formatMoney(g.summary.readyCod) })}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {summary.blocked > 0 ? (
                  <p className="text-center text-[13px] font-semibold text-red-700 dark:text-red-300">
                    {t(summary.blocked === 1 ? 'scanDispatch.step2.blocked.one' : 'scanDispatch.step2.blocked', {
                      count: summary.blocked,
                    })}
                  </p>
                ) : summary.ready === 0 ? (
                  <p className="text-center text-[13px] text-neutral-500">{t('ship.send.none')}</p>
                ) : null}
              </div>
            )}
          </StepCard>
        </div>
      </div>

      <ReprintDialog
        open={reprintOpen}
        onOpenChange={(open) => {
          setReprintOpen(open)
          if (!open) focusScan()
        }}
        query={printedQ}
        onPrint={(ids) => {
          setReprintOpen(false)
          onPrint(ids)
        }}
      />
    </div>
  )

  /** The button states what it will do: that is the confirmation. */
  function sendLabel(): string {
    const count = summary.ready
    const amount = formatMoney(summary.readyCod)
    if (readyGroups.length > 1) return t('ship.send.buttonAll', { carriers: readyGroups.length, count, amount })
    const name = readyGroups[0]?.name ?? carriers[0]?.name ?? ''
    if (!name) return t(count === 1 ? 'ship.send.buttonNoCarrier.one' : 'ship.send.buttonNoCarrier', { count, amount })
    return t(count === 1 ? 'ship.send.button.one' : 'ship.send.button', { count, carrier: name, amount })
  }

  function renderLine(orderId: string) {
    const item = items.find((i) => i.orderId === orderId)
    if (!item) return null
    return (
      <ScanLineRow
        key={item.orderId}
        item={item}
        recent={recentId === item.orderId}
        fixing={fixingId === item.orderId}
        onRemove={() => void onRemove(item.orderId)}
        onRetry={() => void onRetryLine(item.orderId)}
        onFix={() => setFixingId((cur) => (cur === item.orderId ? null : item.orderId))}
        onFixed={(next, opts) => {
          setState((prev) => replaceScanItem(prev, next))
          if (opts?.settled) return
          setFixingId(null)
          // The big red banner was about this very problem: it turns green once the line is fixed.
          const stillWrong = next.status === 'FAILED' || next.issue?.severity === 'error'
          if (!stillWrong) {
            setBanner((prev) =>
              prev && prev.tone === 'err'
                ? { tone: 'ok', title: t('scanDispatch.fix.saved'), detail: `#${cleanRef(next.ref)}` }
                : prev,
            )
          }
          focusScan()
        }}
      />
    )
  }
}

function StepCard({
  n,
  title,
  aside,
  done,
  flat,
  children,
}: {
  n: number
  title: string
  aside?: React.ReactNode
  done?: boolean
  flat?: boolean
  children: React.ReactNode
}) {
  return (
    <section
      className={cn(
        'rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900',
        flat && 'border-0 bg-transparent p-0 dark:bg-transparent',
      )}
    >
      <header className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 text-lg font-bold tracking-tight">
          <span
            className={cn(
              'flex size-7 items-center justify-center rounded-full text-[14px] font-bold',
              done ? 'bg-emerald-100 text-emerald-700' : 'bg-neutral-900 text-white dark:bg-neutral-50 dark:text-neutral-900',
            )}
          >
            {done ? <CheckCircle2 className="size-4" aria-hidden /> : n}
          </span>
          {title}
        </h2>
        {aside}
      </header>
      {children}
    </section>
  )
}

function ReprintDialog({
  open,
  onOpenChange,
  query,
  onPrint,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  query: {
    data?: { items: Array<{ orderId: string; ref: string; customerName: string; governorate: string | null; cod: number }>; total: number }
    isPending: boolean
    isError: boolean
  }
  onPrint: (ids: string[]) => void
}) {
  const { t } = useI18n()
  const [picked, setPicked] = useState<Set<string>>(new Set())
  useEffect(() => {
    if (!open) setPicked(new Set())
  }, [open])
  const rows = query.data?.items ?? []
  const toggle = (id: string, on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-2xl gap-4 sm:max-w-2xl">
        <DialogHeader className="px-5 pt-5">
          <DialogTitle>{t('ship.reprint.title')}</DialogTitle>
          <DialogDescription>{t('ship.reprint.hint')}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-5">
          {query.isPending ? (
            <div className="space-y-1.5" aria-busy>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-10 w-full rounded-lg" />
              ))}
            </div>
          ) : query.isError ? (
            <p className="text-sm text-red-600">{t('scanDispatch.missing.error')}</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-neutral-500">{t('ship.reprint.empty')}</p>
          ) : (
            <>
              <label className="flex items-center gap-2 px-1 text-[13px] font-medium">
                <Checkbox
                  checked={picked.size === rows.length}
                  onCheckedChange={(on) => setPicked(on === true ? new Set(rows.map((r) => r.orderId)) : new Set())}
                />
                {t('ship.reprint.selectAll')}
              </label>
              {rows.map((r) => (
                <label
                  key={r.orderId}
                  className="flex cursor-pointer items-center gap-3 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-[13px] dark:border-neutral-800 dark:bg-neutral-900"
                >
                  <Checkbox checked={picked.has(r.orderId)} onCheckedChange={(on) => toggle(r.orderId, on === true)} />
                  <span className="font-mono font-semibold">#{cleanRef(r.ref)}</span>
                  <span className="min-w-0 flex-1 truncate">{r.customerName}</span>
                  <span className="text-neutral-500">{r.governorate ?? '—'}</span>
                  <span className="tabular-nums">{formatMoney(r.cod)}</span>
                </label>
              ))}
            </>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            {t('ship.reprint.cancel')}
          </Button>
          <Button type="button" disabled={picked.size === 0} onClick={() => onPrint([...picked])}>
            <Printer />
            {t('ship.reprint.button', { count: picked.size })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
