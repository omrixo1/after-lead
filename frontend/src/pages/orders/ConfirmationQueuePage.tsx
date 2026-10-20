import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Ban,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleDollarSign,
  ClipboardCopy,
  Clock,
  Copy,
  Flame,
  FlaskConical,
  HelpCircle,
  ListOrdered,
  Loader2,
  MapPinOff,
  Moon,
  Package,
  Pause,
  Phone,
  PhoneForwarded,
  PhoneMissed,
  PhoneOff,
  Play,
  SkipForward,
  Square,
  Sun,
  Sunrise,
  Target,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react'
import { Link } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { fetchShipperDivisions } from '@/lib/shipper-api'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { fetchOrderSources } from '@/lib/orders-api'
import { previewOrderStock, type StockPreviewResult } from '@/lib/inventory-api'
import { fetchShippingSettings } from '@/lib/shipping-api'
import { ApiError } from '@/lib/api'
import {
  beaconReleaseLocks,
  confirmationHeartbeat,
  endConfirmationSession,
  fetchConfirmationNext,
  fetchConfirmationSession,
  fetchConfirmationSettings,
  openConfirmationStream,
  OUTCOME_LABELS,
  pauseConfirmationSession,
  patchConfirmationOrder,
  resumeConfirmationSession,
  saveConfirmationPrefs,
  skipConfirmationOrder,
  startConfirmationSession,
  submitConfirmationOutcome,
  undoConfirmationAttempt,
  whatsappUrl,
  type CallOutcome,
  type ConfirmStatusTarget,
  type ConfirmationOrderCard,
  type ConfirmationPrefs,
  type ConfirmationSessionState,
  type RecallPreset,
  type TenantConfirmationSettings,
} from '@/lib/confirmation-api'
import { formatOrderRef } from '@/lib/format-order-ref'
import { cn } from '@/lib/utils'
import { dt, dtFont, statusTone } from '@/components/data-table'
const MANAGER_ROLES = new Set(['OWNER', 'TENANT_ADMIN'])

const RECALL_OPTIONS: Array<{
  id: Exclude<RecallPreset, 'custom' | 'tomorrow_10'>
  label: string
  minutes?: number
  kind: 'relative' | 'tonight' | 'tomorrow_morning' | 'tomorrow_afternoon'
  Icon: typeof Clock
}> = [
  { id: '30m', label: 'Dans 30 min', minutes: 30, kind: 'relative', Icon: Clock },
  { id: '1h', label: 'Dans 1 heure', minutes: 60, kind: 'relative', Icon: Clock },
  { id: '2h', label: 'Dans 2 heures', minutes: 120, kind: 'relative', Icon: Clock },
  { id: 'tonight_18', label: 'Ce soir', kind: 'tonight', Icon: Moon },
  { id: 'tomorrow_morning', label: 'Demain matin', kind: 'tomorrow_morning', Icon: Sunrise },
  { id: 'tomorrow_afternoon', label: 'Demain après-midi', kind: 'tomorrow_afternoon', Icon: Sun },
]

/** Aperçu horaire côté client (Afrique/Tunis) — le serveur reclampe aux horaires de travail. */
function recallHint(kind: (typeof RECALL_OPTIONS)[number]['kind'], minutes?: number): string {
  const now = new Date()
  const fmt = new Intl.DateTimeFormat('fr-TN', {
    timeZone: 'Africa/Tunis',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  if (kind === 'relative' && minutes != null) {
    return fmt.format(new Date(now.getTime() + minutes * 60_000))
  }
  if (kind === 'tonight') return '18:00'
  if (kind === 'tomorrow_morning') return 'demain 09:00'
  if (kind === 'tomorrow_afternoon') return 'demain 14:00'
  return ''
}

const CONFIRM_STATUS_OPTIONS: Array<{
  id: ConfirmStatusTarget
  label: string
  hint: string
  Icon: typeof CheckCircle2
}> = [
  {
    id: 'CONFIRMED',
    label: 'Confirmée',
    hint: 'Prête à traiter',
    Icon: CheckCircle2,
  },
  {
    id: 'AWAITING_STOCK',
    label: 'En attente du stock',
    hint: 'Réserver plus tard',
    Icon: Package,
  },
  {
    id: 'POSTPONED',
    label: 'Reportée',
    hint: 'Reporter la suite',
    Icon: CalendarClock,
  },
]

const CANCEL_REASONS = [
  { id: 'client_cancelled', label: 'Client a annulé' },
  { id: 'duplicate', label: 'Doublon' },
  { id: 'fake_number', label: 'Faux numéro' },
  { id: 'other', label: 'Autre' },
] as const

const OTHER_OUTCOMES: Array<{ id: CallOutcome; label: string; Icon: typeof CheckCircle2 }> = [
  { id: 'delivery_refuse', label: 'Refus livraison', Icon: Package },
  { id: 'fake_number', label: 'Faux numéro', Icon: PhoneOff },
  { id: 'wrong_number', label: 'Mauvais numéro', Icon: PhoneMissed },
  { id: 'duplicate', label: 'Doublon', Icon: Copy },
  { id: 'product_unavailable', label: 'Produit indisponible', Icon: Ban },
  { id: 'out_of_zone', label: 'Hors zone', Icon: MapPinOff },
  { id: 'test_order', label: 'Commande test', Icon: FlaskConical },
]

const btnBase =
  'inline-flex h-10 items-center justify-center rounded-md text-[13px] font-medium transition-colors disabled:opacity-50'
const btnSoft =
  'border border-neutral-200 bg-white text-neutral-800 hover:bg-neutral-50 dark:border-white/10 dark:bg-[#2a2a2a] dark:text-neutral-100 dark:hover:bg-white/5'

function money(n: number, currency = 'TND') {
  return `${n.toFixed(3)} ${currency}`
}

type UndoToast = { attemptId: string; label: string; expiresAt: number }

type SessionEndSummary = {
  agentName: string
  processed: number
  confirmed: number
  durationMs: number
  waiting: number
}

function formatSessionDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  if (h > 0) return `${h} h ${m} min ${s} s`
  if (m > 0) return `${m} min ${s} s`
  return `${s} s`
}

function sessionActiveDurationMs(session: NonNullable<ConfirmationSessionState['session']>): number {
  const now = Date.now()
  const started = new Date(session.startedAt).getTime()
  let pausedMs = session.pausedMs
  if (session.pausedAt) {
    pausedMs += Math.max(0, now - new Date(session.pausedAt).getTime())
  }
  return Math.max(0, now - started - pausedMs)
}

const SOUND_KEY = 'erp_confirmation_sound'
/** Notif sonore quand une commande arrive alors que la file était vide. */
const NEW_ORDER_SOUND_URL = '/sounds/new-order.mp3'

let newOrderAudio: HTMLAudioElement | null = null

function playNewOrderChime() {
  try {
    if (!newOrderAudio) {
      newOrderAudio = new Audio(NEW_ORDER_SOUND_URL)
      newOrderAudio.preload = 'auto'
    }
    newOrderAudio.pause()
    newOrderAudio.currentTime = 0
    void newOrderAudio.play().catch(() => {
      /* autoplay / gesture — ignore */
    })
  } catch {
    /* ignore */
  }
}

function formatCallbackHint(iso: string | null | undefined): string | null {
  if (!iso) return null
  try {
    return new Intl.DateTimeFormat('fr-TN', {
      timeZone: 'Africa/Tunis',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso))
  } catch {
    return null
  }
}

function formatHistoryWhen(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fr-TN', {
      timeZone: 'Africa/Tunis',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso))
  } catch {
    return new Date(iso).toLocaleString()
  }
}

function callOutcomeTone(outcome: string): string {
  if (outcome === 'confirmed') {
    return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
  }
  if (outcome === 'recall' || outcome === 'postpone' || outcome === 'hesitant') {
    return 'bg-orange-100 text-orange-800 dark:bg-orange-950/50 dark:text-orange-200'
  }
  if (
    outcome === 'cancelled' ||
    outcome === 'price_refuse' ||
    outcome === 'delivery_refuse' ||
    outcome === 'fake_number' ||
    outcome === 'wrong_number' ||
    outcome === 'duplicate' ||
    outcome === 'out_of_zone' ||
    outcome === 'test_order' ||
    outcome === 'product_unavailable'
  ) {
    return 'bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-200'
  }
  return 'bg-neutral-100 text-neutral-700 dark:bg-white/10 dark:text-neutral-200'
}

function orderStatusLabelFr(status: string): string {
  const map: Record<string, string> = {
    PENDING: 'En attente',
    CONFIRMED: 'Confirmée',
    AWAITING_STOCK: 'Attente stock',
    PACKING: 'En préparation',
    READY_TO_SHIP: 'Prêt à expédier',
    POSTPONED: 'Reportée',
    SHIPPED: 'Expédiée',
    OUT_FOR_DELIVERY: 'En livraison',
    DELIVERY_FAILED: 'Échec livraison',
    DELIVERED: 'Livrée',
    PAID: 'Encaissement reçu',
    CANCELLED: 'Annulée',
    RETURN_IN_TRANSIT: 'Retour en cours',
    RETURNED: 'Retournée',
    UNREACHABLE: 'Injoignable',
  }
  return map[status] ?? status
}

