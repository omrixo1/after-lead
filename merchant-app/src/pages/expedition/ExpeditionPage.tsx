import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Camera, ExternalLink, Printer, Truck, WifiOff } from 'lucide-react'

import { Button, ConfirmDialog, Input, PageHeader, Skeleton, Spinner, toast } from '@afterlead/ui'
import { formatMoney } from '@afterlead/shared'

import { useAuth } from '@/auth/auth-context'
import { AssignLivreurDialog } from '@/components/livreur/AssignLivreurDialog'
import { QrCameraPane } from '@/components/scan/QrCameraPane'
import { ExpeditionPageSkeleton } from '@/components/skeletons/page-skeletons'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useMediaQuery } from '@/hooks/use-media-query'
import { useInventorySettingsQuery } from '@/lib/config-queries'
import { fetchExpeditionPage } from '@/lib/expedition-api'
import { fetchOrderDetail } from '@/lib/orders-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useOrdersSse } from '@/lib/orders-queries'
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
  type ScanItem,
  type ScanResult,
  type ScanState,
} from '@/lib/scan-dispatch-api'
import { scanBeep } from '@/lib/scan-sounds'
import { printLabelsFromClick } from '@/lib/shipping-api'
import { EXPEDITION_WIDE_QUERY } from '@/lib/tunis-day'
import { useMyAccess } from '@/lib/use-my-access'
import { useQueryScope } from '@/lib/use-query-scope'
import { useStoreScope } from '@/lib/use-store-scope'
import { cn } from '@/lib/utils'
import {
  ExpeditionCounters,
  ReprintDialog,
  SendGroup,
  ToPrintSheet,
  ToScanSection,
  type CounterKey,
  type TodayFilterKey,
} from '@/pages/expedition/expedition-parts'
import { TodayColumn, type PendingSend, type TodayFilter } from '@/pages/expedition/TodayColumn'
import { ScanLineRow, TONE_PANEL } from '@/pages/orders/ship-parts'
import {
  applyScanResult,
  BIG_FORMAT_MS,
  cleanRef,
  groupByCarrier,
  isActivatable,
  removeScanItem,
  replaceScanItem,
  resolveLocalScan,
  sameScanOutcome,
  ScannerGuard,
  scanFeedback,
  sendProgress,
  summarizeItems,
  type ScanBanner,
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
const SETTLE_MAX_MS = 15_000
/** Cap « À envoyer » / « À scanner » preview rows before « Voir tout ». */
const STATION_PREVIEW = 10
/** Scan feedback ring: keep last N lines on screen (full batch still in state). */
const SCAN_RING = 20

type Busy = 'print' | 'send' | 'retry' | 'resume'

function newSendKey(): string {
  try {
    return crypto.randomUUID()
  } catch {
    return `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`
  }
}

/** Parcels the packer can still act on: scanned (maybe in error) — what is sending or sent lives on the right. */
const isLeftItem = (i: ScanItem) => i.status === 'SCANNED' || i.status === 'FAILED'

/**
 * « Expédition »: the whole day on one screen. Counters on top; on the left the scan station (scan → parcels grouped
 * by livreur → « Envoyer N → » per livreur); on the right « Aujourd'hui »: one card per livreur = its manifest, with
 * « Manifeste » and « Remis au livreur ». The scan batch lives on the server, so a refresh or a lost network never loses
 * work, and a send keeps running without the page.
 */
export function ExpeditionPage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [searchParams] = useSearchParams()
  const { boutiqueId } = useStoreScope()
  const { can, loaded: accessLoaded } = useMyAccess(token)
  const inventoryQ = useInventorySettingsQuery(token, scope)
  const wide = useMediaQuery(EXPEDITION_WIDE_QUERY)
  const canStation = can('delivery.manage') || can('orders.manage') || can('wms.pack')
  const canToday = can('manifests.view') || can('delivery.manage') || can('orders.manage')
  const canHandOver = can('manifests.manage')
  const highlightManifestId = searchParams.get('manifest')

  const stateKey = useMemo(() => (scope ? queryKeys.orders.scanDispatch(scope) : null), [scope])
  const indexKey = useMemo(() => (scope ? queryKeys.orders.scanIndex(scope) : null), [scope])
  const missingKey = useMemo(() => (scope ? queryKeys.orders.scanMissing(scope) : null), [scope])
  const toPrintKey = useMemo(() => (scope ? queryKeys.orders.scanToPrint(scope) : null), [scope])
  const printedKey = useMemo(() => (scope ? queryKeys.orders.scanPrinted(scope) : null), [scope])
  const todayKey = useMemo(() => (scope ? queryKeys.orders.shipToday(scope) : null), [scope])
  const pageKey = useMemo(() => (scope ? queryKeys.orders.expeditionPage(scope) : null), [scope])

  /** Parcels added on screen whose server confirmation is still on its way (a refetch must not make them vanish). */
  const optimistic = useRef(new Map<string, ScanItem>())

  const waitingTodayRef = useRef(false)
  const pageQ = useQuery({
    queryKey: pageKey ?? ['orders', 'expeditionPage', 'idle'],
    queryFn: () => fetchExpeditionPage(token!),
    enabled: Boolean(token && scope && inventoryQ.isSuccess),
    staleTime: 0,
    refetchOnWindowFocus: true,
  })
  const parcelOnly = pageQ.data?.parcelOnly ?? inventoryQ.data?.reservationMode === 'PARCEL_ONLY'
  const stationOn = Boolean(parcelOnly && canStation)
  const active = Boolean(token && scope && stationOn)

  const seededPage = useRef<string | null>(null)
  useEffect(() => {
    const d = pageQ.data
    if (!d || !pageKey) return
    const sig = `${pageQ.dataUpdatedAt}`
    if (seededPage.current === sig) return
    seededPage.current = sig
    if (todayKey) qc.setQueryData(todayKey, d.today)
    if (d.parcelOnly && d.state && stateKey) qc.setQueryData(stateKey, d.state)
    if (d.toPrint && toPrintKey) qc.setQueryData(toPrintKey, d.toPrint)
    if (d.missing && missingKey) qc.setQueryData(missingKey, d.missing)
    if (d.index && indexKey) qc.setQueryData(indexKey, d.index)
  }, [pageQ.data, pageQ.dataUpdatedAt, qc, pageKey, todayKey, stateKey, toPrintKey, missingKey, indexKey])

  const stateQ = useQuery({
    queryKey: stateKey ?? ['orders', 'scanDispatch', 'idle'],
    queryFn: async () => {
      const s = await fetchScanState(token!)
      const extra = [...optimistic.current.values()].filter((i) => !s.items.some((x) => x.orderId === i.orderId))
      return extra.length ? { ...s, items: [...extra, ...s.items], scannedCount: s.scannedCount + extra.length } : s
    },
    enabled: active && Boolean(stateKey) && pageQ.isSuccess,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    // Bounded polling, only while a send runs: the progress « 8/12 envoyés ».
    refetchInterval: (q) => ((q.state.data as ScanState | undefined)?.sending ? 700 : false),
  })
  const state = stateQ.data

  // The printed labels, loaded once: a scan is answered from them at once (sound, flash, line); the server confirms.
  const indexQ = useQuery({
    queryKey: indexKey ?? ['orders', 'scanIndex', 'idle'],
    queryFn: () => fetchScanIndex(token!),
    enabled: active && Boolean(indexKey) && pageQ.isSuccess,
    staleTime: 0,
  })
  const toPrintQ = useQuery({
    queryKey: toPrintKey ?? ['orders', 'scanToPrint', 'idle'],
    queryFn: () => fetchScanToPrint(token!),
    enabled: active && Boolean(toPrintKey) && pageQ.isSuccess,
    staleTime: 0,
    refetchOnWindowFocus: true,
  })
  const todayQ = useQuery({
    queryKey: todayKey ?? ['orders', 'shipToday', 'idle'],
    queryFn: async () => (await fetchExpeditionPage(token!)).today,
    enabled: Boolean(token && scope && canToday && pageQ.isSuccess),
    staleTime: 0,
    refetchOnWindowFocus: true,
    // Bounded: only while the parcels just sent have not reached their livreur's card yet.
    refetchInterval: () => (waitingTodayRef.current ? 700 : false),
  })
  const missingQ = useQuery({
    queryKey: missingKey ?? ['orders', 'scanMissing', 'idle'],
    queryFn: () => fetchScanMissing(token!),
    enabled: active && Boolean(missingKey) && pageQ.isSuccess,
    staleTime: 0,
    refetchOnWindowFocus: true,
  })
  const [reprintOpen, setReprintOpen] = useState(false)
  const printedQ = useQuery({
    queryKey: printedKey ?? ['orders', 'scanPrinted', 'idle'],
    queryFn: () => fetchScanPrinted(token!),
    enabled: active && reprintOpen && Boolean(printedKey),
    staleTime: 0,
  })

  // Live: an order change (SSE) refreshes the counters, the batch and today's manifests — no polling of our own.
  useOrdersSse(token, scope, { softKeys: ['scanDispatch', 'scanToPrint', 'scanIndex', 'shipToday'] })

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
  const [fixingId, setFixingId] = useState<string | null>(null)
  const [busy, setBusy] = useState<Busy | null>(null)
  const [assignOpen, setAssignOpen] = useState(false)
  const [printOpen, setPrintOpen] = useState(false)
  const [resumed, setResumed] = useState<number | null>(null)
  const [startOverAsk, setStartOverAsk] = useState(false)
  const [todayFilter, setTodayFilter] = useState<TodayFilter>(null)
  const [counterFocus, setCounterFocus] = useState<CounterKey | TodayFilterKey | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [openOrderId, setOpenOrderId] = useState<string | null>(null)
  const orderDetailQ = useQuery({
    queryKey: scope && openOrderId ? queryKeys.orders.detail(scope, openOrderId) : ['orders', 'detail', 'idle'],
    queryFn: () => fetchOrderDetail(token!, openOrderId!),
    enabled: Boolean(token && scope && openOrderId),
    staleTime: 15_000,
  })
  /** Parcels leaving at this very moment: gone from the left list, shown as « en cours » on the right. */
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [pendingSend, setPendingSend] = useState<PendingSend[]>([])
  const [sendSummary, setSendSummary] = useState<{ sent: number; errors: ScanItem[] } | null>(null)

  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const toScanRef = useRef<HTMLDivElement>(null)
  const todayRef = useRef<HTMLDivElement>(null)
  const chain = useRef<Promise<void>>(Promise.resolve())
  const seq = useRef(0)
  const recentTimer = useRef<number | null>(null)
  const flashTimers = useRef<number[]>([])
  const lastCamera = useRef<{ code: string; at: number }>({ code: '', at: 0 })
  const confirming = useRef(false)
  const guard = useRef(new ScannerGuard())

  const items = state?.items ?? []
  const carriers = state?.carriers ?? []
  const leftItems = useMemo(() => items.filter((i) => isLeftItem(i) && !hidden.has(i.orderId)), [items, hidden])
  /** « Reprise : N colis déjà scannés » — only while some of those parcels are still on screen. */
  const resumedCount = resumed ? Math.min(resumed, leftItems.length) : 0
  const summary = useMemo(() => summarizeItems(leftItems), [leftItems])
  const groups = useMemo(() => groupByCarrier(leftItems), [leftItems])
  const readyGroups = groups.filter((g) => g.name && g.summary.ready > 0)
  const sending = Boolean(state?.sending)
  const progress = state ? sendProgress(state) : null
  const testMode = items.some((i) => carriers.find((c) => c.id === i.carrier?.id)?.testMode)
  const toPrint = toPrintQ.data
  const toPrintCount = toPrint?.orderIds.length ?? 0
  const openCount = items.filter((i) => i.status !== 'SENT').length
  const toScanCount = state ? Math.max(0, state.printedCount - openCount) : null
  const today = todayQ.data
  /** « Aujourd'hui (3 livreurs) »: distinct livreurs, not manifests. */
  const livreurCount = new Set((today?.cards ?? []).map((c) => c.carrier?.id ?? c.lotId)).size

  // What is being sent, per livreur: from the server (page reloaded mid-send) and from the click just made.
  const pending = useMemo<PendingSend[]>(() => {
    const byId = new Map<string, PendingSend>()
    for (const i of items) {
      if (i.status !== 'SENDING' || !i.carrier) continue
      const cur = byId.get(i.carrier.id)
      byId.set(i.carrier.id, { carrierId: i.carrier.id, name: i.carrier.name, carrierKey: i.carrier.carrierKey, count: (cur?.count ?? 0) + 1 })
    }
    for (const p of pendingSend) {
      const cur = byId.get(p.carrierId)
      if (!cur || cur.count < p.count) byId.set(p.carrierId, p)
    }
    return [...byId.values()]
  }, [items, pendingSend])

  const focusScan = useCallback(() => {
    window.setTimeout(() => inputRef.current?.focus(), 0)
  }, [])

  // The scan field is the only thing the packer needs: focused on arrival, when the page is shown again and after a send.
  useEffect(() => {
    if (state && !sending) focusScan()
  }, [Boolean(state), sending, focusScan]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    window.addEventListener('focus', focusScan)
    return () => window.removeEventListener('focus', focusScan)
  }, [focusScan])

  // A batch found on arrival (refresh, other tab): taken over, said once, in one small line.
  const resumedChecked = useRef(false)
  useEffect(() => {
    if (!state || resumedChecked.current) return
    resumedChecked.current = true
    const open = state.items.filter((i) => i.status !== 'SENT').length
    if (open > 0) setResumed(open)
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
    const keys = [pageKey, missingKey, indexKey, toPrintKey, printedKey, todayKey]
    for (const key of keys) if (key) void qc.invalidateQueries({ queryKey: key })
    if (stateKey) await qc.invalidateQueries({ queryKey: stateKey })
    seededPage.current = null
  }, [qc, stateKey, pageKey, missingKey, indexKey, toPrintKey, printedKey, todayKey])

  // A send finished: today's manifests and the orders list are out of date; surface error summary for retry.
  const wasSending = useRef(false)
  useEffect(() => {
    if (!state) return
    if (wasSending.current && !state.sending) {
      const failed = state.items.filter((i) => i.status === 'FAILED' || i.issue?.severity === 'error')
      const ok = state.job?.okCount ?? state.items.filter((i) => i.status === 'SENT').length
      setSendSummary({ sent: ok, errors: failed })
      void qc.invalidateQueries({ queryKey: ['orders'] })
      if (todayKey) void qc.invalidateQueries({ queryKey: todayKey })
    }
    wasSending.current = state.sending
  }, [state, qc, todayKey])

  // Once the send is over, clear « leaving » placeholders when today cards catch up (summary counts) or settle times out.
  const waitingForToday = useMemo(() => {
    if (pendingSend.length === 0 && hidden.size === 0) return false
    // Without embedded parcels, treat any open pending-send as still settling until timeout / next today refresh.
    return pendingSend.length > 0 || [...hidden].some((id) => items.find((i) => i.orderId === id)?.status === 'SENT')
  }, [hidden, items, pendingSend])
  waitingTodayRef.current = waitingForToday && busy !== 'send' && !sending
  const [settleExpired, setSettleExpired] = useState(false)
  useEffect(() => {
    if (!waitingTodayRef.current) {
      if (settleExpired) setSettleExpired(false)
      return
    }
    const id = window.setTimeout(() => setSettleExpired(true), SETTLE_MAX_MS)
    return () => window.clearTimeout(id)
  }, [waitingForToday, busy, sending]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (busy === 'send' || sending) return
    if (waitingForToday && !settleExpired) return
    if (hidden.size) setHidden(new Set())
    if (pendingSend.length) setPendingSend([])
    if (hidden.size || pendingSend.length) if (todayKey) void qc.invalidateQueries({ queryKey: todayKey })
  }, [busy, sending, hidden, pendingSend, qc, todayKey, waitingForToday, settleExpired])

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
    },
    [t, fire, markRecent],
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
          optimistic.current.set(local.item.orderId, local.item)
          setState((prev) => applyScanResult(prev, local))
        }
      }
      // One scan at a time: a USB scanner can fire several in a row, the order must be kept.
      chain.current = chain.current.then(async () => {
        try {
          const res = await postScan(token, { barcode, boutiqueId })
          if (local?.result === 'ok') {
            consumed.current.delete(local.item.orderId)
            optimistic.current.delete(local.item.orderId)
          }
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
            optimistic.current.delete(local.item.orderId)
            setState((prev) => removeScanItem(prev, local.item.orderId))
          }
          scanBeep('err')
          fire('err')
          setBanner({ tone: 'err', title: t('scanDispatch.error'), detail: '' })
        }
      })
    },
    [token, boutiqueId, t, setState, fire, present],
  )

  function onSubmitScan(e: React.FormEvent) {
    e.preventDefault()
    if (sending) return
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

  // ——— print ———

  function onPrint(ids: string[]) {
    if (!token || ids.length === 0 || busy) return
    setBusy('print')
    void printLabelsFromClick(token, ids)
      .then((res) => {
        // Pop-up blocked: the library already showed the single « PDF téléchargé » toast.
        if (res.opened !== false) {
          toast.success(res.message || t('shippingUi.print.pdfOpened', { count: res.count ?? ids.length }))
        }
        return refreshAll()
      })
      .catch((e) => toast.error(e instanceof Error && e.message ? e.message : t('ship.print.error')))
      .finally(() => {
        setBusy(null)
        setPrintOpen(false)
        focusScan()
      })
  }

  /** Orders with no livreur are given one (default preselected) before the labels print. */
  function onPrintAll() {
    if (!toPrint || toPrint.orderIds.length === 0) return
    if (toPrint.missingCarrier?.length) setAssignOpen(true)
    else onPrint(toPrint.orderIds)
  }

  // ——— scan list ———

  async function onRemove(orderId: string) {
    if (!token) return
    try {
      await deleteScanItem(token, orderId)
      setState((prev) => removeScanItem(prev, orderId))
      if (missingKey) void qc.invalidateQueries({ queryKey: missingKey })
    } catch {
      toast.error(t('scanDispatch.removeError'))
    }
    focusScan()
  }

  async function onRetryLine(orderId: string) {
    if (!token) return
    const res = await guarded('retry', () => postScanRetry(token, { orderId }), 'scanDispatch.retryError')
    if (res) await refreshAll()
    focusScan()
  }

  async function onRetryErrors() {
    if (!token || !sendSummary?.errors.length) return
    const ids = sendSummary.errors.map((e) => e.orderId)
    setBusy('retry')
    try {
      for (const orderId of ids) {
        await postScanRetry(token, { orderId })
      }
      setSendSummary(null)
      await refreshAll()
      startSend()
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t('scanDispatch.retryError'))
    } finally {
      setBusy(null)
    }
  }

  async function onStartOver() {
    if (!token) return
    const res = await guarded('resume', () => postScanClose(token, { discard: true }), 'ship.scan.startOverError')
    setStartOverAsk(false)
    if (!res) return
    setResumed(null)
    setBanner(null)
    await refreshAll()
    focusScan()
  }

  // ——— send: one livreur's group, or everyone's ———

  function startSend(group?: (typeof groups)[number]) {
    if (!token || confirming.current || busy) return
    // A scanner's Enter must never confirm a send.
    if (guard.current.isBlocked(Date.now())) return
    const targets = group ? [group] : readyGroups
    if (targets.length === 0) return
    confirming.current = true
    // The parcels leave the list at once and appear on the livreur's card as « en cours ».
    const leaving = targets.flatMap((g) => g.items.filter((i) => i.status === 'SCANNED' && i.issue?.severity !== 'error').map((i) => i.orderId))
    setHidden((prev) => new Set([...prev, ...leaving]))
    setPendingSend(
      targets.map((g) => ({
        carrierId: g.carrierId ?? '',
        name: g.name ?? '',
        carrierKey: g.items[0]?.carrier?.carrierKey ?? 'none',
        count: g.summary.ready,
      })),
    )
    setBusy('send')
    postScanSend(token, {
      sendKey: newSendKey(),
      ...(group?.carrierId ? { carrierAccountId: group.carrierId } : {}),
    })
      .then(() => refreshAll())
      .catch((e) => {
        setHidden(new Set())
        setPendingSend([])
        toast.error(e instanceof Error && e.message ? e.message : t('scanDispatch.sendError'))
        return refreshAll()
      })
      .finally(() => {
        confirming.current = false
        setBusy(null)
      })
  }

  // ——— counters ———

  function onPickCounter(key: CounterKey) {
    setCounterFocus(key)
    if (key === 'toPrint') setPrintOpen(true)
    else if (key === 'toScan') toScanRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    else if (key === 'ready') {
      listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      focusScan()
    } else {
      setTodayFilter((cur) => (cur === key ? null : key))
      todayRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      if (!wide) setSheetOpen(true)
    }
  }

  function onPickLate() {
    setCounterFocus((c) => (c === 'late' ? null : 'late'))
    setTodayFilter(null)
    document.getElementById('exp-late-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    if (!wide) setSheetOpen(true)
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

  const ready =
    inventoryQ.isSuccess &&
    accessLoaded &&
    pageQ.isSuccess &&
    (!stationOn || (Boolean(state) && !stateQ.isPending))
  if (!ready) {
    return (
      <div className="p-4">
        {stateQ.isError || pageQ.isError ? (
          <p className="text-sm text-red-600">{t('scanDispatch.offline')}</p>
        ) : (
          <ExpeditionPageSkeleton />
        )}
      </div>
    )
  }

  const offline = stateQ.isError
  const counterValues: Record<CounterKey, number | null> = {
    toPrint: toPrintQ.isSuccess ? toPrintCount : null,
    toScan: toScanCount,
    ready: state ? summary.ready : null,
    sent: today ? today.counters.sent : null,
    handed: today ? today.counters.handedOver : null,
  }
  const lateCount = today ? today.counters.late : null
  const cards = today?.cards ?? []
  const lateCards = today?.late ?? []
  /** Nothing left in the send list: shrink the station and give room to « Aujourd'hui ». */
  const stationIdle = leftItems.length === 0 && !sending && toPrintCount === 0
  const allClear = stationIdle && (toScanCount ?? 0) === 0
  const todayColumn = (
    <TodayColumn
      cards={cards}
      late={lateCards}
      pending={pending}
      filter={todayFilter}
      onClearFilter={() => setTodayFilter(null)}
      canHandOver={canHandOver}
      loading={todayQ.isPending && canToday}
      highlightManifestId={highlightManifestId}
      onChanged={() => void refreshAll().then(() => qc.invalidateQueries({ queryKey: ['orders'] }))}
      onOpenOrder={(orderId) => setOpenOrderId(orderId)}
    />
  )
  const readyTotal = readyGroups.reduce((n, g) => n + g.summary.ready, 0)
  const recentLine = (item: ScanItem) => (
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

  return (
    <div
      className="relative mx-auto flex min-h-full w-full max-w-[1600px] flex-col gap-3 p-3 sm:p-4"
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
        className="mb-0"
        title={t('exp.title')}
        help={t('exp.help')}
        meta={
          testMode ? (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
              {t('scanDispatch.testMode')}
            </span>
          ) : null
        }
        moreActions={
          stationOn ? (
            <DropdownMenuItem onSelect={() => setReprintOpen(true)}>
              <Printer />
              {t('exp.menu.reprint')}
            </DropdownMenuItem>
          ) : undefined
        }
      />

      {offline ? (
        <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-[13px] font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          <WifiOff className="size-4" aria-hidden />
          {t('scanDispatch.offline')}
        </div>
      ) : null}

      {stationOn ? (
        <ExpeditionCounters
          values={counterValues}
          late={lateCount}
          active={counterFocus ?? todayFilter}
          onPick={onPickCounter}
          onPickLate={lateCount != null && lateCount > 0 ? onPickLate : undefined}
        />
      ) : null}

      {stationOn && toPrintCount > 0 && !sending ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-[13px] font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          <Printer className="size-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">
            {t(toPrintCount === 1 ? 'exp.banner.print.one' : 'exp.banner.print', { count: toPrintCount })}
            {toPrint && toPrint.reprintCount > 0 ? ` · ${t('exp.banner.reprintNote', { count: toPrint.reprintCount })}` : ''}
          </span>
          <Button type="button" size="sm" loading={busy === 'print'} disabled={busy !== null} onClick={onPrintAll}>
            {t('exp.banner.printAction')}
          </Button>
        </div>
      ) : null}

      <div
        className={cn(
          'grid min-h-0 flex-1 items-start gap-4',
          stationOn && wide && (stationIdle ? 'grid-cols-1' : 'grid-cols-[minmax(0,3fr)_minmax(0,2fr)]'),
        )}
      >
        {stationOn ? (
          <div className="min-w-0 space-y-3">
            {/* ——— scan station ——— */}
            <section
              className={cn(
                'space-y-2 rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900',
                stationIdle ? 'p-3' : 'p-4',
              )}
            >
              <form onSubmit={onSubmitScan} className="flex items-center gap-2">
                <Input
                  ref={inputRef}
                  value={code}
                  disabled={sending}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder={t('scanDispatch.scan.placeholder')}
                  aria-label={t('scanDispatch.scan.label')}
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  className={cn('flex-1 font-mono', stationIdle ? 'h-12 text-lg' : 'h-16 text-xl')}
                  onBlur={() => {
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
                  className={stationIdle ? 'h-12' : 'h-16'}
                  disabled={sending}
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
              {sending ? (
                <div className="space-y-1.5" role="status">
                  <div className="flex items-center justify-between text-[13px] font-semibold">
                    <span className="flex items-center gap-2">
                      <Spinner className="size-4" />
                      {progress
                        ? t('exp.group.sending', { done: progress.done, total: progress.total })
                        : t('ship.send.sending')}
                    </span>
                    <span className="text-[12px] font-normal text-neutral-500">{t('exp.scan.sendingLocked')}</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-[width]"
                      style={{ width: `${progress && progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
                    />
                  </div>
                </div>
              ) : allClear ? (
                <p className="text-[13px] font-semibold text-emerald-700 dark:text-emerald-300">{t('exp.toSend.allSent')}</p>
              ) : stationIdle ? (
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[13px]">
                  {toScanCount != null && toScanCount > 0 ? (
                    <button
                      type="button"
                      className="font-medium text-neutral-700 underline-offset-2 hover:underline dark:text-neutral-200"
                      onClick={() => toScanRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                    >
                      {t(toScanCount === 1 ? 'exp.unscanned.one' : 'exp.unscanned', { count: toScanCount })}
                    </button>
                  ) : (
                    <span className="text-neutral-500">{t('exp.scan.hint')}</span>
                  )}
                </div>
              ) : (
                <p className="text-[12px] text-neutral-500">{t('exp.scan.hint')}</p>
              )}
              {cameraOn ? (
                <QrCameraPane
                  active={cameraOn}
                  elementId="exp-scan-camera"
                  onDecode={onCameraDecode}
                  className="mx-auto max-h-56 max-w-sm overflow-hidden rounded-lg"
                />
              ) : null}

              {banner && !stationIdle ? (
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
                  {banner.link ? (
                    <Link to={banner.link.to} className="mt-2 inline-block text-[14px] font-semibold underline underline-offset-2">
                      {banner.link.label}
                    </Link>
                  ) : null}
                  {banner.raw ? (
                    <div className="mx-auto mt-1.5 max-w-full truncate font-mono text-[11px] font-normal text-neutral-500 dark:text-neutral-400" dir="ltr">
                      {banner.raw}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {!stationIdle ? (
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[13px]">
                  {toScanCount != null && toScanCount > 0 ? (
                    <button
                      type="button"
                      className="font-medium text-neutral-700 underline-offset-2 hover:underline dark:text-neutral-200"
                      onClick={() => toScanRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                    >
                      {t(toScanCount === 1 ? 'exp.unscanned.one' : 'exp.unscanned', { count: toScanCount })}
                    </button>
                  ) : (
                    <span />
                  )}
                  {resumedCount > 0 ? (
                    <span className="flex flex-wrap items-center gap-2 text-neutral-500">
                      {t(resumedCount === 1 ? 'exp.resume.one' : 'exp.resume', { count: resumedCount })}
                      <button
                        type="button"
                        className="font-medium text-neutral-700 underline-offset-2 hover:underline dark:text-neutral-200"
                        disabled={busy === 'resume'}
                        onClick={() => setStartOverAsk(true)}
                      >
                        {t('exp.resume.startOver')}
                      </button>
                    </span>
                  ) : null}
                </div>
              ) : null}
            </section>

            {/* ——— À envoyer ——— */}
            {!stationIdle ? (
              <section ref={listRef} className="scroll-mt-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
                    <Truck className="size-5" aria-hidden />
                    {t('exp.toSend.title')}
                    {leftItems.length > 0 ? (
                      <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[13px] font-semibold tabular-nums dark:bg-neutral-800">
                        {leftItems.length}
                      </span>
                    ) : null}
                  </h2>
                  {readyGroups.length > 1 ? (
                    <Button type="button" size="sm" disabled={busy !== null || sending} onClick={() => startSend()}>
                      {t('exp.group.sendAll', { count: readyTotal })}
                      <ArrowRight className="rtl:rotate-180" />
                    </Button>
                  ) : null}
                </div>
                {sendSummary && !sending ? (
                  <div className="space-y-2 rounded-lg border border-neutral-200 bg-white px-3 py-2 dark:border-neutral-800 dark:bg-neutral-900">
                    <p className="text-[13px] font-semibold">
                      {sendSummary.errors.length
                        ? t('exp.group.sendSummary', { sent: sendSummary.sent, errors: sendSummary.errors.length })
                        : t('exp.group.sendSummary.ok', { sent: sendSummary.sent })}
                    </p>
                    {sendSummary.errors.length > 0 ? (
                      <>
                        <ul className="max-h-40 space-y-1 overflow-y-auto text-[12px]">
                          {sendSummary.errors.map((e) => (
                            <li key={e.orderId} className="flex items-center gap-2 text-red-700 dark:text-red-300">
                              <span className="font-mono font-semibold">#{cleanRef(e.ref)}</span>
                              <span className="min-w-0 flex-1 truncate">{e.lastError ?? e.issue?.code ?? e.status}</span>
                            </li>
                          ))}
                        </ul>
                        <Button type="button" size="sm" loading={busy === 'retry'} disabled={busy !== null} onClick={() => void onRetryErrors()}>
                          {t('exp.group.retryErrors')}
                        </Button>
                      </>
                    ) : (
                      <Button type="button" variant="ghost" size="sm" onClick={() => setSendSummary(null)}>
                        {t('common.cancel')}
                      </Button>
                    )}
                  </div>
                ) : null}
                {leftItems.length === 0 ? (
                  <p className="px-1 text-[13px] text-neutral-500">
                    {state && state.printedCount === 0
                      ? t('exp.toSend.needPrint')
                      : t('exp.toSend.empty')}
                  </p>
                ) : (
                  groups.map((g) => {
                    const ring = g.items.slice(0, SCAN_RING)
                    const preview = ring.slice(0, STATION_PREVIEW)
                    const more = Math.max(g.items.length - STATION_PREVIEW, 0)
                    return (
                      <SendGroup key={g.key} group={g} sending={sending || busy !== null} onSend={() => startSend(g)}>
                        {preview.map((i) => recentLine(i))}
                        {more > 0 ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => navigate('/app/orders/expedition/parcels?scope=batch')}
                          >
                            {t('exp.seeAll', { count: g.items.length })}
                          </Button>
                        ) : null}
                      </SendGroup>
                    )
                  })
                )}
              </section>
            ) : (
              <div ref={listRef} className="scroll-mt-4" />
            )}

            <div ref={toScanRef}>
              <ToScanSection
                total={missingQ.data?.total ?? pageQ.data?.missing?.total ?? 0}
                items={missingQ.data?.items ?? pageQ.data?.missing?.items ?? []}
                loading={missingQ.isPending && !missingQ.data}
                error={missingQ.isError}
                onSeeAll={() => navigate('/app/orders/expedition/parcels?scope=missing')}
              />
            </div>
          </div>
        ) : null}

        {wide || !stationOn ? (
          <aside
            ref={todayRef}
            className={cn(
              'min-w-0',
              stationOn && 'xl:sticky xl:top-3 xl:max-h-[calc(100vh-1.5rem)] xl:overflow-y-auto xl:pe-1',
              !stationOn && 'mx-auto w-full max-w-3xl',
            )}
          >
            {!parcelOnly && canStation ? (
              <p className="mb-3 rounded-lg bg-neutral-100 px-3 py-2 text-[13px] text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                {t('exp.parcelOnlyOff')}
              </p>
            ) : null}
            {todayColumn}
          </aside>
        ) : null}
      </div>

      {!wide && stationOn ? (
        <div className="sticky bottom-0 z-10 -mx-3 mt-auto border-t border-neutral-200 bg-card/95 px-3 py-2 backdrop-blur sm:-mx-4 sm:px-4 dark:border-neutral-800">
          <Button type="button" variant="secondary" size="lg" className="w-full" onClick={() => setSheetOpen(true)}>
            <Truck />
            {livreurCount === 0
              ? t('exp.today.sheet.none')
              : t(livreurCount === 1 ? 'exp.today.sheet.one' : 'exp.today.sheet', { count: livreurCount })}
          </Button>
        </div>
      ) : null}

      {!wide && stationOn ? (
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent side="bottom" className="max-h-[85vh] rounded-t-2xl">
            <SheetHeader className="sr-only">
              <SheetTitle>{t('exp.today.title')}</SheetTitle>
              <SheetDescription>{t('exp.today.title')}</SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-3">{todayColumn}</div>
          </SheetContent>
        </Sheet>
      ) : null}

      <ToPrintSheet
        open={printOpen}
        onOpenChange={setPrintOpen}
        toPrint={toPrint}
        busy={busy === 'print'}
        onPrint={onPrintAll}
      />
      <AssignLivreurDialog
        open={assignOpen}
        orders={toPrint?.missingCarrier ?? []}
        token={token ?? ''}
        onClose={() => {
          setAssignOpen(false)
          focusScan()
        }}
        onAssigned={() => {
          setAssignOpen(false)
          if (toPrint) onPrint(toPrint.orderIds)
        }}
      />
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
      <ConfirmDialog
        open={startOverAsk}
        onOpenChange={setStartOverAsk}
        title={t('exp.startOver.title')}
        description={t('exp.startOver.body')}
        confirmLabel={t('exp.startOver.confirm')}
        cancelLabel={t('exp.startOver.cancel')}
        destructive
        loading={busy === 'resume'}
        onConfirm={() => void onStartOver()}
      />

      <Sheet open={openOrderId != null} onOpenChange={(o) => !o && setOpenOrderId(null)}>
        <SheetContent side="right" className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle>
              {orderDetailQ.data ? `#${cleanRef(orderDetailQ.data.externalNumber ?? openOrderId ?? '')}` : t('exp.title')}
            </SheetTitle>
            <SheetDescription className="sr-only">{t('exp.title')}</SheetDescription>
          </SheetHeader>
          <div className="space-y-3 px-4 pb-4">
            {orderDetailQ.isPending ? (
              <div className="space-y-2" aria-busy>
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            ) : orderDetailQ.isError || !orderDetailQ.data ? (
              <p className="text-sm text-red-600">{t('exp.error.load')}</p>
            ) : (
              <>
                <dl className="space-y-2 text-[13px]">
                  <div>
                    <dt className="text-neutral-500">{t('orders.col.client')}</dt>
                    <dd className="font-semibold">{orderDetailQ.data.customerName}</dd>
                  </div>
                  <div>
                    <dt className="text-neutral-500">{t('orders.deliveryStatus')}</dt>
                    <dd className="font-semibold">{t(`workflow.status.${orderDetailQ.data.status}` as MessageKey)}</dd>
                  </div>
                  <div>
                    <dt className="text-neutral-500">COD</dt>
                    <dd className="font-semibold tabular-nums">
                      {formatMoney(Number(orderDetailQ.data.total ?? 0), orderDetailQ.data.currency ?? 'TND')}
                    </dd>
                  </div>
                  {orderDetailQ.data.trackingNumber ? (
                    <div>
                      <dt className="text-neutral-500">{t('orders.primary.carrierTracking')}</dt>
                      <dd className="font-mono text-[12px]" dir="ltr">
                        {orderDetailQ.data.fulfillmentExternalId
                          ? `${orderDetailQ.data.fulfillmentExternalId} · ${orderDetailQ.data.trackingNumber}`
                          : orderDetailQ.data.trackingNumber}
                      </dd>
                    </div>
                  ) : null}
                </dl>
                <Link
                  to={`/app/orders?order=${encodeURIComponent(orderDetailQ.data.id)}`}
                  className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-md bg-secondary px-3 text-[13px] font-semibold text-secondary-foreground hover:bg-secondary/80"
                >
                  <ExternalLink className="size-4" aria-hidden />
                  {t('exp.order.open')}
                </Link>
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
