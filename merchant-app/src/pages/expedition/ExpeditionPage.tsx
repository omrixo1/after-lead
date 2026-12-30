import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Camera, Check, ExternalLink, MoreHorizontal, Printer, ScanLine, Send, WifiOff } from 'lucide-react'

import {
  Button,
  buttonVariants,
  Card,
  ConfirmDialog,
  HelpTooltip,
  Input,
  RollingNumber,
  Skeleton,
  Spinner,
  toast,
  useMotionEnabled,
} from '@afterlead/ui'
import { formatMoney } from '@afterlead/shared'

import { ApiError, NETWORK_ERROR_STATUS } from '@/lib/api'
import { useAuth } from '@/auth/auth-context'
import { formatRequestRef, toUserFacingError } from '@/lib/user-error'
import { BrandChip } from '@/components/BrandChip'
import { AssignLivreurDialog } from '@/components/livreur/AssignLivreurDialog'
import { NoActiveCarrierBanner } from '@/components/livreur/NoActiveCarrierBanner'
import { PageHeaderRow, SegmentTabs } from '@/components/layout/PageHeaderRow'
import { ResponsiveHeaderActions } from '@/components/layout/responsive-header-actions'
import { StickyTableShell } from '@/components/layout/StickyTableShell'
import { LivreurLogo } from '@/components/livreur/LivreurLogo'
import { IntigoParcelChip } from '@/components/livreur/IntigoParcelChip'
import { retryIntigoCreate } from '@/lib/shipping-api'
import { QrCameraPane } from '@/components/scan/QrCameraPane'
import { ExpeditionPageSkeleton } from '@/components/skeletons/page-skeletons'
import { Banner } from '@/components/ui/banner'
import { IconButton } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ConfirmModal } from '@/components/ui/dialog'
import { ModalBody, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { useInventorySettingsQuery } from '@/lib/config-queries'
import { fetchExpeditionPage, type ExpeditionPageKpis, type ExpeditionToday } from '@/lib/expedition-api'
import { fetchOrderDetail } from '@/lib/orders-api'
import { currentAppDateLocale, formatAppTime, TUNIS_TIME_ZONE } from '@/lib/date-format'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { storageGet, storageSet } from '@/lib/storage'
import { useOrdersSse } from '@/lib/orders-queries'
import { queryKeys, type QueryScope } from '@/lib/query-keys'
import {
  deleteScanItem,
  fetchScanMissing,
  fetchScanPrinted,
  fetchScanState,
  fetchScanToPrint,
  postScan,
  postScanClose,
  postScanRetry,
  postScanSend,
  type ScanItem,
  type ScanMissingItem,
  type ScanResult,
  type ScanState,
  type ScanToPrint,
} from '@/lib/scan-dispatch-api'
import { scanBeep } from '@/lib/scan-sounds'
import { fetchCarrierAccounts, printLabelsFromClick } from '@/lib/shipping-api'
import { handOverLot } from '@/lib/shipping-lots-api'
import { shortDate } from '@/lib/tunis-day'
import { useMyAccess } from '@/lib/use-my-access'
import { useQueryScope } from '@/lib/use-query-scope'
import { useStoreScope } from '@/lib/use-store-scope'
import { cn } from '@/lib/utils'
import {
  ExpeditionPipeline,
  LateStrip,
  ReprintDialog,
  SendGroup,
  ToPrintSheet,
  ToScanSection,
  type CounterKey,
  type TodayFilterKey,
} from '@/pages/expedition/expedition-parts'
import { CompactEmpty } from '@/components/layout/CompactEmpty'
import { TodayColumn, type PendingSend, type TodayFilter } from '@/pages/expedition/TodayColumn'
import { ScanLineRow, TONE_PANEL } from '@/pages/orders/ship-parts'
import {
  applyScanResult,
  BIG_FORMAT_MS,
  cleanRef,
  groupByCarrier,
  isActivatable,
  pushRecentScan,
  recentScanLabel,
  removeScanItem,
  replaceScanItem,
  ScannerGuard,
  scanFeedback,
  sendProgress,
  summarizeItems,
  type RecentScanGroup,
  type ScanBanner,
  type ScanTone,
} from '@/pages/orders/label-scan-view'

/** Scans are ignored when the camera reads the same code twice in a row within this window. */
const CAMERA_REPEAT_MS = 2500
const FLASH_MS = 150
const SHAKE_MS = 220
const DUP_TINT_MS = 2000
const SETTLE_MAX_MS = 15_000
/** Cap « À envoyer » / « À scanner » preview rows before « Voir tout ». */
const STATION_PREVIEW = 10
/** Compact « Derniers scans » list. */
const SCAN_RING = 6
const EXP_EASE = [0.2, 0.8, 0, 1] as const

type RecentScanEntry = RecentScanGroup
type SessionPersist = { scanned: number; dup: number; err: number; recent: RecentScanEntry[] }

/** Local calendar day (YYYY-MM-DD) so counters + Derniers scans reset at midnight. */
function localDayKey(d = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function readExpeditionSession(scope: QueryScope | null, day = localDayKey()): SessionPersist {
  const empty: SessionPersist = { scanned: 0, dup: 0, err: 0, recent: [] }
  if (!scope) return empty
  try {
    const p = storageGet<SessionPersist>('expeditionScanSession', {
      identity: { tenantId: scope.tenantId, userId: scope.userId },
      suffix: day,
    })
    if (!p) return empty
    const recent = Array.isArray(p.recent)
      ? p.recent
          .map((r, i) => {
            const raw = r as RecentScanEntry & { label?: string }
            const ref = String(raw.ref ?? raw.label ?? '').slice(0, 48)
            return {
              tone: (raw.tone === 'ok' || raw.tone === 'warn' || raw.tone === 'err' ? raw.tone : 'ok') as ScanTone,
              ref,
              carrier: String(raw.carrier ?? ''),
              at: Number(raw.at) || Date.now() - i,
              id: String(raw.id ?? `${raw.at ?? i}-${i}`),
              key: String(raw.key ?? ref),
              count: Math.max(1, Number(raw.count) || 1),
            }
          })
          .slice(0, SCAN_RING)
      : []
    return {
      scanned: Math.max(0, Number(p.scanned) || 0),
      dup: Math.max(0, Number(p.dup) || 0),
      err: Math.max(0, Number(p.err) || 0),
      recent,
    }
  } catch {
    return empty
  }
}

function writeExpeditionSession(scope: QueryScope | null, day: string, data: SessionPersist) {
  if (!scope) return
  try {
    storageSet(
      'expeditionScanSession',
      {
        scanned: data.scanned,
        dup: data.dup,
        err: data.err,
        recent: data.recent.slice(0, SCAN_RING),
      },
      {
        identity: { tenantId: scope.tenantId, userId: scope.userId },
        suffix: day,
      },
    )
  } catch {
    /* quota / private mode */
  }
}

type Busy = 'print' | 'send' | 'retry' | 'resume' | 'lateHand'
type RightTab = 'livreurs' | 'toScan' | 'toSend' | 'errors'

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
  const { boutiques } = useStoreScope()
  /** Soft Boutique chip on this page only — ops are company-wide (global selector is locked). */
  const [opsBoutiqueId, setOpsBoutiqueId] = useState<string | null>(null)
  const { can, loaded: accessLoaded } = useMyAccess(token)
  const inventoryQ = useInventorySettingsQuery(token, scope)
  const canStation = can('shipping.scan') || can('orders.edit') || can('warehouse.prep.pack')
  const canToday = can('shipping.view') || can('shipping.scan') || can('orders.edit')
  const canHandOver = can('shipping.handover')
  const highlightManifestId = searchParams.get('manifest')

  const printedKey = useMemo(
    () => (scope ? [...queryKeys.orders.scanPrinted(scope), opsBoutiqueId ?? 'all'] : null),
    [scope, opsBoutiqueId],
  )
  const pageKey = useMemo(
    () => (scope ? [...queryKeys.orders.expeditionPage(scope), opsBoutiqueId ?? 'all'] : null),
    [scope, opsBoutiqueId],
  )

  /** Parcels added on screen whose server confirmation is still on its way (a refetch must not make them vanish). */
  const optimistic = useRef(new Map<string, ScanItem>())
  /** Successful scans removed from « À scanner » until the page payload agrees. */
  const droppedMissing = useRef(new Set<string>())
  const waitingTodayRef = useRef(false)

  const [localState, setLocalState] = useState<ScanState | null>(null)
  const [localToday, setLocalToday] = useState<ExpeditionToday | null>(null)
  const [localToPrint, setLocalToPrint] = useState<ScanToPrint | null>(null)
  const [localMissing, setLocalMissing] = useState<{ items: ScanMissingItem[]; total: number } | null>(null)
  const [pageKpis, setPageKpis] = useState<ExpeditionPageKpis | null>(null)

  const pageQ = useQuery({
    queryKey: pageKey ?? ['orders', 'expeditionPage', 'idle'],
    queryFn: () => fetchExpeditionPage(token!, opsBoutiqueId),
    // Parallel with inventory — do not wait for settings before painting the frame.
    enabled: Boolean(token && scope),
    staleTime: 15_000,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
    refetchInterval: false,
  })
  const parcelOnly = pageQ.data?.parcelOnly ?? inventoryQ.data?.reservationMode === 'PARCEL_ONLY'
  const stationOn = Boolean(parcelOnly && canStation)

  const stateKey = useMemo(
    () => (scope ? [...queryKeys.orders.scanDispatch(scope), opsBoutiqueId ?? 'all'] : null),
    [scope, opsBoutiqueId],
  )
  const toPrintKey = useMemo(
    () => (scope ? [...queryKeys.orders.scanToPrint(scope), opsBoutiqueId ?? 'all'] : null),
    [scope, opsBoutiqueId],
  )
  const missingKey = useMemo(
    () => (scope ? [...queryKeys.orders.scanMissing(scope), opsBoutiqueId ?? 'all'] : null),
    [scope, opsBoutiqueId],
  )

  const stateQ = useQuery({
    queryKey: stateKey ?? ['orders', 'scanDispatch', 'idle'],
    queryFn: () => fetchScanState(token!, opsBoutiqueId),
    enabled: Boolean(token && scope && stationOn && stateKey),
    staleTime: 10_000,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
  })
  const toPrintQ = useQuery({
    queryKey: toPrintKey ?? ['orders', 'scanToPrint', 'idle'],
    queryFn: () => fetchScanToPrint(token!, opsBoutiqueId),
    enabled: Boolean(token && scope && stationOn && toPrintKey),
    staleTime: 10_000,
    placeholderData: keepPreviousData,
  })
  const missingQ = useQuery({
    queryKey: missingKey ?? ['orders', 'scanMissing', 'idle'],
    queryFn: () => fetchScanMissing(token!, opsBoutiqueId),
    enabled: Boolean(token && scope && stationOn && missingKey),
    staleTime: 10_000,
    placeholderData: keepPreviousData,
  })

  const seededPage = useRef<string | null>(null)
  useEffect(() => {
    const d = pageQ.data
    if (!d || !pageKey) return
    const sig = `${pageQ.dataUpdatedAt}`
    if (seededPage.current === sig) return
    seededPage.current = sig
    setLocalToday(d.today)
    setPageKpis(d.kpis ?? null)
    if (!d.parcelOnly) {
      setLocalState(null)
      setLocalToPrint(null)
      setLocalMissing(null)
    }
  }, [pageQ.data, pageQ.dataUpdatedAt, pageKey])

  const seededState = useRef<string | null>(null)
  useEffect(() => {
    const d = stateQ.data
    if (!d || !stateKey) return
    const sig = `${stateQ.dataUpdatedAt}`
    if (seededState.current === sig) return
    seededState.current = sig
    const serverItems = d.items ?? []
    for (const id of [...optimistic.current.keys()]) {
      if (serverItems.some((x) => x.orderId === id)) optimistic.current.delete(id)
    }
    const extra = [...optimistic.current.values()].filter((i) => !serverItems.some((x) => x.orderId === i.orderId))
    setLocalState(
      extra.length ? { ...d, items: [...extra, ...d.items], scannedCount: d.scannedCount + extra.length } : d,
    )
  }, [stateQ.data, stateQ.dataUpdatedAt, stateKey])

  useEffect(() => {
    if (toPrintQ.data) setLocalToPrint(toPrintQ.data)
  }, [toPrintQ.data])

  useEffect(() => {
    const d = missingQ.data
    if (!d) return
    const drop = droppedMissing.current
    const items = d.items.filter((i) => !drop.has(i.orderId))
    const removed = d.items.length - items.length
    for (const id of [...drop]) {
      if (!d.items.some((i) => i.orderId === id)) drop.delete(id)
    }
    setLocalMissing({ items, total: Math.max(0, d.total - removed) })
  }, [missingQ.data])

  const state = localState ?? undefined
  const today = canToday ? localToday : null
  const toPrint = localToPrint ?? undefined
  const missing = localMissing ?? undefined

  const [reprintOpen, setReprintOpen] = useState(false)
  const printedQ = useQuery({
    queryKey: printedKey ?? ['orders', 'scanPrinted', 'idle'],
    queryFn: () => fetchScanPrinted(token!),
    enabled: Boolean(token && scope && stationOn && reprintOpen && printedKey),
    staleTime: 0,
  })

  // Live: page shell + station slices (each owns its query key).
  useOrdersSse(token, scope, { softKeys: ['expeditionPage', 'scanDispatch', 'scanToPrint', 'scanMissing'] })

  const motionOn = useMotionEnabled()
  const [code, setCode] = useState('')
  const [cameraOn, setCameraOn] = useState(false)
  const [scanFocused, setScanFocused] = useState(true)
  const [inputFlash, setInputFlash] = useState<ScanTone | null>(null)
  const [inputShake, setInputShake] = useState(0)
  const [banner, setBanner] = useState<ScanBanner | null>(null)
  const [addedCarrier, setAddedCarrier] = useState<string | null>(null)
  const [recentId, setRecentId] = useState<string | null>(null)
  const [tintDupId, setTintDupId] = useState<string | null>(null)
  const [errorsPulse, setErrorsPulse] = useState(false)
  const [fixingId, setFixingId] = useState<string | null>(null)
  const [busy, setBusy] = useState<Busy | null>(null)
  const [assignOpen, setAssignOpen] = useState(false)
  const [printOpen, setPrintOpen] = useState(false)
  const [resumed, setResumed] = useState<number | null>(null)
  const [startOverAsk, setStartOverAsk] = useState(false)
  const [todayFilter, setTodayFilter] = useState<TodayFilter>(null)
  const [counterFocus, setCounterFocus] = useState<CounterKey | TodayFilterKey | null>(null)
  const [rightTab, setRightTab] = useState<RightTab>('livreurs')
  const [sessionDay, setSessionDay] = useState(localDayKey)
  useEffect(() => {
    const sync = () => setSessionDay(localDayKey())
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    const id = window.setInterval(sync, 60_000)
    return () => {
      window.removeEventListener('focus', sync)
      document.removeEventListener('visibilitychange', sync)
      window.clearInterval(id)
    }
  }, [])
  const sessionDayRef = sessionDay
  /**
   * Live session mirror — we only READ from sessionStorage on key change, and WRITE from
   * mutation helpers (never a sync effect). An effect that wrote on every state tick was
   * wiping storage with the pre-hydrate zeros (Strict Mode + same-commit race).
   * Key includes the local calendar day so counters + Derniers scans reset at midnight.
   */
  const sessionRef = useRef<SessionPersist>({ scanned: 0, dup: 0, err: 0, recent: [] })
  const [sessionStats, setSessionStats] = useState({ scanned: 0, dup: 0, err: 0 })
  const [recentScans, setRecentScans] = useState<RecentScanEntry[]>([])

  useEffect(() => {
    if (!scope) {
      sessionRef.current = { scanned: 0, dup: 0, err: 0, recent: [] }
      setSessionStats({ scanned: 0, dup: 0, err: 0 })
      setRecentScans([])
      return
    }
    const data = readExpeditionSession(scope, sessionDayRef)
    sessionRef.current = data
    setSessionStats({ scanned: data.scanned, dup: data.dup, err: data.err })
    setRecentScans(data.recent)
  }, [scope, sessionDayRef])

  const persistSession = useCallback(
    (next: SessionPersist) => {
      sessionRef.current = next
      setSessionStats({ scanned: next.scanned, dup: next.dup, err: next.err })
      setRecentScans(next.recent)
      if (scope) writeExpeditionSession(scope, sessionDayRef, next)
    },
    [scope, sessionDayRef],
  )
  const [lateAsk, setLateAsk] = useState<{
    key: string
    name: string
    count: number
    amountLabel: string
    lotIds: string[]
  } | null>(null)
  const [lateOpen, setLateOpen] = useState(false)
  const [historyRequest, setHistoryRequest] = useState(0)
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
  const recentTimer = useRef<number | null>(null)
  const flashTimers = useRef<number[]>([])
  const lastCamera = useRef<{ code: string; at: number }>({ code: '', at: 0 })
  const confirming = useRef(false)
  const guard = useRef(new ScannerGuard())
  /** Snapshot before optimistic apply — restore on network failure. */
  const stateBeforeScan = useRef<ScanState | null>(null)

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
  const toPrintCount = toPrint?.orderIds.length ?? pageKpis?.toPrint ?? 0
  const openCount = items.filter((i) => i.status !== 'SENT').length
  const toScanCount =
    missing?.total ??
    pageKpis?.toScan ??
    (state ? Math.max(0, state.printedCount - openCount) : null)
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

  // Initial focus once the station mounts — pause when the user leaves the field.
  useEffect(() => {
    if (state) focusScan()
  }, [Boolean(state), focusScan]) // eslint-disable-line react-hooks/exhaustive-deps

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

  const setState = useCallback((fn: (prev: ScanState) => ScanState) => {
    setLocalState((prev) => (prev ? fn(prev) : prev))
  }, [])

  const dropMissingOrder = useCallback((orderId: string) => {
    droppedMissing.current.add(orderId)
    setLocalMissing((prev) => {
      if (!prev) return prev
      const itemsNext = prev.items.filter((i) => i.orderId !== orderId)
      const removed = prev.items.length - itemsNext.length
      const previewComplete = prev.total <= prev.items.length
      const dec = removed > 0 ? removed : previewComplete ? 0 : 1
      if (dec === 0) return prev
      return { items: itemsNext, total: Math.max(0, prev.total - dec) }
    })
  }, [])

  const refreshAll = useCallback(async () => {
    seededPage.current = null
    seededState.current = null
    if (pageKey) await qc.invalidateQueries({ queryKey: pageKey })
    if (stateKey) void qc.invalidateQueries({ queryKey: stateKey })
    if (toPrintKey) void qc.invalidateQueries({ queryKey: toPrintKey })
    if (missingKey) void qc.invalidateQueries({ queryKey: missingKey })
    if (printedKey) void qc.invalidateQueries({ queryKey: printedKey })
  }, [qc, pageKey, stateKey, toPrintKey, missingKey, printedKey])

  // A send finished: today's manifests and the orders list are out of date; surface error summary for retry.
  const wasSending = useRef(false)
  useEffect(() => {
    if (!state) return
    if (wasSending.current && !state.sending) {
      const failed = state.items.filter((i) => i.status === 'FAILED' || i.issue?.severity === 'error')
      const ok = state.job?.okCount ?? state.items.filter((i) => i.status === 'SENT').length
      setSendSummary({ sent: ok, errors: failed })
      void qc.invalidateQueries({ queryKey: ['orders'] })
      seededPage.current = null
      if (pageKey) void qc.invalidateQueries({ queryKey: pageKey })
    }
    wasSending.current = state.sending
  }, [state, qc, pageKey])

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
    if (hidden.size || pendingSend.length) {
      seededPage.current = null
      if (pageKey) void qc.invalidateQueries({ queryKey: pageKey })
    }
  }, [busy, sending, hidden, pendingSend, qc, pageKey, waitingForToday, settleExpired])

  const fire = useCallback((tone: ScanTone) => {
    for (const id of flashTimers.current) window.clearTimeout(id)
    setInputFlash(tone)
    if (tone === 'warn' || tone === 'err') setInputShake((n) => n + 1)
    if (tone === 'err') {
      setErrorsPulse(true)
      setRightTab('errors')
    }
    flashTimers.current = [
      window.setTimeout(() => setInputFlash(null), FLASH_MS),
      window.setTimeout(() => setErrorsPulse(false), 420),
    ]
  }, [])

  const markRecent = useCallback((orderId: string) => {
    setRecentId(orderId)
    if (recentTimer.current) window.clearTimeout(recentTimer.current)
    recentTimer.current = window.setTimeout(() => setRecentId(null), BIG_FORMAT_MS)
  }, [])

  /** Sound + flash + banner + line highlight for one scan outcome (no full-page refetch). */
  const present = useCallback(
    (res: ScanResult) => {
      const fb = scanFeedback(t, res)
      scanBeep(fb.tone === 'ok' ? 'ok' : fb.tone === 'warn' ? 'double' : 'err')
      fire(fb.tone)
      setBanner(fb.banner)
      const prev = sessionRef.current
      const ref =
        res.result === 'ok'
          ? `#${cleanRef(res.item.ref)}`
          : res.result === 'duplicate' || res.result === 'rejected'
            ? `#${cleanRef(res.ref)}`
            : String(res.result === 'unknown' ? res.barcode : fb.banner.title).slice(0, 32)
      const entry: RecentScanEntry = {
        tone: fb.tone,
        ref,
        carrier:
          res.result === 'ok'
            ? (res.item.carrier?.name ?? '')
            : res.result === 'duplicate'
              ? t('exp.station.sessionDup')
              : '',
        at: Date.now(),
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        key: `${res.result}:${ref}`,
        count: 1,
      }
      const grouped = pushRecentScan(prev.recent, entry, SCAN_RING)
      const recent = grouped.recent
      if (res.result === 'ok') {
        markRecent(res.item.orderId)
        persistSession({ scanned: prev.scanned + (grouped.counted ? 1 : 0), dup: prev.dup, err: prev.err, recent })
        setAddedCarrier(res.item.issue?.severity === 'error' ? null : (res.item.carrier?.name ?? ''))
        if (res.item.status === 'SENT') setRightTab('livreurs')
        else setRightTab((tab) => (tab === 'toScan' ? 'toSend' : tab))
      } else if (res.result === 'duplicate') {
        persistSession({ scanned: prev.scanned, dup: prev.dup + (grouped.counted ? 1 : 0), err: prev.err, recent })
        setTintDupId(recent[0]?.id ?? entry.id)
        window.setTimeout(() => setTintDupId((cur) => (cur === (recent[0]?.id ?? entry.id) ? null : cur)), DUP_TINT_MS)
      } else {
        persistSession({ scanned: prev.scanned, dup: prev.dup, err: prev.err + (grouped.counted ? 1 : 0), recent })
        setAddedCarrier(null)
        if (res.result === 'rejected' && res.reason === 'label_stale' && pageKey) {
          seededPage.current = null
          void qc.invalidateQueries({ queryKey: pageKey })
        }
      }
    },
    [t, fire, markRecent, persistSession, pageKey, qc],
  )

  const submitScan = useCallback(
    (raw: string) => {
      const barcode = raw.trim()
      if (!token || !barcode) return
      // One scan at a time: a USB scanner can fire several in a row, the order must be kept.
      chain.current = chain.current.then(async () => {
        stateBeforeScan.current = localState
        try {
          const res = await postScan(token, { barcode, boutiqueId: opsBoutiqueId })
          // Confirm/roll local list from the response only — never refetch the whole page per scan.
          if (res.result === 'ok') {
            optimistic.current.set(res.item.orderId, res.item)
            dropMissingOrder(res.item.orderId)
          }
          setState((prev) => applyScanResult(prev, res))
          present(res)
        } catch {
          if (stateBeforeScan.current) setLocalState(stateBeforeScan.current)
          scanBeep('err')
          fire('err')
          const title = t('scanDispatch.error')
          setBanner({ tone: 'err', title, detail: '' })
          const prev = sessionRef.current
          const entry: RecentScanEntry = {
            tone: 'err',
            ref: title.slice(0, 32),
            carrier: '',
            at: Date.now(),
            id: `${Date.now()}-err`,
            key: `err:${title.slice(0, 32)}`,
            count: 1,
          }
          const grouped = pushRecentScan(prev.recent, entry, SCAN_RING)
          persistSession({
            scanned: prev.scanned,
            dup: prev.dup,
            err: prev.err + (grouped.counted ? 1 : 0),
            recent: grouped.recent,
          })
        }
      })
    },
    [token, opsBoutiqueId, t, setState, fire, present, dropMissingOrder, persistSession, localState],
  )

  function onSubmitScan(e: React.FormEvent) {
    e.preventDefault()
    // Prefer the live input value — controlled `code` can lag a paste/Enter in the same tick.
    const value = (inputRef.current?.value ?? code).trim()
    setCode('')
    if (!value) return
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
    if (toPrint.missingCarrier?.length) {
      if (!token) return
      void fetchCarrierAccounts(token).then((acc) => {
        const active = acc.items.filter(
          (a) => a.active && (a.hasCredentials || a.carrierKey === 'test' || a.carrierKey === 'internal'),
        )
        if (!active.length) toast.error(t('livreur.noActive'))
        else setAssignOpen(true)
      })
    } else onPrint(toPrint.orderIds)
  }

  // ——— scan list ———

  async function onRemove(orderId: string) {
    if (!token) return
    try {
      await deleteScanItem(token, orderId)
      setState((prev) => removeScanItem(prev, orderId))
      seededPage.current = null
      if (pageKey) void qc.invalidateQueries({ queryKey: pageKey })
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
    // Send is API-only (incl. in-house livreurs): never printLabelsFromClick / window.open / carrier portal.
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
    // Scan stays unlocked — only the send buttons show progress.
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
        focusScan()
      })
  }

  // ——— counters ———

  const lateCards = today?.late ?? []
  const lateWho = useMemo(() => {
    const byKey = new Map<string, { name: string; count: number; day: string }>()
    for (const c of lateCards) {
      const name = c.carrier?.name ?? '—'
      const k = `${c.carrier?.id ?? name}|${c.day}`
      const cur = byKey.get(k)
      if (cur) cur.count += c.orderCount
      else byKey.set(k, { name, count: c.orderCount, day: c.day })
    }
    return [...byKey.values()]
      .map((x) =>
        t('exp.late.whoPart', {
          carrier: x.name,
          count: x.count,
          date: shortDate(x.day),
        }),
      )
      .join(' · ')
  }, [lateCards, t])

  /** One Remettre target per livreur (all late lots for that carrier). */
  const lateByLivreur = useMemo(() => {
    type Row = {
      key: string
      name: string
      count: number
      amountLabel: string
      lotIds: string[]
      currency: string
      totalCod: number
      sameCurrency: boolean
      amounts: string[]
    }
    const map = new Map<string, Row>()
    for (const c of lateCards) {
      const key = c.carrier?.id ?? `name:${c.carrier?.name ?? '—'}`
      const name = c.carrier?.name ?? '—'
      const currency = c.currency || 'TND'
      const cur = map.get(key)
      if (!cur) {
        map.set(key, {
          key,
          name,
          count: c.orderCount,
          amountLabel: formatMoney(c.totalCod, currency),
          lotIds: [c.lotId],
          currency,
          totalCod: c.totalCod,
          sameCurrency: true,
          amounts: [formatMoney(c.totalCod, currency)],
        })
        continue
      }
      cur.count += c.orderCount
      cur.lotIds.push(c.lotId)
      cur.totalCod += c.totalCod
      if (cur.currency !== currency) cur.sameCurrency = false
      cur.amounts.push(formatMoney(c.totalCod, currency))
      cur.amountLabel = cur.sameCurrency
        ? formatMoney(cur.totalCod, cur.currency)
        : cur.amounts.join(' · ')
    }
    return [...map.values()]
  }, [lateCards])

  function onPickCounter(key: CounterKey) {
    setCounterFocus(key)
    if (key === 'toPrint') setPrintOpen(true)
    else if (key === 'toScan') {
      setRightTab('toScan')
    } else if (key === 'ready') {
      setRightTab('toSend')
      focusScan()
    } else {
      setRightTab('livreurs')
      setTodayFilter((cur) => (cur === key ? null : key))
    }
  }

  function onPickLate() {
    setLateOpen((v) => !v)
    setCounterFocus('late')
    setTodayFilter(null)
    setRightTab('livreurs')
    document.getElementById('exp-late-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  async function onLateHandOverLivreur() {
    if (!token || !lateAsk || lateAsk.lotIds.length === 0) return
    setBusy('lateHand')
    try {
      let handed = 0
      let failed = 0
      for (const lotId of lateAsk.lotIds) {
        const res = await handOverLot(token, lotId)
        handed += res.handedOver
        failed += res.failed.length
      }
      if (failed) toast.warning(t('lot.handOverFailed', { count: failed }))
      if (handed > 0) toast.success(t('lot.handOverDone', { count: handed, carrier: lateAsk.name }))
      setLateAsk(null)
      await refreshAll()
      void qc.invalidateQueries({ queryKey: ['orders'] })
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t('lot.handOverError'))
    } finally {
      setBusy(null)
    }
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

  const readyTotal = readyGroups.reduce((n, g) => n + g.summary.ready, 0)
  const pipelineAmounts: Record<CounterKey, number | null> = {
    toPrint: toPrint?.items ? toPrint.items.reduce((s, i) => s + i.cod, 0) : null,
    toScan: missing ? missing.items.reduce((s, i) => s + i.cod, 0) : null,
    ready: state ? summary.readyCod : null,
    sent: today ? today.cards.filter((c) => !c.handed).reduce((s, c) => s + c.totalCod, 0) : null,
    handed: today ? today.cards.filter((c) => c.handed).reduce((s, c) => s + c.totalCod, 0) : null,
  }
  const errorItems = useMemo(
    () => leftItems.filter((i) => i.status === 'FAILED' || i.issue?.severity === 'error'),
    [leftItems],
  )

  const pageNetworkDown =
    (pageQ.error instanceof ApiError && pageQ.error.status === NETWORK_ERROR_STATUS) ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  const pageServerError = pageQ.isError && !pageNetworkDown
  const pageFacing = pageQ.isError ? toUserFacingError(pageQ.error) : null
  const pageRequestRef = formatRequestRef(pageFacing?.requestId)
  const hasPageShell = Boolean(pageQ.data || localState || localToday || localToPrint)

  // Frame + skeletons as soon as access is known — inventory runs in parallel with the page payload.
  const skeletonShown = !accessLoaded || (pageQ.isPending && !hasPageShell)
  const sessionStarted = sessionStats.scanned + sessionStats.dup + sessionStats.err > 0

  // Keep the station usable after a failed refetch if we already have a shell; first-load failure → error panel (not « Connexion perdue »).
  if (skeletonShown) {
    return (
      <ExpeditionPageSkeleton />
    )
  }
  if (pageQ.isError && !hasPageShell) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 p-6 text-center">
        {pageNetworkDown ? (
          <>
            <WifiOff className="size-6 text-warning-strong" aria-hidden />
            <p className="text-body-md text-content">{t('scanDispatch.offline')}</p>
          </>
        ) : (
          <>
            <p className="text-heading-lg text-critical-strong">{t('scanDispatch.serverError')}</p>
            <p className="max-w-md text-body-md text-content-secondary">{t('scanDispatch.serverErrorDetail')}</p>
            {pageRequestRef ? (
              <p className="font-mono text-body-sm text-content-secondary">{t('scanDispatch.serverErrorRef', { id: pageRequestRef })}</p>
            ) : null}
          </>
        )}
        <Button type="button" size="sm" onClick={() => void pageQ.refetch()}>
          {t('scanDispatch.retry')}
        </Button>
      </div>
    )
  }

  const offline = pageNetworkDown
  const counterValues: Record<CounterKey, number | null> = {
    toPrint: pageQ.isSuccess ? toPrintCount : null,
    toScan: pageQ.isSuccess ? (toScanCount ?? pageKpis?.toScan ?? null) : null,
    ready: state ? summary.ready : pageQ.isSuccess ? (pageKpis?.ready ?? null) : null,
    sent: today ? today.counters.sent : null,
    handed: today ? today.counters.handedOver : null,
  }
  const lateCount = today ? today.counters.late : null
  const cards = today?.cards ?? []
  const todayColumn = (
    <TodayColumn
      cards={cards}
      late={[]}
      pending={pending}
      filter={todayFilter}
      onClearFilter={() => setTodayFilter(null)}
      canHandOver={canHandOver}
      loading={pageQ.isPending && canToday && !today}
      highlightManifestId={highlightManifestId}
      onChanged={() => void refreshAll().then(() => qc.invalidateQueries({ queryKey: ['orders'] }))}
      onOpenOrder={(orderId) => setOpenOrderId(orderId)}
      hideTitle
      historyRequest={historyRequest}
    />
  )

  const rightTabs: Array<{
    id: RightTab
    label: MessageKey
    count: number
    countMuted?: boolean
    countCritical?: boolean
    countPulse?: boolean
  }> = [
    { id: 'livreurs', label: 'exp.tab.livreurs', count: livreurCount, countMuted: livreurCount === 0 },
    {
      id: 'toScan',
      label: 'exp.tab.toScan',
      count: toScanCount ?? 0,
      countMuted: (toScanCount ?? 0) === 0,
    },
    { id: 'toSend', label: 'exp.tab.toSend', count: leftItems.length, countMuted: leftItems.length === 0 },
    {
      id: 'errors',
      label: 'exp.tab.errors',
      count: errorItems.length,
      countMuted: errorItems.length === 0,
      countCritical: errorItems.length > 0,
      countPulse: errorsPulse,
    },
  ]

  const recentLine = (item: ScanItem) => (
    <ScanLineRow
      key={item.orderId}
      item={item}
      flat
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

  const rightPanel = (
    <Card ref={todayRef} className="min-w-0 w-full self-start overflow-hidden p-0">
      <div className="flex min-h-11 items-center border-b border-surface-border-subtle px-2">
        <SegmentTabs
          ariaLabel={t('exp.tab.livreurs')}
          items={rightTabs.map((tab) => ({
            id: tab.id,
            label: t(tab.label),
            count: tab.count,
            countMuted: tab.countMuted,
            countCritical: tab.countCritical,
            countPulse: tab.countPulse,
          }))}
          value={rightTab}
          onChange={setRightTab}
        />
      </div>
      <div>
        {rightTab === 'livreurs' ? todayColumn : null}
        {rightTab === 'toScan' ? (
          <div ref={toScanRef}>
            <ToScanSection
              total={missing?.total ?? 0}
              items={missing?.items ?? []}
              loading={false}
              error={false}
              hideHeading
              onSeeAll={() => navigate('/app/orders/expedition/parcels?scope=missing')}
            />
          </div>
        ) : null}
        {rightTab === 'toSend' ? (
          <div ref={listRef}>
            {leftItems.length === 0 ? (
              state && state.printedCount === 0 ? (
                <CompactEmpty
                  icon={Printer}
                  title={t('exp.toSend.needPrintTitle')}
                  line={t('exp.toSend.needPrintLine')}
                  action={
                    stationOn && toPrintCount > 0 ? (
                      <Button type="button" variant="secondary" onClick={onPrintAll}>
                        {t('exp.banner.printAction')}
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <CompactEmpty icon={ScanLine} title={t('exp.toSend.emptyTitle')} line={t('exp.toSend.empty')} />
              )
            ) : (
              groups.map((g) => {
                const preview = g.items.slice(0, STATION_PREVIEW)
                const more = Math.max(g.items.length - STATION_PREVIEW, 0)
                return (
                  <SendGroup key={g.key} group={g} sending={sending || busy === 'send'} onSend={() => startSend(g)}>
                    {preview.map((i) => recentLine(i))}
                    {more > 0 ? (
                      <div className="flex justify-center border-b border-surface-border-subtle py-2">
                        <Button
                          type="button"
                          variant="tertiary"
                          size="sm"
                          onClick={() => navigate('/app/orders/expedition/parcels?scope=batch')}
                        >
                          {t('exp.seeAll', { count: g.items.length })}
                        </Button>
                      </div>
                    ) : null}
                  </SendGroup>
                )
              })
            )}
          </div>
        ) : null}
        {rightTab === 'errors' ? (
          <div>
            {errorItems.length === 0 ? (
              <CompactEmpty icon={AlertTriangle} title={t('exp.errors.emptyTitle')} line={t('exp.errors.emptyLine')} />
            ) : (
              errorItems.map((i) => recentLine(i))
            )}
            {sendSummary?.errors.length && !sending ? (
              <div className="flex justify-end border-t border-surface-border-subtle px-3 py-2">
                <Button type="button" size="sm" loading={busy === 'retry'} disabled={busy !== null} onClick={() => void onRetryErrors()}>
                  {t('exp.group.retryErrors')}
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </Card>
  )

  /** Primary header CTA: send when ready; print stays in the left station card (not duplicated here). */
  const primaryAction =
    stationOn && readyTotal > 0 ? (
      <Button
        type="button"
        variant="primary"
        size="sm"
        disabled={sending || busy !== null}
        onClick={() => startSend()}
      >
        <Send />
        <span className="max-md:hidden">
          {t(readyGroups.length > 1 ? 'exp.group.sendAll' : 'exp.group.send', { count: readyTotal })}
        </span>
        <span className="md:hidden">{readyTotal}</span>
      </Button>
    ) : null

  const openHistory = () => {
    setRightTab('livreurs')
    setHistoryRequest((n) => n + 1)
  }

  const headerActions = (
    <ResponsiveHeaderActions
      primary={primaryAction}
      overflow={[
        ...(stationOn && toPrintCount > 0
          ? [
              {
                id: 'print',
                label: t(toPrintCount === 1 ? 'exp.header.print.one' : 'exp.header.print', {
                  count: toPrintCount,
                }),
                icon: <Printer />,
                onSelect: () => onPrintAll(),
              },
            ]
          : []),
        {
          id: 'history',
          label: t('exp.header.history'),
          onSelect: openHistory,
        },
        ...(stationOn
          ? [
              {
                id: 'reprint',
                label: t('exp.menu.reprint'),
                icon: <Printer />,
                onSelect: () => setReprintOpen(true),
              },
            ]
          : []),
      ]}
      desktop={
        <>
          {stationOn ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <IconButton variant="secondary" size="icon" label={t('orders.moreActions')} icon={<MoreHorizontal />} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {toPrintCount > 0 ? (
                  <DropdownMenuItem
                    onSelect={() => onPrintAll()}
                    disabled={busy !== null}
                  >
                    <Printer />
                    {t(toPrintCount === 1 ? 'exp.header.print.one' : 'exp.header.print', {
                      count: toPrintCount,
                    })}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem onSelect={openHistory}>{t('exp.header.history')}</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setReprintOpen(true)}>
                  <Printer />
                  {t('exp.menu.reprint')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button type="button" variant="secondary" onClick={openHistory}>
              {t('exp.header.history')}
            </Button>
          )}
          {stationOn && readyTotal > 0 ? (
            <Button
              type="button"
              variant="primary"
              disabled={sending || busy !== null}
              onClick={() => startSend()}
            >
              <Send />
              {t(readyGroups.length > 1 ? 'exp.group.sendAll' : 'exp.group.send', { count: readyTotal })}
            </Button>
          ) : null}
        </>
      }
    />
  )

  return (
    <div className="relative flex h-full min-h-0 flex-col" onKeyDownCapture={onKeyDownCapture} onKeyUpCapture={onKeyUpCapture}>
      <StickyTableShell
        header={
          <PageHeaderRow actions={headerActions}>
            <HelpTooltip text={t('exp.help')} side="bottom" />
            <span className="rounded-full bg-fill px-2.5 py-0.5 text-body-sm text-content-secondary">
              {t('exp.header.today', {
                date: new Date().toLocaleDateString(currentAppDateLocale(), {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
                  timeZone: TUNIS_TIME_ZONE,
                }),
              })}
            </span>
            {boutiques.length > 1 ? (
              <label className="inline-flex items-center gap-1.5 text-body-sm text-content-secondary">
                <span className="sr-only">{t('brandFilter.opsFilter')}</span>
                <select
                  className="h-7 max-w-[10rem] rounded-full border-0 bg-fill px-2.5 text-body-sm text-content"
                  aria-label={t('brandFilter.opsFilter')}
                  value={opsBoutiqueId ?? ''}
                  onChange={(e) => setOpsBoutiqueId(e.target.value || null)}
                >
                  <option value="">{t('brandFilter.opsFilterAll')}</option>
                  {boutiques.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {testMode ? (
              <span className="rounded-full bg-warning-soft px-2 py-0.5 text-badge text-warning-strong">
                {t('scanDispatch.testMode')}
              </span>
            ) : null}
          </PageHeaderRow>
        }
        contentClassName="gap-4"
      >
      {offline ? (
        <Banner tone="warning" icon={WifiOff} title={t('scanDispatch.offline')} />
      ) : null}
      {pageServerError ? (
        <Banner
          tone="critical"
          title={t('scanDispatch.serverError')}
          description={
            <>
              {t('scanDispatch.serverErrorDetail')}
              {pageRequestRef ? (
                <span className="ms-2 font-mono text-body-xs opacity-70">
                  {t('scanDispatch.serverErrorRef', { id: pageRequestRef })}
                </span>
              ) : null}
            </>
          }
          actions={
            <Button type="button" variant="secondary" size="sm" className="h-7 rounded-full px-2.5" onClick={() => void pageQ.refetch()}>
              {t('scanDispatch.retry')}
            </Button>
          }
        />
      ) : null}

      <NoActiveCarrierBanner />

      {stationOn && lateCount != null && lateCount > 0 ? (
        <LateStrip
          total={lateCount}
          who={lateWho}
          onView={onPickLate}
          rows={lateByLivreur.map((row) => ({
            key: row.key,
            name: row.name,
            count: row.count,
            amountLabel: row.amountLabel,
            onHandOver: () => {
              if (!canHandOver) {
                onPickLate()
                return
              }
              setLateAsk({
                key: row.key,
                name: row.name,
                count: row.count,
                amountLabel: row.amountLabel,
                lotIds: row.lotIds,
              })
            },
          }))}
        />
      ) : null}
      {stationOn && lateOpen && lateCards.length > 0 ? (
        <Card className="-mt-2 overflow-hidden p-0">
          <ul className="divide-y divide-surface-border-subtle">
          {lateCards.map((card) => (
            <li key={card.lotId} className="flex flex-wrap items-center gap-2 px-3 py-2 text-body-md">
              <LivreurLogo carrierKey={card.carrier?.carrierKey ?? 'none'} size="sm" />
              <span className="font-medium">{card.carrier?.name ?? '—'}</span>
              <span className="font-mono text-body-sm text-content-secondary" dir="ltr">
                {card.ref}
              </span>
              <span className="text-content-secondary">
                {shortDate(card.day)} · {card.orderCount}
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="ms-auto"
                onClick={() => navigate(`/app/orders/expedition/lots/${encodeURIComponent(card.lotId)}`)}
              >
                {t('exp.livreur.parcels')}
              </Button>
            </li>
          ))}
          </ul>
        </Card>
      ) : null}

      {(pageQ.data?.carrierAlerts ?? []).map((alert) => (
        <Banner
          key={alert.id}
          tone="critical"
          role="alert"
          title={
            alert.balanceInsufficient
              ? t('exp.banner.balanceInsufficient', { carrier: alert.name })
              : t('exp.banner.keyRefused', { carrier: alert.name })
          }
          actions={
            <Button asChild type="button" variant="secondary" size="sm" className="h-7 rounded-full px-2.5">
              <Link to="/app/settings/livraison?tab=transporteurs">{t('exp.banner.keyRefusedFix')}</Link>
            </Button>
          }
        />
      ))}

      {stationOn ? (
        <div data-skeleton-block="kpi">
          <ExpeditionPipeline
            values={counterValues}
            amounts={pipelineAmounts}
            active={counterFocus ?? todayFilter}
            onPick={onPickCounter}
            reprintNote={
              !sending && toPrint && toPrint.reprintCount > 0
                ? t('exp.banner.reprintNote', { count: toPrint.reprintCount })
                : null
            }
          />
        </div>
      ) : null}

      <div
        className={cn(
          'grid min-h-0 flex-1 items-start gap-4',
          stationOn && 'grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)]',
        )}
      >
        {stationOn ? (
          <aside className="sticky top-[calc(var(--sticky-header-h,0px)+1rem)] flex max-h-[calc(100dvh-var(--sticky-header-h,0px)-2rem)] w-full min-w-0 flex-col gap-3 self-start overflow-y-auto lg:w-[360px]">
            <Card className="overflow-hidden p-0">
              <header className="flex h-11 items-center gap-2 border-b border-surface-border-subtle px-4">
                <h3 className="text-heading-md">{t('exp.station.title')}</h3>
                <HelpTooltip text={t('exp.station.help')} side="bottom" />
                <span
                  className={cn(
                    'ms-auto inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-badge',
                    scanFocused ? 'bg-success-soft text-success-strong' : 'bg-fill text-muted-foreground',
                  )}
                >
                  <span
                    className={cn(
                      'size-1.5 rounded-full',
                      scanFocused ? 'bg-success-strong' : 'bg-muted-foreground/50',
                      scanFocused && motionOn && 'animate-[exp-breathe_2s_ease-in-out_infinite]',
                    )}
                    aria-hidden
                  />
                  {scanFocused ? t('exp.station.ready') : t('exp.station.paused')}
                </span>
              </header>
              <div className="space-y-2.5 p-4">
                <motion.form
                  onSubmit={onSubmitScan}
                  className="flex items-center gap-2"
                  animate={motionOn && inputShake ? { x: [0, 3, -3, 3, -3, 0] } : { x: 0 }}
                  transition={{ duration: SHAKE_MS / 1000, ease: EXP_EASE }}
                >
                  <Input
                    ref={inputRef}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder={t('scanDispatch.scan.placeholder')}
                    aria-label={t('scanDispatch.scan.label')}
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    onFocus={() => setScanFocused(true)}
                    onBlur={() => setScanFocused(false)}
                    className={cn(
                      'h-12 flex-1 font-mono text-base transition-[box-shadow,border-color] duration-150 ease-[var(--motion-ease-enter)]',
                      inputFlash === 'ok' && 'border-success-strong ring-2 ring-success-strong/35',
                      inputFlash === 'warn' && 'border-warning-strong ring-2 ring-warning-strong/35',
                      inputFlash === 'err' && 'border-critical-strong ring-2 ring-critical-strong/35',
                    )}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="lg"
                    className="h-12"
                    aria-pressed={cameraOn}
                    onClick={() => {
                      setCameraOn((v) => !v)
                      focusScan()
                    }}
                  >
                    <Camera />
                    {cameraOn ? t('scanDispatch.scan.cameraOff') : t('scanDispatch.scan.camera')}
                  </Button>
                </motion.form>
                {cameraOn ? (
                  <QrCameraPane
                    active={cameraOn}
                    elementId="exp-scan-camera"
                    onDecode={onCameraDecode}
                    className="mx-auto max-h-56 max-w-sm overflow-hidden rounded-lg"
                  />
                ) : null}
                {banner ? (
                  <div role="status" className={cn('rounded-[10px] border px-3 py-2.5 text-center', TONE_PANEL[banner.tone])}>
                    <div className="text-heading-lg font-medium leading-tight tracking-tight">{banner.title}</div>
                    {banner.detail ? <div className="mt-0.5 text-body-sm opacity-80">{banner.detail}</div> : null}
                    {banner.tone === 'ok' && addedCarrier ? (
                      <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-0.5 text-body-sm text-content">
                        {addedCarrier} · {t('exp.scan.added')}
                      </div>
                    ) : null}
                    {banner.link ? (
                      <Link to={banner.link.to} className="mt-1.5 inline-block text-body-sm underline underline-offset-2">
                        {banner.link.label}
                      </Link>
                    ) : null}
                    {banner.nidHint ? <IntigoNidHint caption={t('scanDispatch.intigo.nidWhere')} /> : null}
                    {banner.printIntigo ? (
                      <div className="mt-2">
                        <Button
                          size="sm"
                          loading={busy === 'print'}
                          disabled={busy !== null}
                          onClick={() => onPrint([banner.printIntigo!.orderId])}
                        >
                          <Printer />
                          {t(banner.printIntigo.reprint ? 'scanDispatch.intigo.reprint' : 'scanDispatch.intigo.printBordereau')}
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
                {sessionStarted ? (
                  <p className="nums text-body-sm text-content-secondary" aria-live="polite">
                    <RollingNumber value={sessionStats.scanned} />{' '}
                    {t(sessionStats.scanned === 1 ? 'exp.station.sessionScanned.one' : 'exp.station.sessionScanned')}
                    {' · '}
                    <RollingNumber value={sessionStats.dup} />{' '}
                    {t(sessionStats.dup === 1 ? 'exp.station.sessionDup.one' : 'exp.station.sessionDup')}
                    {' · '}
                    <span className={cn(sessionStats.err > 0 && 'text-critical-strong')}>
                      <RollingNumber value={sessionStats.err} />{' '}
                      {t(sessionStats.err === 1 ? 'exp.station.sessionErr.one' : 'exp.station.sessionErr')}
                    </span>
                  </p>
                ) : null}
                {resumedCount > 0 ? (
                  <div className="flex flex-wrap items-center gap-2 text-body-sm text-content-secondary">
                    {t(resumedCount === 1 ? 'exp.resume.one' : 'exp.resume', { count: resumedCount })}
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      className="h-auto px-0 text-content"
                      disabled={busy === 'resume'}
                      onClick={() => setStartOverAsk(true)}
                    >
                      {t('exp.resume.startOver')}
                    </Button>
                  </div>
                ) : null}
              </div>
              {readyGroups.length > 0 || sending || sendSummary ? (
                <div className="space-y-1.5 border-t border-surface-border-subtle bg-surface-secondary px-4 py-3">
                  {readyGroups.map((g) => (
                    <div key={g.key} className="flex items-center gap-2 py-1">
                      <LivreurLogo carrierKey={g.items[0]?.carrier?.carrierKey ?? 'none'} size="sm" />
                      <b className="min-w-0 truncate text-body-md">{g.name}</b>
                      <span className="shrink-0 text-body-sm text-content-secondary tabular-nums">
                        {t('scanDispatch.group.meta', { count: g.summary.ready, amount: formatMoney(g.cod) })}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        className="ms-auto"
                        disabled={g.summary.ready === 0 || sending || busy === 'send'}
                        onClick={() => startSend(g)}
                      >
                        {t('exp.group.send', { count: g.summary.ready })}
                      </Button>
                    </div>
                  ))}
                  {sending ? (
                    <div className="rounded-lg bg-info-soft px-2.5 py-2 text-info-strong" role="status">
                      <div className="flex items-center gap-2 text-body-md">
                        <Spinner className="size-3.5" />
                        {progress
                          ? t('exp.group.sending', { done: progress.done, total: progress.total })
                          : t('ship.send.sending')}
                        <span className="ms-auto text-body-sm font-normal">
                          {progress && progress.total ? `${progress.done} / ${progress.total}` : ''}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-current/15">
                        <div
                          className="h-full rounded-full bg-current transition-[width] duration-300 ease-[var(--motion-ease-enter)]"
                          style={{
                            width: `${progress && progress.total ? (progress.done / progress.total) * 100 : 0}%`,
                          }}
                        />
                      </div>
                    </div>
                  ) : null}
                  {sendSummary && !sending ? (
                    <div className="space-y-1.5 rounded-lg bg-surface-2 px-2.5 py-2">
                      <p className="text-body-sm">
                        {sendSummary.errors.length
                          ? t('exp.group.sendSummary', { sent: sendSummary.sent, errors: sendSummary.errors.length })
                          : t('exp.group.sendSummary.ok', { sent: sendSummary.sent })}
                      </p>
                      {sendSummary.errors.length > 0 ? (
                        <Button
                          type="button"
                          size="sm"
                          loading={busy === 'retry'}
                          disabled={busy !== null}
                          onClick={() => void onRetryErrors()}
                        >
                          {t('exp.group.retryErrors')}
                        </Button>
                      ) : (
                        <Button type="button" variant="ghost" size="sm" onClick={() => setSendSummary(null)}>
                          {t('common.cancel')}
                        </Button>
                      )}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </Card>

            {toPrintCount > 0 ? (
              <Card className="overflow-hidden p-0">
                <div className="flex h-10 items-center border-b border-surface-border-subtle px-3.5 text-body-md font-medium">
                  {t(toPrintCount === 1 ? 'exp.station.toPrintTitle.one' : 'exp.station.toPrintTitle', {
                    count: toPrintCount,
                  })}
                </div>
                <ul className="divide-y divide-surface-border-subtle">
                  {(toPrint?.items ?? []).slice(0, 5).map((item) => (
                    <li
                      key={item.orderId}
                      className="grid grid-cols-[auto_minmax(0,1fr)_minmax(8rem,14rem)] items-start gap-2 px-3.5 py-2 text-body-sm"
                    >
                      <span className="font-mono font-medium" dir="ltr">
                        #{cleanRef(item.ref)}
                      </span>
                      <span className="flex min-w-0 items-center gap-1.5 truncate text-content-secondary">
                        <span className="truncate">{item.customerName}</span>
                        <BrandChip boutique={item.boutique} />
                      </span>
                      <span className="flex min-w-0 flex-col items-end gap-1 text-content-secondary">
                        <span className="truncate">{item.carrierName || '—'}</span>
                        <IntigoParcelChip
                          carrierKey={item.carrierKey}
                          trackingNumber={item.trackingNumber}
                          shipmentLastError={item.shipmentLastError}
                          intigoPickupConfigured={item.intigoPickupConfigured}
                          onRetry={
                            item.shipmentLastError && token
                              ? () => {
                                  void retryIntigoCreate(token, item.orderId).then(() => refreshAll())
                                }
                              : undefined
                          }
                        />
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="border-t border-surface-border-subtle p-3">
                  <Button
                    type="button"
                    className="w-full"
                    loading={busy === 'print'}
                    disabled={busy !== null}
                    onClick={onPrintAll}
                  >
                    <Printer />
                    {t(toPrintCount === 1 ? 'exp.station.printLabels.one' : 'exp.station.printLabels', {
                      count: toPrintCount,
                    })}
                  </Button>
                </div>
              </Card>
            ) : sessionStarted ? (
              <Card className="overflow-hidden p-0">
                <div className="flex h-10 items-center border-b border-surface-border-subtle px-3.5 text-body-md font-medium">
                  {t('exp.station.recentScans')}
                </div>
                {recentScans.length === 0 ? (
                  <p className="px-3.5 py-3 text-body-sm text-content-secondary">{t('exp.station.allCaughtUp')}</p>
                ) : (
                  <ul className="space-y-0.5 px-2 py-2" aria-label={t('exp.station.recentScans')}>
                    <AnimatePresence initial={false}>
                      {recentScans.map((entry) => (
                        <motion.li
                          key={entry.id}
                          layout
                          initial={motionOn ? { y: -6, opacity: 0 } : false}
                          animate={{ y: 0, opacity: 1 }}
                          exit={motionOn ? { opacity: 0 } : undefined}
                          transition={{ duration: motionOn ? 0.15 : 0, ease: EXP_EASE }}
                          className={cn(
                            'grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 rounded-md px-1.5 py-1 text-body-sm',
                            entry.tone === 'warn' && tintDupId === entry.id && 'bg-warning-soft',
                            entry.tone === 'err' && 'bg-critical-soft/40',
                            recentId && entry.ref.includes(recentId) && 'bg-[var(--dt-selected)]',
                          )}
                        >
                          <span className="min-w-0 truncate font-mono font-medium">{recentScanLabel(entry)}</span>
                          <span className="max-w-[7rem] truncate text-content-secondary">{entry.carrier || '—'}</span>
                          <span className="tabular-nums text-content-secondary">
                            {formatAppTime(new Date(entry.at).toISOString())}
                          </span>
                        </motion.li>
                      ))}
                    </AnimatePresence>
                  </ul>
                )}
              </Card>
            ) : (
              <p className="flex items-center gap-1.5 px-1 text-body-sm text-content-secondary">
                <Check className="size-3.5 text-success-strong" strokeWidth={2.5} aria-hidden />
                {t('exp.station.allCaughtUp')}
              </p>
            )}
          </aside>
        ) : null}

        {stationOn ? (
          rightPanel
        ) : (
          <aside className="mx-auto w-full max-w-3xl min-w-0">
            {!parcelOnly && canStation ? (
              <p className="mb-3 rounded-xl bg-surface-secondary px-3 py-2 text-body-md text-content-secondary">
                {t('exp.parcelOnlyOff')}
              </p>
            ) : null}
            {todayColumn}
          </aside>
        )}
      </div>
      </StickyTableShell>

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
      <ConfirmModal
        open={lateAsk != null}
        onOpenChange={(o) => {
          if (!o && busy !== 'lateHand') setLateAsk(null)
        }}
        tone="danger"
        title={
          lateAsk
            ? t(lateAsk.count === 1 ? 'exp.remise.titleTo.one' : 'exp.remise.titleTo', {
                count: lateAsk.count,
                carrier: lateAsk.name,
                amount: lateAsk.amountLabel,
              })
            : t('exp.remise.title.one')
        }
        confirmLabel={
          lateAsk
            ? t(lateAsk.count === 1 ? 'exp.remise.confirm.one' : 'exp.remise.confirm', {
                count: lateAsk.count,
              })
            : t('exp.remise.confirm.one')
        }
        cancelLabel={t('common.cancel')}
        loading={busy === 'lateHand'}
        onConfirm={() => void onLateHandOverLivreur()}
        body={<p>{t('lot.handOverHint')}</p>}
      />

      <Sheet open={openOrderId != null} onOpenChange={(o) => !o && setOpenOrderId(null)}>
        <SheetContent side="right" showCloseButton={false} className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
          <ModalHeader
            title={
              orderDetailQ.data
                ? `#${cleanRef(orderDetailQ.data.externalNumber ?? openOrderId ?? '')}`
                : t('exp.title')
            }
            onClose={() => setOpenOrderId(null)}
          />
          <ModalBody className="space-y-3">
            {orderDetailQ.isPending ? (
              <div className="space-y-2" aria-busy>
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            ) : orderDetailQ.isError || !orderDetailQ.data ? (
              <p className="text-body-md text-critical-strong">{t('exp.error.load')}</p>
            ) : (
              <>
                <dl className="space-y-2 text-body-md">
                  <div>
                    <dt className="text-content-secondary">{t('orders.col.client')}</dt>
                    <dd className="font-medium">{orderDetailQ.data.customerName}</dd>
                  </div>
                  <div>
                    <dt className="text-content-secondary">{t('orders.deliveryStatus')}</dt>
                    <dd className="font-medium">{t(`workflow.status.${orderDetailQ.data.status}` as MessageKey)}</dd>
                  </div>
                  <div>
                    <dt className="text-content-secondary">COD</dt>
                    <dd className="font-semibold tabular-nums">
                      {formatMoney(Number(orderDetailQ.data.total ?? 0), orderDetailQ.data.currency ?? 'TND')}
                    </dd>
                  </div>
                  {orderDetailQ.data.trackingNumber ? (
                    <div>
                      <dt className="text-content-secondary">{t('orders.primary.carrierTracking')}</dt>
                      <dd className="font-mono text-body-sm" dir="ltr">
                        {orderDetailQ.data.fulfillmentExternalId
                          ? `${orderDetailQ.data.fulfillmentExternalId} · ${orderDetailQ.data.trackingNumber}`
                          : orderDetailQ.data.trackingNumber}
                      </dd>
                    </div>
                  ) : null}
                </dl>
                <Link
                  to={`/app/orders?order=${encodeURIComponent(orderDetailQ.data.id)}`}
                  className={cn(buttonVariants({ variant: 'secondary', size: 'lg' }), 'w-full')}
                >
                  <ExternalLink className="size-4" aria-hidden />
                  {t('exp.order.open')}
                </Link>
              </>
            )}
          </ModalBody>
        </SheetContent>
      </Sheet>
    </div>
  )
}

/** Small picture: the NID barcode sits at the top of the Intigo bordereau. */
function IntigoNidHint({ caption }: { caption: string }) {
  return (
    <figure className="mx-auto mt-2 w-[9.5rem]">
      <svg viewBox="0 0 120 150" className="h-auto w-full rounded-md border border-surface-border bg-white" aria-hidden>
        <rect x="6" y="6" width="108" height="138" rx="4" fill="#fff" stroke="#d4d4d4" />
        <rect x="14" y="14" width="40" height="8" rx="1" fill="#e5e5e5" />
        <rect x="14" y="28" width="92" height="28" rx="2" fill="#fef3c7" stroke="#d97706" strokeWidth="1.5" />
        <g fill="#171717">
          <rect x="20" y="34" width="2" height="16" />
          <rect x="24" y="34" width="1" height="16" />
          <rect x="27" y="34" width="3" height="16" />
          <rect x="32" y="34" width="1" height="16" />
          <rect x="35" y="34" width="2" height="16" />
          <rect x="39" y="34" width="1" height="16" />
          <rect x="42" y="34" width="3" height="16" />
          <rect x="47" y="34" width="1" height="16" />
          <rect x="50" y="34" width="2" height="16" />
          <rect x="54" y="34" width="1" height="16" />
          <rect x="57" y="34" width="3" height="16" />
          <rect x="62" y="34" width="2" height="16" />
          <rect x="66" y="34" width="1" height="16" />
          <rect x="69" y="34" width="2" height="16" />
          <rect x="73" y="34" width="1" height="16" />
          <rect x="76" y="34" width="3" height="16" />
          <rect x="81" y="34" width="1" height="16" />
          <rect x="84" y="34" width="2" height="16" />
          <rect x="88" y="34" width="1" height="16" />
          <rect x="91" y="34" width="3" height="16" />
          <rect x="96" y="34" width="2" height="16" />
        </g>
        <rect x="14" y="64" width="70" height="5" rx="1" fill="#e5e5e5" />
        <rect x="14" y="74" width="92" height="4" rx="1" fill="#f5f5f5" />
        <rect x="14" y="82" width="80" height="4" rx="1" fill="#f5f5f5" />
        <rect x="14" y="90" width="86" height="4" rx="1" fill="#f5f5f5" />
        <rect x="14" y="104" width="44" height="28" rx="2" fill="#f5f5f5" />
        <rect x="64" y="104" width="42" height="28" rx="2" fill="#f5f5f5" />
      </svg>
      <figcaption className="mt-1 text-body-xs text-content-secondary">{caption}</figcaption>
    </figure>
  )
}