function orderStatusTone(status: string): string {
  if (status === 'CONFIRMED' || status === 'DELIVERED' || status === 'PAID') {
    return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
  }
  if (
    status === 'CANCELLED' ||
    status === 'RETURNED' ||
    status === 'RETURN_IN_TRANSIT' ||
    status === 'DELIVERY_FAILED'
  ) {
    return 'bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-200'
  }
  if (status === 'POSTPONED' || status === 'AWAITING_STOCK' || status === 'UNREACHABLE') {
    return 'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200'
  }
  if (
    status === 'SHIPPED' ||
    status === 'OUT_FOR_DELIVERY' ||
    status === 'READY_TO_SHIP' ||
    status === 'PACKING'
  ) {
    return 'bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200'
  }
  return 'bg-neutral-100 text-neutral-700 dark:bg-white/10 dark:text-neutral-200'
}

/** Masque parties vides / tirets seuls — jamais « · - ». */
function formatAddressLine(
  ...parts: Array<string | null | undefined>
): string {
  return parts
    .map((p) => (p ?? '').trim())
    .filter((p) => p.length > 0 && p !== '-')
    .join(' · ')
}

function displayLineTitle(title: string, variantTitle?: string | null): string {
  const cleanVariant = (variantTitle ?? '').replace(/^Default Title$/i, '').trim()
  let base = (title ?? '').trim()
  base = base
    .replace(/\s*[—–-]\s*Default Title$/i, '')
    .replace(/^Default Title$/i, '')
    .trim()
  if (!base) return cleanVariant || 'Article'
  if (cleanVariant && !base.toLowerCase().includes(cleanVariant.toLowerCase())) {
    return `${base} — ${cleanVariant}`
  }
  return base
}

export function ConfirmationQueuePage() {
  const { token, user } = useAuth()
  const [state, setState] = useState<ConfirmationSessionState | null>(null)
  const [order, setOrder] = useState<ConfirmationOrderCard | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [confirmThenSave, setConfirmThenSave] = useState(false)
  const [recallOpen, setRecallOpen] = useState(false)
  const [recallCustom, setRecallCustom] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [othersOpen, setOthersOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [endSummary, setEndSummary] = useState<SessionEndSummary | null>(null)
  const [customCallback, setCustomCallback] = useState('')
  const [undo, setUndo] = useState<UndoToast | null>(null)
  const undoTimer = useRef<number | null>(null)
  const [tenantSettings, setTenantSettings] = useState<TenantConfirmationSettings | null>(null)
  const [connections, setConnections] = useState<
    Array<{ id: string; name: string; provider: string }>
  >([])
  const [governorates, setGovernorates] = useState<string[]>([])
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [searchDraft, setSearchDraft] = useState('')
  const canManageSettings = MANAGER_ROLES.has(user?.membershipRole ?? '')
  const agentFiltersAllowed = tenantSettings?.allowAgentFilters === true || canManageSettings
  const [soundOn, setSoundOn] = useState(() => {
    try {
      return localStorage.getItem(SOUND_KEY) !== '0'
    } catch {
      return true
    }
  })
  const [arriveFlash, setArriveFlash] = useState(false)
  const orderRef = useRef<ConfirmationOrderCard | null>(null)
  const stateRef = useRef<ConfirmationSessionState | null>(null)
  const baseTitleRef = useRef(typeof document !== 'undefined' ? document.title : 'After Lead')
  const [editForm, setEditForm] = useState({
    customerName: '',
    customerPhone: '',
    customerPhone2: '',
    shippingAddress: '',
    shippingGov: '',
    shippingCity: '',
    shippingFee: '',
    linesJson: '',
    fulfillmentDivision2: '',
  })
  const [stockPreview, setStockPreview] = useState<StockPreviewResult | null>(null)
  const [includeRelated, setIncludeRelated] = useState(false)
  const [deliveryNote, setDeliveryNote] = useState('')
  const [internalNote, setInternalNote] = useState('')
  const [packageOpen, setPackageOpen] = useState(true)
  const [packageOpenDefault, setPackageOpenDefault] = useState(true)
  const [shipperDivisions, setShipperDivisions] = useState<{
    level1: Array<{ id: number; name: string }>
    level2: Array<{ id: number; name: string; parent_id: number | null }>
  } | null>(null)

  useEffect(() => {
    orderRef.current = order
  }, [order])

  useEffect(() => {
    if (!token) return
    void fetchShippingSettings(token)
      .then((s) => setPackageOpenDefault(s.packageOpenDefault !== false))
      .catch(() => undefined)
  }, [token])

  useEffect(() => {
    if (!order) {
      setDeliveryNote('')
      setInternalNote('')
      setPackageOpen(packageOpenDefault)
      return
    }
    setDeliveryNote(order.deliveryNote?.trim() || order.shippingNotes?.trim() || '')
    setInternalNote(order.internalNote?.trim() || '')
    setPackageOpen(
      order.packageOpen != null ? order.packageOpen : packageOpenDefault,
    )
  }, [order, packageOpenDefault])

  useEffect(() => {
    if (!token || !order?.lines?.length) {
      setStockPreview(null)
      return
    }
    let cancelled = false
    void previewOrderStock(
      token,
      order.lines.map((l) => ({
        title: l.title,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        variantId: l.variantId,
        mappingStatus: l.mappingStatus,
      })),
      { shippingGov: order.shippingGov ?? null },
    )
      .then((res) => {
        if (!cancelled) setStockPreview(res)
      })
      .catch(() => {
        if (!cancelled) setStockPreview(null)
      })
    return () => {
      cancelled = true
    }
  }, [token, order])
  useEffect(() => {
    stateRef.current = state
  }, [state])

  const refreshSession = useCallback(async () => {
    if (!token) return null
    const s = await fetchConfirmationSession(token)
    setState(s)
    return s
  }, [token])

  const announceArrival = useCallback(
    (card: ConfirmationOrderCard) => {
      setOrder(card)
      setArriveFlash(true)
      window.setTimeout(() => setArriveFlash(false), 1600)
      if (soundOn) playNewOrderChime()
      document.title = '(1) Nouvelle commande'
      window.setTimeout(() => {
        document.title = baseTitleRef.current
      }, 8000)
    },
    [soundOn],
  )

  const loadNext = useCallback(
    async (opts?: { announce?: boolean }) => {
      if (!token) return
      try {
        const res = await fetchConfirmationNext(token)
        if (!res.empty && res.order) {
          // Défense UI : jamais afficher une commande hors PENDING/POSTPONED
          const st = res.order.status
          if (st !== 'PENDING' && st !== 'POSTPONED') {
            setOrder(null)
            await refreshSession()
            return
          }
          if (opts?.announce && !orderRef.current) announceArrival(res.order)
          else setOrder(res.order)
        } else {
          setOrder(null)
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : ''
        if (/sortie de file|plus confirmable|déjà en /i.test(msg)) {
          setOrder(null)
        } else {
          throw err
        }
      }
      await refreshSession()
    },
    [token, refreshSession, announceArrival],
  )

  const onQueueSignal = useCallback(async () => {
    const s = stateRef.current
    if (!token || !s || s.state !== 'ACTIVE' || s.session?.pausedAt) {
      await refreshSession()
      return
    }
    if (orderRef.current) {
      // En cours d’appel : maj compteur restantes seulement
      await refreshSession()
      return
    }
    await loadNext({ announce: true })
  }, [token, refreshSession, loadNext])

  useEffect(() => {
    if (!token) return
    let cancelled = false
    setLoading(true)
    // Session d’abord → UI tout de suite ; sources/settings en parallèle (non bloquants).
    void refreshSession()
      .then(async (s) => {
        if (cancelled) return
        setError(null)
        setLoading(false)
        if (s?.state === 'ACTIVE') {
          const res = await fetchConfirmationNext(token)
          if (!cancelled) setOrder(res.empty ? null : res.order)
        }
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setError(err.message)
          setLoading(false)
        }
      })
    void Promise.all([fetchOrderSources(token), fetchConfirmationSettings(token)])
      .then(([sources, settings]) => {
        if (cancelled) return
        setConnections(sources.connections ?? [])
        setGovernorates(sources.governorates ?? [])
        setTenantSettings(settings)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [token, refreshSession])

  /** Bannière 502 / réseau : réessaie jusqu’à ce que l’API réponde, puis disparaît. */
  useEffect(() => {
    if (!token || !error) return
    const transient =
      /502|503|injoignable|réseau|timeout|délai|Failed to fetch|Proxy Vite|NETWORK/i.test(error)
    if (!transient) return
    let cancelled = false
    const tick = () => {
      void Promise.all([
        fetchConfirmationSession(token),
        fetchOrderSources(token),
        fetchConfirmationSettings(token),
      ])
        .then(async ([s, sources, settings]) => {
          if (cancelled) return
          setState(s)
          setConnections(sources.connections ?? [])
          setGovernorates(sources.governorates ?? [])
          setTenantSettings(settings)
          setError(null)
          if (s.state === 'ACTIVE' && !orderRef.current) {
            const res = await fetchConfirmationNext(token)
            if (!cancelled) setOrder(res.empty ? null : res.order)
          }
        })
        .catch(() => undefined)
    }
    const id = window.setInterval(tick, 3_000)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [token, error])

  useEffect(() => {
    if (!token || state?.state !== 'ACTIVE' || !order) return
    const id = window.setInterval(() => {
      void confirmationHeartbeat(token)
        .then((res) => {
          if (res.dropped) void loadNext()
        })
        .catch(() => undefined)
    }, 60_000)
    return () => window.clearInterval(id)
  }, [token, state?.state, order?.id, loadNext])

  // Libère les locks si onglet fermé / refresh
  useEffect(() => {
    if (!token || state?.state !== 'ACTIVE') return
    const onHide = () => {
      beaconReleaseLocks(token)
    }
    window.addEventListener('pagehide', onHide)
    window.addEventListener('beforeunload', onHide)
    return () => {
      window.removeEventListener('pagehide', onHide)
      window.removeEventListener('beforeunload', onHide)
    }
  }, [token, state?.state])

  // SSE + fallback poll (file vide) / compteur live (en appel)
  useEffect(() => {
    if (!token || state?.state !== 'ACTIVE') return
    const ac = new AbortController()
    let pollId: number | null = null
    let reconnectTimer: number | null = null
    let stopped = false

    const startPoll = () => {
      if (pollId != null) return
      pollId = window.setInterval(() => {
        if (document.visibilityState === 'hidden') return
        if (orderRef.current) {
          void refreshSession()
          return
        }
        void onQueueSignal()
      }, 5_000)
    }
    const stopPoll = () => {
      if (pollId != null) {
        window.clearInterval(pollId)
        pollId = null
      }
    }

    const connectSse = () => {
      if (stopped || ac.signal.aborted) return
      void openConfirmationStream(
        token,
        {
          onAvailable: () => {
            void onQueueSignal()
          },
          onError: () => {
            startPoll()
            if (!stopped) {
              reconnectTimer = window.setTimeout(connectSse, 4_000)
            }
          },
        },
        ac.signal,
      )
        .then(() => {
          if (!stopped) {
            startPoll()
            reconnectTimer = window.setTimeout(connectSse, 2_000)
          }
        })
        .catch(() => {
          startPoll()
          if (!stopped) {
            reconnectTimer = window.setTimeout(connectSse, 4_000)
          }
        })
    }

    connectSse()
    // File vide : poll de secours même si SSE OK
    if (!orderRef.current) startPoll()

    const onVis = () => {
      if (document.visibilityState === 'visible' && !orderRef.current) {
        void onQueueSignal()
      }
    }
    document.addEventListener('visibilitychange', onVis)

    return () => {
      stopped = true
      ac.abort()
      stopPoll()
      if (reconnectTimer != null) window.clearTimeout(reconnectTimer)
      document.removeEventListener('visibilitychange', onVis)
      document.title = baseTitleRef.current
    }
  }, [token, state?.state, onQueueSignal, refreshSession])

  useEffect(() => {
    if (state?.prefs.q != null) setSearchDraft(state.prefs.q)
  }, [state?.prefs.q])

  useEffect(() => {
    if (!token || !state) return
    const handle = window.setTimeout(() => {
      if ((state.prefs.q ?? '') === searchDraft) return
      void onSavePrefs({ q: searchDraft || undefined })
    }, 300)
    return () => window.clearTimeout(handle)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchDraft])

  useEffect(() => {
    return () => {
      if (undoTimer.current) window.clearTimeout(undoTimer.current)
    }
  }, [])

  async function run(op: () => Promise<unknown>) {
    if (!token) return
    setBusy(true)
    setError(null)
    try {
      await op()
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'Erreur'
      // Jamais d’enums bruts (POSTPONED → UNREACHABLE, etc.)
      if (
        /Transition invalide|→\s*[A-Z_]+|[A-Z_]{3,}\s*→|OrderStatus/i.test(msg) ||
        (err instanceof ApiError && err.status >= 500)
      ) {
        msg =
          "Impossible d'enregistrer ce résultat — réessayez ou contactez votre responsable"
      }
      setError(msg)
      // Commande sortie de file / reprise par un autre agent → suivante
      // Échec outcome : on garde la carte (lock intact pour réessayer).
      if (
        /sortie de file|plus confirmable|déjà en |reprise par/i.test(msg) ||
        (err instanceof ApiError && err.status === 409)
      ) {
        setOrder(null)
        void loadNext()
      }
    } finally {
      setBusy(false)
    }
  }

  function scheduleUndo(attemptId: string, label: string, expiresAtIso: string) {
    if (undoTimer.current) window.clearTimeout(undoTimer.current)
    const expiresAt = new Date(expiresAtIso).getTime()
    setUndo({ attemptId, label, expiresAt })
    undoTimer.current = window.setTimeout(() => setUndo(null), Math.max(0, expiresAt - Date.now()))
  }

  async function onStart() {
    await run(async () => {
      const s = await startConfirmationSession(token!)
      setState(s)
      await loadNext()
    })
  }

  async function onOutcome(
    outcome: CallOutcome,
    extra?: {
      reason?: string
      recallPreset?: RecallPreset
      callbackAt?: string
      confirmStatus?: ConfirmStatusTarget
    },
  ) {
    await run(async () => {
      const orderIds =
        includeRelated && order
          ? [order.id, ...(order.relatedOrders ?? []).map((r) => r.id)]
          : undefined
      const res = await submitConfirmationOutcome(token!, {
        outcome,
        reason: extra?.reason,
        recallPreset: extra?.recallPreset,
        callbackAt: extra?.callbackAt,
        confirmStatus: extra?.confirmStatus,
        orderIds,
      })
      setOrder(res.empty ? null : res.order)
      setIncludeRelated(false)
      setRecallOpen(false)
      setCancelOpen(false)
      setOthersOpen(false)
      setConfirmOpen(false)
      setConfirmThenSave(false)
      setEditOpen(false)
      // Compteurs locaux immédiats — session complète en arrière-plan (évite d’attendre /session).
      const confirmedBump =
        outcome === 'confirmed' &&
        (!extra?.confirmStatus ||
          extra.confirmStatus === 'CONFIRMED' ||
          extra.confirmStatus === 'READY_TO_SHIP')
      setState((prev) => {
        if (!prev?.session || !prev.stats) return prev
        return {
          ...prev,
          session: {
            ...prev.session,
            processedCount: prev.session.processedCount + 1,
            confirmedCount: prev.session.confirmedCount + (confirmedBump ? 1 : 0),
          },
          stats: {
            ...prev.stats,
            processedToday: (prev.stats.processedToday ?? 0) + 1,
            confirmedToday: prev.stats.confirmedToday + (confirmedBump ? 1 : 0),
            processedInSession: prev.stats.processedInSession + 1,
            confirmedInSession: prev.stats.confirmedInSession + (confirmedBump ? 1 : 0),
            waiting: Math.max(0, (prev.stats.waiting ?? 1) - 1),
          },
        }
      })
      void refreshSession()
      if (res.undo) {
        const confirmLabel = extra?.confirmStatus
          ? CONFIRM_STATUS_OPTIONS.find((o) => o.id === extra.confirmStatus)?.label
          : undefined
        scheduleUndo(
          res.undo.attemptId,
          confirmLabel || OUTCOME_LABELS[outcome] || outcome,
          res.undo.expiresAt,
        )
      }
    })
  }

  async function onSkip() {
    await run(async () => {
      const res = await skipConfirmationOrder(token!)
      setOrder(res.empty ? null : res.order)
      void refreshSession()
    })
  }

  async function onUndo() {
    if (!token || !undo) return
    await run(async () => {
      const res = await undoConfirmationAttempt(token, undo.attemptId)
      setOrder(res.order)
      setUndo(null)
      if (undoTimer.current) window.clearTimeout(undoTimer.current)
      await refreshSession()
    })
  }

  async function onSavePrefs(patch: Partial<ConfirmationPrefs>) {
    if (!token || !state) return
    const next = { ...state.prefs, ...patch }
    setBusy(true)
    try {
      const s = await saveConfirmationPrefs(token, next)
      setState(s)
      if (s.state === 'ACTIVE') await loadNext()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur')
    } finally {
      setBusy(false)
    }
  }

  async function onSaveCustomer(thenConfirm?: boolean) {
    if (!token || !order) return
    await run(async () => {
      let lines: unknown = undefined
      if (editForm.linesJson.trim()) {
        try {
          lines = JSON.parse(editForm.linesJson) as unknown
        } catch {
          throw new Error('Lignes panier : JSON invalide')
        }
      }
      const res = await patchConfirmationOrder(token, order.id, {
        customerName: editForm.customerName,
        customerPhone: editForm.customerPhone,
        customerPhone2: editForm.customerPhone2 || null,
        shippingAddress: editForm.shippingAddress,
        shippingGov: editForm.shippingGov,
        shippingCity: editForm.shippingCity,
        ...(editForm.shippingFee !== '' ? { shippingFee: Number(editForm.shippingFee) } : {}),
        ...(lines ? { lines } : {}),
        fulfillmentDivision2: editForm.fulfillmentDivision2 || null,
      })
      setOrder(res.order)
      setEditOpen(false)
      if (thenConfirm) {
        await onOutcome('confirmed')
      } else {
        setConfirmThenSave(false)
      }
    })
  }

  function openEdit(forConfirm = false) {
    if (!order) return
    setEditForm({
      customerName: order.customerName,
      customerPhone: order.phoneE164 || order.phone,
      customerPhone2: order.phone2E164 || order.phone2 || '',
      shippingAddress: order.shippingAddress,
      shippingGov: order.shippingGov ?? '',
      shippingCity: order.shippingCity,
      shippingFee: String(order.shippingFee),
      fulfillmentDivision2: '',
      linesJson: JSON.stringify(
        order.lines.map((l) => ({
          title: l.title,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          variantTitle: l.variantTitle ?? undefined,
          imageUrl: l.imageUrl ?? undefined,
        })),
        null,
        2,
      ),
    })
    setEditOpen(true)
    setConfirmThenSave(forConfirm)
    setConfirmOpen(false)
  }

  function copyPhone() {
    if (!order) return
    void navigator.clipboard.writeText(order.phoneE164 || order.phone)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement)?.isContentEditable) {
        return
      }
      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault()
        setHelpOpen((v) => !v)
        return
      }
      if (!order || state?.state !== 'ACTIVE' || busy) return
      const k = e.key.toLowerCase()
      if (k === 'c') {
        e.preventDefault()
        setConfirmOpen((v) => !v)
        setRecallOpen(false)
        setCancelOpen(false)
      } else if (k === 'r') {
        e.preventDefault()
        setRecallOpen((v) => !v)
        setConfirmOpen(false)
        setCancelOpen(false)
      } else if (k === 'n') {
        e.preventDefault()
        void onOutcome('no_answer')
      } else if (k === 'o') {
        e.preventDefault()
        void onOutcome('busy')
      } else if (k === 'e') {
        e.preventDefault()
        void onOutcome('phone_off')
      } else if (k === 'a') {
        e.preventDefault()
        setCancelOpen((v) => !v)
        setConfirmOpen(false)
        setRecallOpen(false)
      } else if (k === 's') {
        e.preventDefault()
        void onSkip()
      } else if (k === 'm') {
        e.preventDefault()
        openEdit(false)
      } else if (e.code === 'Space') {
        e.preventDefault()
        copyPhone()
      } else if (k === 'h') {
        e.preventDefault()
        void onOutcome('hesitant')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order, state?.state, busy])

  if (loading || !state) {
    if (error && !loading) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-3 p-4" style={dtFont}>
          <div className="max-w-lg rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            <p>{error}</p>
            <p className="mt-1 text-[12px] opacity-80">Reconnexion automatique en cours…</p>
          </div>
          <Loader2 className="size-4 animate-spin text-neutral-400" />
        </div>
      )
    }
    return (
      <div className="flex h-full items-center justify-center gap-2 text-neutral-500" style={dtFont}>
        <Loader2 className="size-4 animate-spin" />
        Chargement de la file…
      </div>
    )
  }

  const prefs = state.prefs
  const stats = state.stats
  const active = state.state === 'ACTIVE'
  const paused = state.state === 'PAUSED'

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-4 md:p-5" style={dtFont}>
      <header
        className={cn(
          'flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3',
          dt.headerLine,
          dt.surface,
        )}
      >
        <div className="min-w-0">
          <div className={cn('text-[11px] font-medium uppercase tracking-[0.06em]', dt.secondary)}>
            File d’appels
          </div>
          <div className={cn('truncate text-[15px] font-semibold', dt.primary)}>
            {state.agent.name}
            {user?.membershipRole === 'AGENT' ? (
              <span className={cn('ms-2 text-[12px] font-normal', dt.secondary)}>Agent</span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[13px]">
          <StatChip
            icon={<Check className="size-3.5 text-emerald-600" />}
            label={`${stats.confirmedInSession} confirmées`}
            title="Confirmées cette session (⊆ traitées)"
          />
          <StatChip
            icon={<Flame className="size-3.5 text-orange-500" />}
            label={`${stats.waiting} restantes`}
          />
          <StatChip
            icon={<Target className="size-3.5 text-blue-600" />}
            label={`${stats.processedInSession} traitées / obj. ${stats.dailyGoal}`}
            title={`Traitées session (tous résultats). Aujourd’hui : ${stats.processedToday ?? 0} traitées · ${stats.confirmedToday} confirmées`}
          />
        </div>

        <div className="ms-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSoundOn((v) => {
                const next = !v
                try {
                  localStorage.setItem(SOUND_KEY, next ? '1' : '0')
                } catch {
                  /* ignore */
                }
                if (next) playNewOrderChime()
                return next
              })
            }}
            className="inline-flex size-9 items-center justify-center rounded-lg border border-neutral-200 text-neutral-500 dark:border-white/10"
            title={
              soundOn
                ? 'Son nouvelle commande : on (file vide → arrivée)'
                : 'Son nouvelle commande : off'
            }
          >
            {soundOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
          </button>
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            className="inline-flex size-9 items-center justify-center rounded-lg border border-neutral-200 text-neutral-500 dark:border-white/10"
            title="Raccourcis (?)"
          >
            <HelpCircle className="size-4" />
          </button>
          {state.state === 'NO_SESSION' || state.state === 'ENDED' ? (
            <Button type="button" disabled={busy} onClick={() => void onStart()} className="h-9">
              <Play className="size-3.5" />
              Démarrer la session
            </Button>
          ) : (
            <>
              {paused ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      setState(await resumeConfirmationSession(token!))
                      await loadNext()
                    })
                  }
                >
                  <Play className="size-3.5" />
                  Reprendre
                </Button>
              ) : (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="outline" disabled={busy}>
                      <Pause className="size-3.5" />
                      Pause
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuLabel>Motif</DropdownMenuLabel>
                    {(
                      [
                        ['lunch', 'Déjeuner'],
                        ['break', 'Pause'],
                        ['other', 'Autre'],
                      ] as const
                    ).map(([id, label]) => (
                      <DropdownMenuItem
                        key={id}
                        onSelect={() =>
                          void run(async () => {
                            setState(await pauseConfirmationSession(token!, id))
                            setOrder(null)
                          })
                        }
                      >
                        {label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              <Button
                type="button"
                variant="destructive"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const snap = state.session
                      ? {
                          agentName: state.agent.name,
                          processed: state.session.processedCount,
                          confirmed: state.session.confirmedCount,
                          durationMs: sessionActiveDurationMs(state.session),
                          waiting: state.stats.waiting,
                        }
                      : null
                    const ended = await endConfirmationSession(token!)
                    setState(ended)
                    setOrder(null)
                    if (snap) {
                      setEndSummary({
                        ...snap,
                        waiting: ended.stats.waiting,
                      })
                    }
                  })
                }
              >
                <Square className="size-3.5" />
                Terminer
              </Button>
            </>
          )}
        </div>
      </header>

      <div className={cn('flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2.5', dt.headerLine, dt.surface)}>
        <input
          value={searchDraft}
          onChange={(e) => setSearchDraft(e.target.value)}
          placeholder="N°, téléphone, client…"
          className="h-9 min-w-[180px] flex-1 rounded-lg border border-neutral-200 bg-[#fafafa] px-3 text-[13px] outline-none dark:border-white/10 dark:bg-white/[0.04]"
        />
        <select
          value={prefs.priority ?? 'all'}
          onChange={(e) =>
            void onSavePrefs({ priority: e.target.value as ConfirmationPrefs['priority'] })
          }
          className="h-9 rounded-lg border border-neutral-200 bg-white px-2 text-[13px] dark:border-white/10 dark:bg-[#242424]"
        >
          <option value="all">Priorité · toutes</option>
          <option value="callbacks">Rappels dus</option>
          <option value="sla">SLA {tenantSettings?.slaHours ?? 24}h</option>
          <option value="new">Nouvelles</option>
        </select>
        {agentFiltersAllowed ? (
          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            className={cn(
              'h-9 rounded-lg border border-neutral-200 px-3 text-[13px] font-medium dark:border-white/10',
              filtersOpen && 'bg-neutral-100 dark:bg-white/10',
            )}
          >
            Filtres
          </button>
        ) : null}
      </div>

      {agentFiltersAllowed && filtersOpen ? (
        <div className={cn('grid gap-2 rounded-xl border p-3 sm:grid-cols-4', dt.headerLine, dt.surface)}>
          <select
            value={prefs.connectionId ?? ''}
            onChange={(e) => void onSavePrefs({ connectionId: e.target.value || undefined })}
            className="h-9 rounded-lg border border-neutral-200 px-2 text-[13px] dark:border-white/10 dark:bg-[#242424]"
          >
            <option value="">Boutique</option>
            {connections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={prefs.governorate ?? ''}
            onChange={(e) => void onSavePrefs({ governorate: e.target.value || undefined })}
            className="h-9 rounded-lg border border-neutral-200 px-2 text-[13px] dark:border-white/10 dark:bg-[#242424]"
          >
            <option value="">Gouvernorat</option>
            {governorates.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
          <input
            type="number"
            placeholder="Montant min"
            value={prefs.amountMin ?? ''}
            onChange={(e) =>
              void onSavePrefs({
                amountMin: e.target.value ? Number(e.target.value) : undefined,
              })
            }
            className="h-9 rounded-lg border border-neutral-200 px-2 text-[13px] dark:border-white/10 dark:bg-[#242424]"
          />
          <input
            type="number"
            placeholder="Montant max"
            value={prefs.amountMax ?? ''}
            onChange={(e) =>
              void onSavePrefs({
                amountMax: e.target.value ? Number(e.target.value) : undefined,
              })
            }
            className="h-9 rounded-lg border border-neutral-200 px-2 text-[13px] dark:border-white/10 dark:bg-[#242424]"
          />
          <input
            type="number"
            placeholder="Tentatives max"
            value={prefs.attemptsMax ?? ''}
            onChange={(e) =>
              void onSavePrefs({
                attemptsMax: e.target.value ? Number(e.target.value) : undefined,
              })
            }
            className="h-9 rounded-lg border border-neutral-200 px-2 text-[13px] dark:border-white/10 dark:bg-[#242424]"
          />
        </div>
      ) : null}

      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          <p>{error}</p>
          {/502|503|injoignable|réseau|timeout|délai|Failed to fetch|Proxy Vite|NETWORK/i.test(error) ? (
            <p className="mt-1 text-[12px] opacity-80">Reconnexion automatique en cours…</p>
          ) : null}
        </div>
      ) : null}

      {state.state === 'NO_SESSION' || state.state === 'ENDED' ? (
        <EmptySession waiting={stats.waiting} onStart={() => void onStart()} busy={busy} />
      ) : paused ? (
        <div className={cn('flex flex-1 flex-col items-center justify-center rounded-xl border', dt.headerLine, dt.surface)}>
          <Pause className="mb-3 size-8 text-neutral-400" />
          <p className={cn('text-[16px] font-semibold', dt.primary)}>Session en pause</p>
          <p className={cn('mt-1 text-[13px]', dt.secondary)}>{stats.waiting} commandes en attente</p>
        </div>
      ) : !order ? (
        <div className={cn('flex flex-1 flex-col items-center justify-center rounded-xl border', dt.headerLine, dt.surface)}>
          <Check className="mb-3 size-8 text-emerald-500" />
          <p className={cn('text-[16px] font-semibold', dt.primary)}>File vide</p>
          <p className={cn('mt-1 max-w-md text-center text-[13px]', dt.secondary)}>
            {stats.hasConnectedStore === false ? (
              <>
                Aucune boutique connectée.{' '}
                <Link to="/app/apps" className="underline">
                  Connecter une boutique
                </Link>
              </>
            ) : (
              <>
                File vide — les nouvelles commandes apparaîtront automatiquement.
                {formatCallbackHint(stats.nextCallbackAt) ? (
                  <>
                    <br />
                    Prochain rappel à{' '}
                    <span className={cn('font-medium', dt.primary, dt.nums)}>
                      {formatCallbackHint(stats.nextCallbackAt)}
                    </span>
                    .
                  </>
                ) : null}
              </>
            )}
          </p>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(300px,1fr)]">
          <section
            className={cn(
              'min-h-0 overflow-auto rounded-xl border transition-shadow duration-500',
              dt.headerLine,
              dt.surface,
              arriveFlash && 'ring-2 ring-emerald-400/80 shadow-[0_0_0_4px_rgba(52,211,153,0.15)]',
            )}
          >
            <div className="border-b border-neutral-100 px-3 py-2 dark:border-white/[0.06]">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className={cn('font-mono text-[14px] font-semibold', dt.primary, dt.nums)}>
                  {formatOrderRef(order.externalNumber, order.id)}
                </span>
                <span
                  className={cn(
                    'rounded px-1.5 py-0.5 text-[11px] font-medium',
                    orderStatusTone(order.status),
                  )}
                >
                  {orderStatusLabelFr(order.status)}
                </span>
                {order.slaBreach ? (
                  <span className={cn('rounded px-1.5 py-0.5 text-[11px] font-medium', statusTone.red)}>
                    SLA {tenantSettings?.slaHours ?? 24}h
                  </span>
                ) : null}
                {(order.relatedCount ?? 0) > 0 ? (
                  <span className={cn('rounded px-1.5 py-0.5 text-[11px] font-medium', statusTone.amber)}>
                    {order.relatedCount! + 1} cmd client
                  </span>
                ) : null}
                {order.probableDuplicate ? (
                  <span className="inline-flex items-center rounded bg-red-600 px-1.5 py-0.5 text-[11px] font-semibold tracking-wide text-white dark:bg-red-500">
                    Doublon
                  </span>
                ) : null}
                <span className={cn('ms-auto text-[11px]', dt.secondary, dt.nums)}>
                  {new Date(order.createdAt).toLocaleString()}
                  {' · '}
                  {order.attemptCount}/{order.maxAttempts ?? tenantSettings?.maxAttempts ?? 5}{' '}
                  tentatives sans réponse
                  {order.callbackAt
                    ? ` · rappel ${new Date(order.callbackAt).toLocaleString()}`
                    : ''}
                </span>
              </div>
            </div>

            {(order.phoneOrdersIn48h?.count ?? 0) > 1 || order.probableDuplicate ? (
              <div
                role="alert"
                className="mx-3 mt-2 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[12px] leading-snug text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100"
              >
                <span className="font-semibold">
                  {(order.phoneOrdersIn48h?.count ?? 0) > 1
                    ? `${order.phoneOrdersIn48h!.count} commandes pour ce numéro en 48 h`
                    : 'Doublon probable pour ce numéro'}
                </span>
                <span className="opacity-90">
                  {' '}
                  — vérifiez avant de confirmer
                  {(order.phoneOrdersIn48h?.others?.length ?? 0) > 0
                    ? ` · ${order.phoneOrdersIn48h!.others
                        .slice(0, 4)
                        .map((o) => formatOrderRef(o.externalNumber, o.id))
                        .join(', ')}${
                        order.phoneOrdersIn48h!.others.length > 4
                          ? ` (+${order.phoneOrdersIn48h!.others.length - 4})`
                          : ''
                      }`
                    : ''}
                </span>
              </div>
            ) : null}

            <div className="space-y-2.5 px-3 py-2.5">
              <div className="min-w-0">
                <p className={cn('text-[22px] font-semibold leading-tight', dt.primary)} dir="auto">
                  {order.customerName}
                </p>
                <p className={cn('mt-1 text-[15px] leading-snug', dt.meta)} dir="auto">
                  {formatAddressLine(
                    order.shippingAddress,
                    order.shippingGov,
                    order.shippingCity,
                  )}
                </p>
              </div>

              <div className="space-y-2 rounded-md border border-neutral-200 bg-neutral-50/80 px-2.5 py-2 dark:border-white/10 dark:bg-white/[0.03]">
                <label className="block">
                  <span className="text-[11px] font-medium text-neutral-700 dark:text-neutral-200">
                    Remarque livreur{' '}
                    <span className="font-normal text-neutral-400">(imprimée)</span>
                  </span>
                  <textarea
                    value={deliveryNote}
                    onChange={(e) => setDeliveryNote(e.target.value)}
                    onBlur={() => {
                      if (!token || !order) return
                      void patchConfirmationOrder(token, order.id, {
                        deliveryNote: deliveryNote || null,
                      })
                        .then((res) => {
                          if (res.order) setOrder(res.order)
                        })
                        .catch(() => undefined)
                    }}
                    rows={2}
                    placeholder="ex. livraison sauf week-end, appeler avant, après 17h"
                    className="mt-1 w-full resize-none rounded-md border border-neutral-200 bg-white px-2 py-1.5 text-[12px] outline-none focus:border-neutral-400 dark:border-white/10 dark:bg-[#1c1c1c]"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-medium text-neutral-700 dark:text-neutral-200">
                    Note interne{' '}
                    <span className="font-normal text-neutral-400">(jamais imprimée)</span>
                  </span>
                  <textarea
                    value={internalNote}
                    onChange={(e) => setInternalNote(e.target.value)}
                    onBlur={() => {
                      if (!token || !order) return
                      void patchConfirmationOrder(token, order.id, {
                        internalNote: internalNote || null,
                      })
                        .then((res) => {
                          if (res.order) setOrder(res.order)
                        })
                        .catch(() => undefined)
                    }}
                    rows={2}
                    placeholder="Visible uniquement en interne"
                    className="mt-1 w-full resize-none rounded-md border border-neutral-200 bg-white px-2 py-1.5 text-[12px] outline-none focus:border-neutral-400 dark:border-white/10 dark:bg-[#1c1c1c]"
                  />
                </label>
                <label className="flex items-center gap-2 text-[12px] text-neutral-700 dark:text-neutral-200">
                  <input
                    type="checkbox"
                    className="size-3.5 accent-neutral-900"
                    checked={packageOpen}
                    onChange={(e) => {
                      const next = e.target.checked
                      setPackageOpen(next)
                      if (!token || !order) return
                      void patchConfirmationOrder(token, order.id, {
                        packageOpen: next,
                      })
                        .then((res) => {
                          if (res.order) setOrder(res.order)
                        })
                        .catch(() => undefined)
                    }}
                  />
                  Ouverture du colis : {packageOpen ? 'Oui' : 'Non'}
                </label>
              </div>

              {(order.relatedOrders?.length ?? 0) > 0 ? (
                <div className="rounded-md border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 dark:border-amber-900/40 dark:bg-amber-950/20">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                    <span className="font-medium text-amber-900 dark:text-amber-200">
                      Autres ouvertes
                    </span>
                    {order.relatedOrders!.map((r) => (
                      <span key={r.id} className="tabular-nums text-amber-900/90 dark:text-amber-100/90">
                        {formatOrderRef(r.externalNumber, r.id)} · {r.total} {r.currency}
                      </span>
                    ))}
                    <label className="ms-auto inline-flex items-center gap-1.5 text-[11px]">
                      <input
                        type="checkbox"
                        checked={includeRelated}
                        onChange={(e) => setIncludeRelated(e.target.checked)}
                        className="size-3 accent-neutral-900"
                      />
                      Appliquer à toutes ({(order.relatedCount ?? 0) + 1})
                    </label>
                  </div>
                </div>
              ) : null}

              {order.callScript ? (
                <div className="rounded-md border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-[11px] dark:border-white/10 dark:bg-white/[0.03]">
                  <span className="font-medium text-neutral-700 dark:text-neutral-200">Script · </span>
                  <span className="whitespace-pre-wrap text-neutral-600 dark:text-neutral-300">{order.callScript}</span>
                </div>
              ) : null}

              {order.upsellScript ? (
                <div className="rounded-md border border-amber-200/80 bg-amber-50/70 px-2.5 py-1.5 text-[11px] dark:border-amber-500/20 dark:bg-amber-500/10">
                  <span className="font-medium text-amber-900 dark:text-amber-100">Upsell · </span>
                  <span className="whitespace-pre-wrap text-amber-900/80 dark:text-amber-100/85">
                    {order.upsellScript}
                  </span>
                </div>
              ) : null}

              <div>
                <div className="mb-1 flex items-baseline justify-between gap-2">
                  <h3 className={cn('text-[11px] font-medium uppercase tracking-[0.06em]', dt.secondary)}>
                    Panier
                  </h3>
                  <span className={cn('text-[12px] font-semibold tabular-nums', dt.primary, dt.nums)}>
                    {money(order.total, order.currency)}
                  </span>
                </div>
                <ul className="divide-y divide-neutral-100 dark:divide-white/[0.06]">
                  {order.lines.map((line, i) => {
                    const stock = stockPreview?.lines.find((l) => l.index === i)
                    const toneCls =
                      stock?.tone === 'green'
                        ? 'bg-emerald-500'
                        : stock?.tone === 'orange'
                          ? 'bg-amber-500'
                          : stock?.tone === 'red'
                            ? 'bg-red-500'
                            : 'bg-neutral-300'
                    return (
                      <li key={`${line.title}-${i}`} className="flex items-center gap-2.5 py-2.5">
                        <span
                          className={cn('size-2.5 shrink-0 rounded-full', toneCls)}
                          title={
                            stock
                              ? [
                                  `${stock.label}${stock.available != null ? ` · dispo ${stock.available}` : ''}`,
                                  ...(stock.byWarehouse ?? []).map(
                                    (w) => `${w.warehouseName}: ${w.available}`,
                                  ),
                                ].join(' · ')
                              : 'Stock…'
                          }
                        />
                        <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-neutral-100 dark:bg-white/10">
                          {line.imageUrl ? (
                            <img src={line.imageUrl} alt="" className="size-full object-cover" />
                          ) : (
                            <span className="text-[11px] font-semibold text-neutral-400">
                              {(line.title || '?').slice(0, 2).toUpperCase()}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className={cn('truncate text-[15px] font-medium leading-snug', dt.primary)} dir="auto">
                            {displayLineTitle(line.title, line.variantTitle)}
                          </p>
                          <p className={cn('mt-0.5 flex flex-wrap items-center gap-1.5 text-[13px] leading-snug', dt.secondary, dt.nums)}>
                            <span>
                              {money(line.unitPrice, order.currency)} × {line.quantity}
                            </span>
                            {stock ? (
                              <span
                                className={cn(
                                  'inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide',
                                  stock.mappingStatus === 'UNMAPPED' ||
                                    stock.label === 'Non lié' ||
                                    stock.label === 'Custom'
                                    ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200'
                                    : stock.tone === 'red'
                                      ? 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200'
                                      : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200',
                                )}
                              >
                                {stock.mappingStatus === 'UNMAPPED' ||
                                stock.label === 'Non lié' ||
                                stock.label === 'Custom'
                                  ? 'Non lié'
                                  : stock.tone === 'red'
                                    ? 'Indispo'
                                    : 'Dispo'}
                              </span>
                            ) : null}
                          </p>
                        </div>
                        <span className={cn('shrink-0 text-[15px] font-semibold', dt.nums, dt.primary)}>
                          {money(line.lineTotal, order.currency)}
                        </span>
                      </li>
                    )
                  })}
                </ul>
                {stockPreview?.willAwaitStock ? (
                  <p className="mt-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/40 dark:text-amber-100">
                    Confirmer → Attente stock (insuffisant ou ligne non liée).
                  </p>
                ) : null}
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-neutral-100 pt-1.5 text-[12px] dark:border-white/[0.06]">
                  <span className={cn(dt.secondary)}>
                    Sous-total{' '}
                    <span className={cn('font-medium tabular-nums', dt.primary)}>
                      {money(order.subtotal, order.currency)}
                    </span>
                  </span>
                  <span className={cn(dt.secondary)}>
                    Livraison{' '}
                    <span className={cn('font-medium tabular-nums', dt.primary)}>
                      {money(order.shippingFee, order.currency)}
                    </span>
                  </span>
                  <span className={cn('ms-auto font-semibold tabular-nums', dt.primary)}>
                    Total {money(order.total, order.currency)}
                  </span>
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-lg border border-neutral-200 dark:border-white/10">
                  <div className="flex items-center gap-1.5 border-b border-neutral-100 px-2 py-1.5 dark:border-white/[0.06]">
                    <Phone className="size-3 shrink-0 text-neutral-400" aria-hidden />
                    <h3 className={cn('text-[12px] font-semibold', dt.primary)}>Appels</h3>
                    <span className={cn('rounded px-1 py-0.5 text-[10px] font-medium', dt.count, dt.nums)}>
                      {order.attempts?.length ?? 0}
                    </span>
                  </div>
                  {(order.attempts?.length ?? 0) === 0 ? (
                    <p className={cn('px-2 py-1.5 text-[11px]', dt.secondary)}>Aucune tentative.</p>
                  ) : (
                    <ul className="max-h-36 divide-y divide-neutral-100 overflow-auto dark:divide-white/[0.06]">
                      {order.attempts!.map((a) => {
                        const tone = callOutcomeTone(a.outcome)
                        return (
                          <li key={a.id} className="flex items-center gap-2 px-2 py-1.5">
                            <span
                              className={cn(
                                'inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                tone,
                              )}
                            >
                              {OUTCOME_LABELS[a.outcome] || a.outcome}
                            </span>
                            <span className={cn('min-w-0 flex-1 truncate text-[10px] tabular-nums', dt.secondary)}>
                              {formatHistoryWhen(a.createdAt)}
                              {a.agentName ? ` · ${a.agentName}` : ''}
                              {a.callbackAt ? ` · rappel ${formatHistoryWhen(a.callbackAt)}` : ''}
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>

                <div className="rounded-lg border border-neutral-200 dark:border-white/10">
                  <div className="flex flex-wrap items-center gap-1.5 border-b border-neutral-100 px-2 py-1.5 dark:border-white/[0.06]">
                    <Package className="size-3 shrink-0 text-neutral-400" aria-hidden />
                    <h3 className={cn('text-[12px] font-semibold', dt.primary)}>Client</h3>
                    <span className={cn('rounded px-1 py-0.5 text-[10px] font-medium', dt.count, dt.nums)}>
                      {order.history.count}
                    </span>
                    {order.history.count > 0 ? (
                      <span
                        className={cn(
                          'rounded px-1.5 py-0.5 text-[10px] font-medium',
                          order.history.highRisk ? statusTone.red : dt.count,
                        )}
                      >
                        Retours {order.history.returnRate}%
                      </span>
                    ) : null}
                  </div>
                  {order.history.items.length === 0 ? (
                    <p className={cn('px-2 py-1.5 text-[11px]', dt.secondary)}>Aucune autre commande.</p>
                  ) : (
                    <ul className="max-h-36 divide-y divide-neutral-100 overflow-auto dark:divide-white/[0.06]">
                      {order.history.items.map((h) => {
                        const bad = h.status === 'RETURNED' || h.status === 'CANCELLED'
                        return (
                          <li
                            key={h.id}
                            className={cn(
                              'flex items-center gap-2 px-2 py-1.5',
                              bad && 'bg-red-50/50 dark:bg-red-950/20',
                            )}
                          >
                            <span className={cn('shrink-0 font-mono text-[11px] font-semibold', dt.nums, dt.primary)}>
                              {formatOrderRef(h.externalNumber, h.id)}
                            </span>
                            <span
                              className={cn(
                                'inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                orderStatusTone(h.status),
                              )}
                            >
                              {orderStatusLabelFr(h.status)}
                            </span>
                            <span className={cn('ms-auto shrink-0 text-[11px] font-semibold tabular-nums', dt.primary, dt.nums)}>
                              {money(h.total, h.currency)}
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          </section>

          <aside className={cn('flex min-h-0 flex-col rounded-xl border', dt.headerLine, dt.surface)}>
            <div className="space-y-3 border-b border-neutral-100 px-5 py-5 dark:border-white/[0.06]">
              <div className="flex items-start justify-between gap-2">
                <a
                  href={`tel:${order.phoneE164}`}
                  className={cn(
                    'min-w-0 font-mono text-[28px] font-semibold leading-none tracking-tight',
                    dt.primary,
                    dt.nums,
                  )}
                >
                  {order.phone}
                </a>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Copier"
                    onClick={copyPhone}
                    className="inline-flex size-9 items-center justify-center rounded-md border border-neutral-200 text-neutral-600 hover:bg-neutral-50 dark:border-white/10 dark:text-neutral-300"
                  >
                    {copied ? <Check className="size-4 text-emerald-600" /> : <ClipboardCopy className="size-4" />}
                  </button>
                  <a
                    href={whatsappUrl(order.phoneE164 || order.phone)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex size-9 items-center justify-center rounded-md bg-[#25D366] text-white hover:bg-[#1ebe57]"
                    title="WhatsApp"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className="size-4"
                      aria-hidden
                      fill="#ffffff"
                    >
                      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.435 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                    </svg>
                  </a>
                </div>
              </div>
              <a
                href={`tel:${order.phoneE164}`}
                className={cn(
                  btnBase,
                  'w-full gap-2 bg-neutral-900 text-white hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white',
                )}
              >
                <Phone className="size-3.5" />
                Appeler sur mobile
              </a>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-5">
              <p className={cn('text-[11px] font-medium uppercase tracking-[0.06em]', dt.secondary)}>
                Résultat de l’appel
              </p>

              <div className="grid grid-cols-2 gap-1.5">
                <DropdownMenu
                  open={confirmOpen}
                  onOpenChange={(open) => {
                    setConfirmOpen(open)
                    if (open) {
                      setRecallOpen(false)
                      setCancelOpen(false)
                    }
                  }}
                >
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      disabled={busy || !active}
                      className={cn(
                        btnBase,
                        'gap-1.5 [&_svg]:text-white [&_svg]:![opacity:1] [&_svg_path]:![stroke:currentColor]',
                        stockPreview?.willAwaitStock
                          ? 'bg-amber-600 text-white hover:bg-amber-700'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700',
                      )}
                      title={
                        stockPreview?.willAwaitStock
                          ? 'Stock insuffisant → Attente stock'
                          : undefined
                      }
                    >
                      <CheckCircle2 className="size-3.5 shrink-0" />
                      <span className="min-w-0 truncate">
                        Confirmée
                        {stockPreview?.willAwaitStock ? ' · stock' : ''}
                      </span>
                      <ChevronDown className="size-3.5 shrink-0 opacity-80" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="start"
                    className="w-64 p-1.5"
                    onCloseAutoFocus={(e) => e.preventDefault()}
                  >
                    <DropdownMenuLabel className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500">
                      Statut après confirm
                    </DropdownMenuLabel>
                    {stockPreview?.willAwaitStock ? (
                      <div className="mb-1 rounded-md bg-amber-50 px-2.5 py-2 text-[11px] leading-snug text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                        Stock insuffisant : « Confirmée » passera en Attente stock.
                      </div>
                    ) : null}
                    {CONFIRM_STATUS_OPTIONS.map((opt) => (
                      <DropdownMenuItem
                        key={opt.id}
                        className="cursor-pointer gap-2.5 rounded-md px-2 py-2 text-[13px]"
                        onSelect={() => {
                          if (
                            opt.id === 'CONFIRMED' &&
                            stockPreview?.willAwaitStock &&
                            !window.confirm(
                              'Stock insuffisant : la commande passera en Attente stock. Continuer ?',
                            )
                          ) {
                            return
                          }
                          void onOutcome('confirmed', { confirmStatus: opt.id })
                        }}
                      >
                        <span
                          className={cn(
                            'inline-flex size-8 shrink-0 items-center justify-center rounded-md',
                            opt.id === 'CONFIRMED' && 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
                            opt.id === 'AWAITING_STOCK' && 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
                            opt.id === 'POSTPONED' && 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
                          )}
                        >
                          <opt.Icon className="size-3.5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium">{opt.label}</span>
                          <span className="block text-[11px] text-neutral-500">{opt.hint}</span>
                        </span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>

                <DropdownMenu
                  open={recallOpen}
                  onOpenChange={(open) => {
                    setRecallOpen(open)
                    if (open) {
                      setConfirmOpen(false)
                      setCancelOpen(false)
                      setRecallCustom(false)
                    }
                  }}
                >
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      disabled={busy || !active}
                      className={cn(
                        btnBase,
                        'gap-1.5 bg-orange-500 text-white hover:bg-orange-600 [&_svg]:text-white [&_svg]:![opacity:1] [&_svg_path]:![stroke:currentColor]',
                      )}
                    >
                      <PhoneForwarded className="size-3.5 shrink-0" />
                      <span className="min-w-0 truncate">Rappeler</span>
                      <ChevronDown className="size-3.5 shrink-0 opacity-80" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="start"
                    className="w-[min(100vw-2rem,300px)] p-1.5"
                    onCloseAutoFocus={(e) => e.preventDefault()}
                  >
                    <DropdownMenuLabel className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500">
                      Rappeler quand ?
                    </DropdownMenuLabel>
                    {RECALL_OPTIONS.map((opt) => (
                      <DropdownMenuItem
                        key={opt.id}
                        className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-2 text-[13px]"
                        onSelect={() => void onOutcome('recall', { recallPreset: opt.id })}
                      >
                        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-orange-100 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300">
                          <opt.Icon className="size-3.5" />
                        </span>
                        <span className="min-w-0 flex-1 font-medium">{opt.label}</span>
                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-neutral-500">
                          {recallHint(opt.kind, opt.minutes)}
                        </span>
                      </DropdownMenuItem>
                    ))}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="cursor-pointer gap-2.5 rounded-md px-2 py-2 text-[13px]"
                      onSelect={(e) => {
                        e.preventDefault()
                        setRecallCustom(true)
                      }}
                    >
                      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-neutral-100 text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
                        <CalendarClock className="size-3.5" />
                      </span>
                      <span className="font-medium">Autre date…</span>
                    </DropdownMenuItem>
                    {recallCustom ? (
                      <div className="mt-1 space-y-2 rounded-md border border-neutral-100 bg-neutral-50 p-2 dark:border-white/10 dark:bg-white/[0.04]">
                        <input
                          type="datetime-local"
                          value={customCallback}
                          onChange={(e) => setCustomCallback(e.target.value)}
                          className="h-9 w-full rounded-md border border-neutral-200 bg-white px-2 text-[12px] dark:border-white/10 dark:bg-[#1a1a1a]"
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                        />
                        <button
                          type="button"
                          disabled={!customCallback || busy}
                          className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md bg-orange-500 text-[12px] font-semibold text-white disabled:opacity-40"
                          onClick={() =>
                            void onOutcome('recall', {
                              recallPreset: 'custom',
                              callbackAt: new Date(customCallback).toISOString(),
                            })
                          }
                        >
                          <CalendarClock className="size-3.5" />
                          Planifier
                        </button>
                      </div>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>

                <button
                  type="button"
                  disabled={busy || !active}
                  onClick={() => void onOutcome('hesitant')}
                  className={cn(btnBase, btnSoft, 'gap-1.5')}
                >
                  <HelpCircle className="size-3.5 shrink-0" />
                  <span className="min-w-0 truncate">Hésitant</span>
                </button>
                <button
                  type="button"
                  disabled={busy || !active}
                  onClick={() => void onOutcome('no_answer')}
                  className={cn(btnBase, btnSoft, 'gap-1.5')}
                >
                  <PhoneMissed className="size-3.5 shrink-0" />
                  <span className="min-w-0 truncate">Ne répond pas</span>
                </button>
                <button
                  type="button"
                  disabled={busy || !active}
                  onClick={() => void onOutcome('busy')}
                  className={cn(btnBase, btnSoft, 'gap-1.5')}
                >
                  <Ban className="size-3.5 shrink-0" />
                  <span className="min-w-0 truncate">Occupé</span>
                </button>
                <button
                  type="button"
                  disabled={busy || !active}
                  onClick={() => void onOutcome('phone_off')}
                  className={cn(btnBase, btnSoft, 'gap-1.5')}
                >
                  <PhoneOff className="size-3.5 shrink-0" />
                  <span className="min-w-0 truncate">Tél. éteint</span>
                </button>

                <DropdownMenu
                  open={cancelOpen}
                  onOpenChange={(open) => {
                    setCancelOpen(open)
                    if (open) {
                      setConfirmOpen(false)
                      setRecallOpen(false)
                    }
                  }}
                >
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      disabled={busy || !active}
                      className={cn(
                        btnBase,
                        'gap-1.5 bg-red-600 text-white hover:bg-red-700 [&_svg]:text-white [&_svg]:![opacity:1] [&_svg_path]:![stroke:currentColor]',
                      )}
                    >
                      <XCircle className="size-3.5 shrink-0" />
                      <span className="min-w-0 truncate">Annulée</span>
                      <ChevronDown className="size-3.5 shrink-0 opacity-80" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-56" onCloseAutoFocus={(e) => e.preventDefault()}>
                    <DropdownMenuLabel className="text-[12px] font-semibold text-neutral-500">
                      Motif d’annulation
                    </DropdownMenuLabel>
                    {CANCEL_REASONS.map((r) => (
                      <DropdownMenuItem
                        key={r.id}
                        className="cursor-pointer text-[13px]"
                        onSelect={() => void onOutcome('cancelled', { reason: r.id })}
                      >
                        {r.label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>

                <button
                  type="button"
                  disabled={busy || !active}
                  onClick={() => void onOutcome('price_refuse')}
                  className={cn(
                    btnBase,
                    'gap-1.5 border border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40',
                  )}
                >
                  <CircleDollarSign className="size-3.5 shrink-0" />
                  <span className="min-w-0 truncate">Refus prix</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setOthersOpen((v) => !v)}
                className="text-left text-[12px] font-medium text-neutral-500 underline-offset-2 hover:underline"
              >
                {othersOpen ? 'Masquer' : 'Afficher plus'}
              </button>

              {othersOpen ? (
                <div className="grid grid-cols-2 gap-1.5">
                  {OTHER_OUTCOMES.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      disabled={busy || !active}
                      onClick={() => void onOutcome(o.id)}
                      className={cn(btnBase, btnSoft, 'gap-1.5')}
                    >
                      <o.Icon className="size-3.5 shrink-0" />
                      <span className="min-w-0 truncate">{o.label}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="grid grid-cols-3 gap-2 border-t border-neutral-100 p-3 dark:border-white/[0.06]">
              <button
                type="button"
                disabled={busy || !active}
                onClick={() => void onSkip()}
                className={cn(btnBase, btnSoft, 'gap-1')}
              >
                <SkipForward className="size-3.5" />
                Passer
              </button>
              <button
                type="button"
                disabled={busy || !active}
                onClick={() => openEdit(false)}
                className={cn(btnBase, btnSoft)}
              >
                Modifier
              </button>
              <button
                type="button"
                disabled
                title="Bientôt"
                className={cn(btnBase, 'cursor-not-allowed border border-dashed border-neutral-300 text-neutral-400')}
              >
                SMS
              </button>
            </div>
          </aside>
        </div>
      )}

      {undo ? (
        <div className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-neutral-200 bg-neutral-900 px-4 py-3 text-[13px] text-white shadow-xl dark:border-white/10">
          <span>
            {undo.label} enregistré
          </span>
          <button
            type="button"
            onClick={() => void onUndo()}
            className="rounded-md bg-white/15 px-3 py-1 font-semibold hover:bg-white/25"
          >
            Annuler
          </button>
        </div>
      ) : null}

      {helpOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setHelpOpen(false)}
        >
          <div
            className={cn('w-full max-w-md rounded-xl border p-5 shadow-xl', dt.surface, dt.headerLine)}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className={cn('text-[16px] font-semibold', dt.primary)}>Raccourcis clavier</h2>
            <ul className={cn('mt-3 space-y-1.5 text-[13px]', dt.secondary)}>
              <li><kbd className="font-mono">C</kbd> — Confirmée</li>
              <li><kbd className="font-mono">R</kbd> — Rappeler</li>
              <li><kbd className="font-mono">H</kbd> — Hésitant</li>
              <li><kbd className="font-mono">N</kbd> — Ne répond pas</li>
              <li><kbd className="font-mono">O</kbd> — Occupé</li>
              <li><kbd className="font-mono">E</kbd> — Tél. éteint</li>
              <li><kbd className="font-mono">A</kbd> — Annulée</li>
              <li><kbd className="font-mono">S</kbd> — Passer</li>
              <li><kbd className="font-mono">M</kbd> — Modifier</li>
              <li><kbd className="font-mono">Espace</kbd> — Copier le téléphone</li>
              <li><kbd className="font-mono">?</kbd> — Cette aide</li>
            </ul>
            <Button type="button" className="mt-4" onClick={() => setHelpOpen(false)}>
              Fermer
            </Button>
          </div>
        </div>
      ) : null}

      <Sheet
        open={editOpen}
        onOpenChange={(open) => {
          setEditOpen(open)
          if (!open) setConfirmThenSave(false)
        }}
      >
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 overflow-hidden bg-white p-0 sm:max-w-[440px] dark:bg-[#1a1a1a] dark:text-neutral-100"
        >
          <SheetHeader className="border-b border-neutral-100 pe-12 dark:border-white/10">
            <SheetTitle className="text-[16px]">Modifier la commande</SheetTitle>
            <SheetDescription className="text-[13px]">
              {order
                ? `${formatOrderRef(order.externalNumber, order.id)} · ${order.customerName}`
                : 'Client, adresse et panier'}
            </SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            {(
              [
                ['customerName', 'Nom'],
                ['customerPhone', 'Téléphone'],
                ['customerPhone2', 'Téléphone 2'],
                ['shippingAddress', 'Adresse'],
                ['shippingGov', 'Gouvernorat'],
                ['shippingCity', 'Ville'],
                ['shippingFee', 'Frais de livraison'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="grid gap-1 text-[12px] text-neutral-500">
                {label}
                <input
                  value={editForm[key]}
                  onChange={(e) => setEditForm((f) => ({ ...f, [key]: e.target.value }))}
                  className="h-9 rounded-md border border-neutral-200 px-2 text-[13px] text-neutral-900 dark:border-white/10 dark:bg-[#242424] dark:text-neutral-100"
                />
              </label>
            ))}
            <ShipperDelegationField
              token={token}
              gov={editForm.shippingGov}
              value={editForm.fulfillmentDivision2}
              divisions={shipperDivisions}
              onLoad={setShipperDivisions}
              onChange={(value) => setEditForm((f) => ({ ...f, fulfillmentDivision2: value }))}
            />
            <label className="grid gap-1 text-[12px] text-neutral-500">
              Lignes (JSON)
              <textarea
                value={editForm.linesJson}
                onChange={(e) => setEditForm((f) => ({ ...f, linesJson: e.target.value }))}
                rows={6}
                className="rounded-md border border-neutral-200 px-2 py-1.5 font-mono text-[12px] dark:border-white/10 dark:bg-[#242424]"
              />
            </label>
          </div>
          <SheetFooter className="flex-row gap-2 border-t border-neutral-100 dark:border-white/10">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => {
                setEditOpen(false)
                setConfirmThenSave(false)
              }}
            >
              Annuler
            </Button>
            <Button
              type="button"
              className="flex-1"
              disabled={busy || !order}
              onClick={() => void onSaveCustomer(confirmThenSave)}
            >
              {confirmThenSave ? 'Enregistrer & confirmer' : 'Enregistrer'}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Dialog open={!!endSummary} onOpenChange={(open) => { if (!open) setEndSummary(null) }}>
        <DialogContent className="max-w-md gap-0 p-0 sm:max-w-md">
          {endSummary ? (
            <>
              <DialogHeader className="gap-2 border-b border-neutral-100 px-6 py-5 dark:border-white/10">
                <div className="flex items-start gap-3">
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">
                    <Check className="size-5" strokeWidth={2.5} />
                  </span>
                  <div className="min-w-0 space-y-1">
                    <DialogTitle className="text-[18px]">Session terminée</DialogTitle>
                    <DialogDescription className="text-[13px] leading-relaxed">
                      Bravo {endSummary.agentName} — voici le bilan de cette session d’appels.
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div className="grid grid-cols-2 gap-2.5 px-6 py-5">
                <div className="rounded-xl border border-neutral-200 bg-[#fafafa] px-4 py-3 dark:border-white/10 dark:bg-white/[0.04]">
                  <div className="flex items-center gap-1.5 text-[12px] text-neutral-500">
                    <Phone className="size-3.5" />
                    Traitées
                  </div>
                  <p className={cn('mt-1 text-[28px] font-semibold tracking-tight', dt.primary, dt.nums)}>
                    {endSummary.processed}
                  </p>
                </div>
                <div className="rounded-xl border border-neutral-200 bg-[#fafafa] px-4 py-3 dark:border-white/10 dark:bg-white/[0.04]">
                  <div className="flex items-center gap-1.5 text-[12px] text-neutral-500">
                    <CheckCircle2 className="size-3.5 text-emerald-600" />
                    Confirmées
                  </div>
                  <p className={cn('mt-1 text-[28px] font-semibold tracking-tight text-emerald-600', dt.nums)}>
                    {endSummary.confirmed}
                  </p>
                </div>
                <div className="col-span-2 rounded-xl border border-neutral-200 bg-[#fafafa] px-4 py-3 dark:border-white/10 dark:bg-white/[0.04]">
                  <div className="text-[12px] text-neutral-500">Durée</div>
                  <p className={cn('mt-1 text-[28px] font-semibold tracking-tight', dt.primary, dt.nums)}>
                    {formatSessionDuration(endSummary.durationMs)}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2 px-6 pb-2 text-[13px] text-neutral-500">
                <ListOrdered className="mt-0.5 size-4 shrink-0" />
                <p>
                  <span className={dt.nums}>{endSummary.waiting}</span> commande
                  {endSummary.waiting === 1 ? '' : 's'} encore en file pour un prochain passage.
                </p>
              </div>

              <DialogFooter className="px-6 py-4">
                <Button type="button" className="min-w-[7rem]" onClick={() => setEndSummary(null)}>
                  Fermer
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function EmptySession({
  waiting,
  onStart,
  busy,
}: {
  waiting: number
  onStart: () => void
  busy: boolean
}) {
  return (
    <div className={cn('flex flex-1 flex-col items-center justify-center rounded-xl border px-6 py-16', dt.headerLine, dt.surface)}>
      <Phone className="mb-4 size-10 text-neutral-300 dark:text-neutral-600" />
      <p className={cn('text-[18px] font-semibold', dt.primary)}>Aucune session active</p>
      <p className={cn('mt-1 text-[14px]', dt.secondary, dt.nums)}>
        {waiting} commande{waiting === 1 ? '' : 's'} en attente
      </p>
      <Button type="button" className="mt-6 h-11 px-8 text-[15px]" disabled={busy} onClick={onStart}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
        Démarrer la session
      </Button>
    </div>
  )
}

function ShipperDelegationField({
  token,
  gov,
  value,
  divisions,
  onLoad,
  onChange,
}: {
  token: string | null
  gov: string
  value: string
  divisions: {
    level1: Array<{ id: number; name: string }>
    level2: Array<{ id: number; name: string; parent_id: number | null }>
  } | null
  onLoad: (value: {
    level1: Array<{ id: number; name: string }>
    level2: Array<{ id: number; name: string; parent_id: number | null }>
  }) => void
  onChange: (value: string) => void
}) {
  useEffect(() => {
    if (!token || divisions) return
    void fetchShipperDivisions(token)
      .then(onLoad)
      .catch(() => undefined)
  }, [token, divisions, onLoad])
  if (!divisions?.level1.length) return null
  const parent = divisions.level1.find((row) => row.name.toLowerCase() === gov.trim().toLowerCase())
  const options = parent
    ? divisions.level2.filter((row) => row.parent_id === parent.id)
    : divisions.level2
  return (
    <label className="grid gap-1 text-[12px] text-neutral-500">
      Délégation Shipper
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 rounded-md border border-neutral-200 px-2 text-[13px] dark:border-white/10 dark:bg-[#242424]"
      >
        <option value="">À préciser</option>
        {options.map((row) => (
          <option key={row.id} value={row.name}>
            {row.name}
          </option>
        ))}
      </select>
    </label>
  )
}

function StatChip({ icon, label, title }: { icon: ReactNode; label: string; title?: string }) {
  return (
    <span
      title={title}
      className={cn('inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-medium', dt.count)}
    >
      {icon}
      <span className={dt.nums}>{label}</span>
    </span>
  )
}
