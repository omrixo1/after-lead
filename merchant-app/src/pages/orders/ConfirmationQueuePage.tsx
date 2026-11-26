import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Ban,
  BellOff,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  ClipboardCopy,
  Copy,
  EyeOff,
  Flame,
  FlaskConical,
  HelpCircle,
  History,
  ListOrdered,
  MapPinOff,
  Package,
  PackageX,
  Pause,
  Phone,
  PhoneCall,
  PhoneForwarded,
  PhoneMissed,
  PhoneOff,
  Play,
  Plus,
  Printer,
  RefreshCw,
  Settings2,
  ShoppingBag,
  SkipForward,
  Sparkles,
  Square,
  StickyNote,
  Target,
  Trash2,
  Pencil,
  Truck,
  Users,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'

import { TweenNumber, useMotionEnabled, Spinner, toast } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { fetchShipperDivisions } from '@/lib/shipper-api'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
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
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useConfirmationSettingsQuery, useOrderSourcesQuery } from '@/lib/config-queries'
import {
  previewOrderStock,
  searchVariants,
  type StockPreviewResult,
  type VariantSearchHit,
} from '@/lib/inventory-api'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import { ApiError, NETWORK_ERROR_STATUS } from '@/lib/api'
import { isUnreachableStatus } from '@/lib/api-reachability'
import { apiMessageText, type ApiMessageSource } from '@/lib/api-text'
import { useBugReport } from '@/components/bug-report/BugReportProvider'
import { currentAppDateLocale, TUNIS_TIME_ZONE, formatAppDateTime } from '@/lib/date-format'
import {
  beaconReleaseLocks,
  confirmationHeartbeat,
  endConfirmationSession,
  fetchConfirmationNext,
  fetchConfirmationSession,
  newOutcomeMutationId,
  OUTCOME_LABEL_KEYS,
  pauseConfirmationSession,
  patchConfirmationOrder,
  markUpsellOfferProposed,
  readPendingOutcomes,
  resumeConfirmationSession,
  skipConfirmationOrder,
  startConfirmationSession,
  startConfirmationTabPresence,
  submitConfirmationOutcome,
  undoConfirmationAttempt,
  whatsappUrl,
  writePendingOutcomes,
  type CallOutcome,
  type ConfirmStatusTarget,
  type ConfirmationOrderCard,
  type ConfirmationNextResponse,
  type ConfirmationSessionState,
  type PendingOutcomeItem,
  type RecallPreset,
  type TenantConfirmationSettings,
} from '@/lib/confirmation-api'
import {
  useConfirmationSessionQuery,
  useConfirmationSse,
  useSetConfirmationSession,
} from '@/lib/confirmation-queries'
import { useQueryScope } from '@/lib/use-query-scope'
import { useMyAccess } from '@/lib/use-my-access'
import { fetchVariantOffers, type VariantOffers } from '@/lib/offers-api'
import { useVariantOffers } from '@/lib/use-variant-offers'
import { LineOfferSelector, LineQuantityControls, OfferAddButtons, OfferPickList } from '@/pages/orders/LineOfferControl'
import { EDIT_QUANTITY_PERMISSION, computeOffer } from '@afterlead/shared'
import { integrationLabel } from '@/lib/sales-channels-api'
import { formatMoney, lineDiscountAmount, resolveCodTotal, resolveOrderDiscount } from '@/lib/money'
import { formatOrderRef } from '@/lib/format-order-ref'
import { formatRelativeAgoIso } from '@/lib/relative-ago'
import {
  fetchUpsellOffers,
  fetchUpsellPreview,
  fetchUpsellSuggestions,
  fetchUpsellSummary,
  recordUpsellOfferEvent,
  type UpsellOffer,
  type UpsellPreview,
  type UpsellSuggestion,
  type UpsellSummary,
} from '@/lib/upsell-points-api'
import { getAppLocale, translate, useI18n, type MessageKey } from '@/lib/i18n'
import { useGovernorateLabel } from '@/lib/governorate-labels'
import { isDefaultVariantTitle, SHOPIFY_DEFAULT_VARIANT_TITLE } from '@/lib/variant-display'
import { isUnmappedStockLine } from '@/lib/inventory-api'
import { cn } from '@/lib/utils'
import { ConfirmationQueueSkeleton } from '@/components/skeletons/page-skeletons'
import { dt, dtFont, statusTone } from '@/components/data-table'

function tr(key: MessageKey, vars?: Record<string, string | number>): string {
  return translate(getAppLocale(), key, vars)
}

type ClaimLoadErrorKind = 'network' | 'server'

function classifyClaimLoadError(err: unknown): ClaimLoadErrorKind {
  if (err instanceof ApiError) {
    return isUnreachableStatus(err.status) || err.status === NETWORK_ERROR_STATUS
      ? 'network'
      : 'server'
  }
  const msg = err instanceof Error ? err.message : String(err ?? '')
  if (/Failed to fetch|Proxy Vite|NETWORK|ECONNREFUSED|AbortError|timeout|délai/i.test(msg)) {
    return 'network'
  }
  return 'server'
}


/** Options de rappel (un clic = planifié). « Ce soir » = fin des horaires
 * d’appel − 1 h ; « Demain matin » = début des horaires d’appel. */
const RECALL_CHIPS: Array<{
  key: string
  label: MessageKey
  preset?: Exclude<RecallPreset, 'custom'>
  kind: 'preset' | 'custom'
}> = [
  { key: '1', label: 'confirmationQueue.recall.15m', preset: '15m', kind: 'preset' },
  { key: '2', label: 'confirmationQueue.recall.30m', preset: '30m', kind: 'preset' },
  { key: '3', label: 'confirmationQueue.recall.1h', preset: '1h', kind: 'preset' },
  { key: '4', label: 'confirmationQueue.recall.2h', preset: '2h', kind: 'preset' },
  { key: '5', label: 'confirmationQueue.recall.tonight', preset: 'tonight_18', kind: 'preset' },
  { key: '6', label: 'confirmationQueue.recall.tomorrowMorning', preset: 'tomorrow_morning', kind: 'preset' },
  { key: '7', label: 'confirmationQueue.recall.custom', kind: 'custom' },
]

/** Heure cible affichée (heure de Tunis, comme le serveur). « Ce soir »
 * = fin des horaires d’appel − 1 h ; « Demain matin » = début des horaires. */
function recallChipHint(
  chip: (typeof RECALL_CHIPS)[number],
  workHours?: { start: string; end: string } | null,
): string {
  const hm = (v: string | undefined, fallback: string) => {
    const [h, m] = (v || fallback).split(':').map((x) => Number(x))
    const hh = Number.isFinite(h) ? h : Number(fallback.split(':')[0])
    const mm = Number.isFinite(m) ? m : 0
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
  }
  const minusOneHour = (v: string) => {
    const [h, m] = v.split(':').map((x) => Number(x))
    const total = Math.max(0, (Number.isFinite(h) ? h : 18) * 60 + (Number.isFinite(m) ? m : 0) - 60)
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
  }
  const fmt = new Intl.DateTimeFormat(currentAppDateLocale(), {
    timeZone: TUNIS_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const now = new Date()
  if (chip.preset === '15m') return fmt.format(new Date(now.getTime() + 15 * 60_000))
  if (chip.preset === '30m') return fmt.format(new Date(now.getTime() + 30 * 60_000))
  if (chip.preset === '1h') return fmt.format(new Date(now.getTime() + 60 * 60_000))
  if (chip.preset === '2h') return fmt.format(new Date(now.getTime() + 120 * 60_000))
  if (chip.preset === 'tonight_18') return minusOneHour(hm(workHours?.end, '18:00'))
  if (chip.preset === 'tomorrow_morning') return tr('confirmationQueue.recall.tomorrowAt', { time: hm(workHours?.start, '09:00') })
  return ''
}


const CONFIRM_STATUS_OPTIONS: Array<{
  id: ConfirmStatusTarget
  label: MessageKey
  hint: MessageKey
  Icon: typeof CheckCircle2
}> = [
  {
    id: 'CONFIRMED',
    label: 'confirmationQueue.status.confirmed',
    hint: 'confirmationQueue.status.confirmedHint',
    Icon: CheckCircle2,
  },
  {
    id: 'AWAITING_STOCK',
    label: 'confirmationQueue.status.awaitingStock',
    hint: 'confirmationQueue.status.awaitingStockHint',
    Icon: Package,
  },
  {
    id: 'POSTPONED',
    label: 'confirmationQueue.status.postponed',
    hint: 'confirmationQueue.status.postponedHint',
    Icon: CalendarClock,
  },
]

/** Motifs d’annulation en chips : « Refus prix » y est rangé (c’était un
 * bouton séparé) ; Doublon/Faux numéro/Hors zone gardent leur issue propre. */
const CANCEL_CHIPS: Array<{
  key: string
  label: MessageKey
  outcome: CallOutcome
  reason?: string
}> = [
  { key: '1', label: 'confirmationQueue.cancel.clientCancelled', outcome: 'cancelled', reason: 'client_cancelled' },
  { key: '2', label: 'confirmationQueue.outcome.priceRefuse', outcome: 'price_refuse' },
  { key: '3', label: 'confirmationQueue.outcome.duplicate', outcome: 'duplicate' },
  { key: '4', label: 'confirmationQueue.outcome.fakeNumber', outcome: 'fake_number' },
  { key: '5', label: 'confirmationQueue.outcome.outOfZone', outcome: 'out_of_zone' },
  { key: '6', label: 'confirmationQueue.cancel.other', outcome: 'cancelled', reason: 'other' },
]

/** Issues secondaires, toujours visibles (rangée compacte, plus de
 * « Afficher plus »). « Ne pas appeler » part en annulation motivée. */
const COMPACT_OUTCOMES: Array<{
  outcome: CallOutcome
  reason?: string
  label: MessageKey
  Icon: typeof CheckCircle2
}> = [
  { outcome: 'fake_number', label: 'confirmationQueue.outcome.fakeNumber', Icon: PhoneOff },
  { outcome: 'duplicate', label: 'confirmationQueue.outcome.duplicate', Icon: Copy },
  { outcome: 'out_of_zone', label: 'confirmationQueue.outcome.outOfZone', Icon: MapPinOff },
  { outcome: 'cancelled', reason: 'do_not_call', label: 'confirmationQueue.outcome.doNotCall', Icon: BellOff },
  { outcome: 'delivery_refuse', label: 'confirmationQueue.outcome.deliveryRefuse', Icon: Package },
  { outcome: 'product_unavailable', label: 'confirmationQueue.outcome.productUnavailable', Icon: PackageX },
  { outcome: 'test_order', label: 'confirmationQueue.outcome.testOrder', Icon: FlaskConical },
]

const btnBase =
  'inline-flex h-10 items-center justify-center rounded-md text-[13px] font-medium transition-colors disabled:opacity-50'
const btnSoft =
  'border border-neutral-200 bg-white text-neutral-800 hover:bg-neutral-50 dark:border-white/10 dark:bg-[#2a2a2a] dark:text-neutral-100 dark:hover:bg-white/5'

function money(n: number, currency = 'TND') {
  return formatMoney(n, currency)
}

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
  if (h > 0) return tr('confirmationQueue.duration.hms', { h, m, s })
  if (m > 0) return tr('confirmationQueue.duration.ms', { m, s })
  return tr('confirmationQueue.duration.s', { s })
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
    return new Intl.DateTimeFormat(currentAppDateLocale(), {
      timeZone: TUNIS_TIME_ZONE,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso))
  } catch {
    return null
  }
}

/** Heure de reprise : « 09:00 » aujourd’hui, sinon « lun. 09:00 » (fuseau Tunis). */
function formatOpeningTime(iso: string | null | undefined): string | null {
  if (!iso) return null
  try {
    const at = new Date(iso)
    const tz = TUNIS_TIME_ZONE
    const dayKey = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d)
    const sameDay = dayKey(at) === dayKey(new Date())
    return new Intl.DateTimeFormat(currentAppDateLocale(), {
      timeZone: tz,
      ...(sameDay ? {} : { weekday: 'short' as const }),
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(at)
  } catch {
    return null
  }
}

type QueueIdle = Pick<ConfirmationNextResponse, 'reason' | 'nextOpenAt' | 'retryAt' | 'heldBy' | 'waiting'>

function idleFrom(res: ConfirmationNextResponse): QueueIdle | null {
  if (!res.empty && res.order) return null
  return {
    reason: res.reason ?? 'empty',
    nextOpenAt: res.nextOpenAt ?? null,
    retryAt: res.retryAt,
    waiting: res.waiting,
    heldBy: res.heldBy,
  }
}

/** Relance ciblée de /next quand des commandes attendent mais qu’aucun événement SSE n’arrive. */
const IDLE_RETRY_MS = 20_000

/** Âge compact d’une commande (« il y a 12 min »). */
function timeAgo(iso: string): string {
  return formatRelativeAgoIso(iso, getAppLocale())
}

function formatHistoryWhen(iso: string): string {
  try {
    return new Intl.DateTimeFormat(currentAppDateLocale(), {
      timeZone: TUNIS_TIME_ZONE,
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso))
  } catch {
    return formatAppDateTime(iso)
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

function orderStatusLabel(status: string): string {
  return (tr(`workflow.status.${status}` as MessageKey) as string | undefined) ?? status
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
  if (!base) return cleanVariant || tr('confirmationQueue.item')
  if (cleanVariant && !base.toLowerCase().includes(cleanVariant.toLowerCase())) {
    return `${base} — ${cleanVariant}`
  }
  return base
}

type ChipPanel = 'none' | 'cancel'

function OutcomeHint({ children, dark }: { children: string; dark?: boolean }) {
  return (
    <kbd
      className={cn(
        'pointer-events-none ms-1.5 shrink-0 rounded px-1 py-px font-sans text-[11px] font-semibold leading-none',
        dark ? 'bg-white/25 text-white' : 'bg-neutral-900/[0.07] text-neutral-500 dark:bg-white/10 dark:text-neutral-300',
      )}
    >
      {children}
    </kbd>
  )
}

/**
 * Panneau d’appel et de décision (colonne droite desktop, feuille basse
 * mobile). « Confirmer » confirme en un clic (Confirmée / Attente stock) ;
 * le chevron ouvre le menu des autres statuts (1–3 au clavier).
 * l’annulation garde ses motifs en puces inline sous la grille.
 */
function DecisionPanel(props: {
  okFlash?: boolean
  order: ConfirmationOrderCard
  busy: boolean
  active: boolean
  copied: boolean
  willAwaitStock: boolean
  /** PARCEL_ONLY: the wait is « Attente colis » (no free bag for the quantity), never « Attente stock ». */
  parcelMode: boolean
  chipPanel: ChipPanel
  onChipPanelChange: (p: ChipPanel) => void
  recallMenuOpen: boolean
  onRecallMenuChange: (open: boolean) => void
  workHours?: { start: string; end: string } | null
  statusMenuOpen: boolean
  onStatusMenuChange: (open: boolean) => void
  recallCustom: boolean
  onRecallCustomChange: (v: boolean) => void
  customCallback: string
  onCustomCallbackChange: (v: string) => void
  onOutcome: (
    outcome: CallOutcome,
    extra?: {
      reason?: string
      recallPreset?: RecallPreset
      callbackAt?: string
      confirmStatus?: ConfirmStatusTarget
    },
  ) => void
  onRecallChip: (chip: (typeof RECALL_CHIPS)[number]) => void
  onSkip: () => void
  onEdit: () => void
  onCopyPhone: () => void
}) {
  const {
    order,
    busy,
    active,
    copied,
    willAwaitStock,
    parcelMode,
    chipPanel,
    onChipPanelChange,
    onOutcome,
  } = props
  const { t } = useI18n()
  const disabled = busy || !active
  const outcomeBtn =
    'inline-flex h-14 items-center justify-center gap-1.5 rounded-lg px-2 text-[14px] font-medium transition-colors disabled:opacity-50'

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Téléphone + lancement d’appel */}
      <div className="border-b border-neutral-100 px-4 py-3 dark:border-white/[0.06]">
        <div className="flex items-center gap-2">
          <a
            href={`tel:${order.phoneE164}`}
            className={cn(
              'min-w-0 font-mono text-[32px] font-semibold leading-none tracking-tight',
              dt.primary,
              dt.nums,
            )}
            dir="ltr"
          >
            {order.phone}
          </a>
          <button
            type="button"
            aria-label={t('confirmationQueue.copyNumber')}
            title={t('confirmationQueue.copyHint')}
            onClick={props.onCopyPhone}
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-50 dark:border-white/10 dark:text-neutral-300 dark:hover:bg-white/5"
          >
            {copied ? <Check className="size-4 text-emerald-600" /> : <ClipboardCopy className="size-4" />}
          </button>
        </div>
        {order.phone2 ? (
          <p className={cn('mt-1 font-mono text-[14px]', dt.secondary, dt.nums)} dir="ltr">
            {order.phone2}
          </p>
        ) : null}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <a
            href={`tel:${order.phoneE164}`}
            className="inline-flex h-[52px] items-center justify-center gap-2 rounded-lg bg-neutral-900 text-[15px] font-semibold text-white transition-colors hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white"
          >
            <Phone className="size-4" />
            {t('confirmationQueue.call')}
          </a>
          <a
            href={whatsappUrl(order.phoneE164 || order.phone)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-[52px] items-center justify-center gap-2 rounded-lg bg-[#25D366] text-[15px] font-semibold text-white transition-colors hover:bg-[#1ebe57]"
          >
            <svg viewBox="0 0 24 24" className="size-5" aria-hidden fill="#ffffff">
              <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.435 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
            </svg>
            WhatsApp
          </a>
        </div>
      </div>

      {/* Issues de l’appel */}
      <div className="min-h-0 flex-1 space-y-2.5 overflow-auto px-4 py-3">
        <p className={cn('text-[11px] font-medium uppercase tracking-[0.06em]', dt.secondary)}>
          {t('confirmationQueue.callResult')}
        </p>

        <div
          className={cn(
            'flex h-16 w-full overflow-hidden rounded-lg',
            willAwaitStock ? 'bg-amber-600' : 'bg-emerald-600',
            props.statusMenuOpen &&
              (willAwaitStock
                ? 'ring-2 ring-amber-300 ring-offset-1 dark:ring-offset-neutral-900'
                : 'ring-2 ring-emerald-300 ring-offset-1 dark:ring-offset-neutral-900'),
          )}
        >
          <button
            type="button"
            disabled={disabled}
            aria-label={t('confirmationQueue.confirmAria')}
            className={cn(
              'inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 px-3 text-[16px] font-semibold text-white transition-colors disabled:opacity-50',
              willAwaitStock ? 'hover:bg-amber-700' : 'hover:bg-emerald-700',
            )}
            title={
              willAwaitStock
                ? t(parcelMode ? 'confirmationQueue.insufficientToAwaitParcel' : 'confirmationQueue.insufficientToAwait')
                : t('confirmationQueue.confirmHint')
            }
            onClick={() =>
              onOutcome('confirmed', {
                // PARCEL_ONLY: the server reserves the bags or puts the order in « Attente colis » itself.
                confirmStatus: willAwaitStock && !parcelMode ? 'AWAITING_STOCK' : 'CONFIRMED',
              })
            }
          >
              {props.okFlash ? (
                <motion.span
                  key="outcome-ok"
                  initial={{ scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 22 }}
                  className="inline-flex shrink-0"
                >
                  <Check className="size-5" />
                </motion.span>
              ) : (
                <CheckCircle2 className="size-5 shrink-0" />
              )}
              <span className="truncate">
                {props.okFlash
                  ? t('confirmationQueue.saved')
                  : `${t('confirmationQueue.confirm')}${willAwaitStock ? t(parcelMode ? 'confirmationQueue.confirmAwaitParcelSuffix' : 'confirmationQueue.confirmAwaitSuffix') : ''}`}
              </span>
              <OutcomeHint dark>C</OutcomeHint>
          </button>
          <DropdownMenu open={props.statusMenuOpen} onOpenChange={props.onStatusMenuChange}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                disabled={disabled}
                aria-label={t('confirmationQueue.confirmTo')}
                className={cn(
                  'inline-flex w-12 shrink-0 items-center justify-center border-s border-white/25 text-white transition-colors disabled:opacity-50',
                  willAwaitStock ? 'hover:bg-amber-700' : 'hover:bg-emerald-700',
                )}
              >
                <ChevronDown className="size-5 opacity-90" />
              </button>
            </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            sideOffset={6}
            className="w-72 rounded-xl p-2"
            onCloseAutoFocus={(e) => e.preventDefault()}
          >
            <DropdownMenuLabel className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500">
              {t('confirmationQueue.confirmTo')}{' '}
              <span className="font-normal normal-case opacity-70">{t('confirmationQueue.keysHint', { range: '1–3' })}</span>
            </DropdownMenuLabel>
            {willAwaitStock ? (
              <div className="mb-1 rounded-md bg-amber-50 px-2.5 py-2 text-[12px] leading-snug text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                {t(parcelMode ? 'confirmationQueue.insufficientParcelNote' : 'confirmationQueue.insufficientNote')}
              </div>
            ) : null}
            {CONFIRM_STATUS_OPTIONS.filter((opt) => !(parcelMode && opt.id === 'AWAITING_STOCK')).map((opt, i) => {
              const isDefault =
                opt.id === (willAwaitStock && !parcelMode ? 'AWAITING_STOCK' : 'CONFIRMED')
              const hint =
                opt.id === 'CONFIRMED' && willAwaitStock
                  ? t(parcelMode ? 'confirmationQueue.insufficientToAwaitParcel' : 'confirmationQueue.insufficientToAwait')
                  : t(opt.hint)
              return (
                <DropdownMenuItem
                  key={opt.id}
                  className="min-h-[52px] cursor-pointer gap-2.5 rounded-lg px-2 py-2 text-[13px]"
                  onSelect={() => onOutcome('confirmed', { confirmStatus: opt.id })}
                >
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[11px] font-bold text-white">
                    {i + 1}
                  </span>
                  <span
                    className={cn(
                      'inline-flex size-9 shrink-0 items-center justify-center rounded-lg',
                      opt.id === 'CONFIRMED' && 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
                      opt.id === 'AWAITING_STOCK' && 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
                      opt.id === 'POSTPONED' && 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
                    )}
                  >
                    <opt.Icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium leading-5">{t(opt.label)}</span>
                    <span className="block text-[12px] leading-4 text-neutral-500">{hint}</span>
                  </span>
                  {isDefault ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-neutral-100 px-1.5 py-0.5 text-[11px] font-semibold text-neutral-600 dark:bg-white/[0.08] dark:text-neutral-300">
                      <Check className="size-3" />
                      {t('confirmationQueue.default')}
                    </span>
                  ) : null}
                </DropdownMenuItem>
              )
            })}
          </DropdownMenuContent>
        </DropdownMenu>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <DropdownMenu open={props.recallMenuOpen} onOpenChange={props.onRecallMenuChange}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                disabled={disabled}
                aria-label={t('confirmationQueue.recallAria')}
                className={cn(
                  outcomeBtn,
                  'bg-orange-500 text-white hover:bg-orange-600',
                  props.recallMenuOpen && 'ring-2 ring-orange-300 ring-offset-1 dark:ring-offset-neutral-900',
                )}
              >
                <PhoneForwarded className="size-4 shrink-0" />
                <span className="truncate">{t('confirmationQueue.outcome.recall')}</span>
                <ChevronDown className="size-4 shrink-0 opacity-80" />
                <OutcomeHint dark>R</OutcomeHint>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              sideOffset={6}
              className="w-72 rounded-xl p-2"
              onCloseAutoFocus={(e) => e.preventDefault()}
            >
              <DropdownMenuLabel className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500">
                {t('confirmationQueue.recallWhen')}{' '}
                <span className="font-normal normal-case opacity-70">{t('confirmationQueue.keysHint', { range: '1–7' })}</span>
              </DropdownMenuLabel>
              {RECALL_CHIPS.map((chip, chipIndex) => (
                <DropdownMenuItem
                  key={chip.key}
                  disabled={disabled}
                  className="min-h-12 cursor-pointer gap-2.5 rounded-lg px-2 py-2 text-[13px]"
                  onSelect={() => props.onRecallChip(chip)}
                >
                  <motion.span
                    className="flex min-w-0 flex-1 items-center gap-2.5"
                    initial={{ opacity: 0, x: -4 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.12, delay: chipIndex * 0.02 }}
                  >
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-orange-500 text-[11px] font-bold text-white">
                      {chip.key}
                    </span>
                    <span className="min-w-0 flex-1 font-medium">{t(chip.label)}</span>
                    {chip.kind === 'custom' ? (
                      <CalendarClock className="size-4 shrink-0 text-neutral-400" />
                    ) : recallChipHint(chip, props.workHours) ? (
                      <span className="shrink-0 text-[12px] tabular-nums text-neutral-500 dark:text-neutral-400">
                        {recallChipHint(chip, props.workHours)}
                      </span>
                    ) : null}
                  </motion.span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onOutcome('hesitant')}
            className={cn(outcomeBtn, btnSoft)}
          >
            <HelpCircle className="size-4 shrink-0" />
            <span className="truncate">{t('confirmationQueue.outcome.hesitant')}</span>
            <OutcomeHint>H</OutcomeHint>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onOutcome('no_answer')}
            className={cn(outcomeBtn, btnSoft)}
          >
            <PhoneMissed className="size-4 shrink-0" />
            <span className="truncate">{t('confirmationQueue.outcome.noAnswer')}</span>
            <OutcomeHint>N</OutcomeHint>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onOutcome('busy')}
            className={cn(outcomeBtn, btnSoft)}
          >
            <Ban className="size-4 shrink-0" />
            <span className="truncate">{t('confirmationQueue.outcome.busy')}</span>
            <OutcomeHint>O</OutcomeHint>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onOutcome('phone_off')}
            className={cn(outcomeBtn, btnSoft)}
          >
            <PhoneOff className="size-4 shrink-0" />
            <span className="truncate">{t('confirmationQueue.outcome.phoneOff')}</span>
            <OutcomeHint>E</OutcomeHint>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChipPanelChange(chipPanel === 'cancel' ? 'none' : 'cancel')}
            className={cn(
              outcomeBtn,
              'bg-red-600 text-white hover:bg-red-700',
              chipPanel === 'cancel' && 'ring-2 ring-red-300 ring-offset-1 dark:ring-offset-neutral-900',
            )}
          >
            <XCircle className="size-4 shrink-0" />
            <span className="truncate">{t('common.cancel')}</span>
            <OutcomeHint dark>A</OutcomeHint>
          </button>
        </div>

        {props.recallCustom ? (
          <div className="rounded-lg border border-orange-200 bg-orange-50/70 p-2.5 dark:border-orange-500/20 dark:bg-orange-500/[0.07]">
            <p className="pb-2 text-[12px] font-medium text-orange-900 dark:text-orange-200">
              {t('confirmationQueue.customRecall')}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="datetime-local"
                value={props.customCallback}
                onChange={(e) => props.onCustomCallbackChange(e.target.value)}
                className="h-10 rounded-lg border border-neutral-200 bg-surface-2 px-2 text-[13px] dark:border-white/10"
              />
              <button
                type="button"
                disabled={!props.customCallback || disabled}
                onClick={() =>
                  onOutcome('recall', {
                    recallPreset: 'custom',
                    callbackAt: new Date(props.customCallback).toISOString(),
                  })
                }
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-orange-500 px-3.5 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                <CalendarClock className="size-4" />
                {t('confirmationQueue.schedule')}
              </button>
              <button
                type="button"
                onClick={() => props.onRecallCustomChange(false)}
                className="h-10 px-2 text-[13px] font-medium text-neutral-500 underline-offset-2 hover:underline"
              >
                {t('common.close')}
              </button>
            </div>
          </div>
        ) : null}


        {chipPanel === 'cancel' ? (
          <div className="rounded-lg border border-red-200 bg-red-50/70 p-2 dark:border-red-500/20 dark:bg-red-500/[0.07]">
            <p className="px-1 pb-1.5 text-[12px] font-medium text-red-900 dark:text-red-200">
              {t('confirmationQueue.cancelReason')}{' '}
              <span className="font-normal opacity-70">{t('confirmationQueue.keysHint', { range: '1–6' })}</span>
            </p>
            <div className="flex flex-wrap gap-1.5">
              {CANCEL_CHIPS.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  disabled={disabled}
                  onClick={() => onOutcome(chip.outcome, { reason: chip.reason })}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full border border-red-300 bg-white px-3 text-[13px] font-medium text-neutral-800 transition-colors hover:bg-red-100 disabled:opacity-50 dark:border-red-500/30 dark:bg-white/[0.06] dark:text-neutral-100 dark:hover:bg-red-500/15"
                >
                  <span className="flex size-4.5 items-center justify-center rounded-full bg-red-600 text-[11px] font-bold text-white">
                    {chip.key}
                  </span>
                  {t(chip.label)}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <p className={cn('pt-1 text-[11px] font-medium uppercase tracking-[0.06em]', dt.secondary)}>
          {t('confirmationQueue.otherOutcomes')}
        </p>
        <div className="grid grid-cols-4 gap-1.5">
          {COMPACT_OUTCOMES.map((o) => (
            <button
              key={o.label}
              type="button"
              disabled={disabled}
              onClick={() => onOutcome(o.outcome, { reason: o.reason })}
              className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg border border-neutral-200 bg-white px-1 py-1.5 text-center text-[13px] font-medium leading-tight text-neutral-700 transition-colors hover:bg-neutral-50 disabled:opacity-50 dark:border-white/10 dark:bg-[#2a2a2a] dark:text-neutral-200 dark:hover:bg-white/5"
            >
              <o.Icon className="size-4 shrink-0 text-neutral-500 dark:text-neutral-400" />
              {t(o.label)}
            </button>
          ))}
        </div>
      </div>

      {/* Actions secondaires */}
      <div className="grid grid-cols-2 gap-2 border-t border-neutral-100 p-3 dark:border-white/[0.06]">
        <button
          type="button"
          disabled={disabled}
          onClick={props.onSkip}
          className={cn(btnBase, btnSoft, 'h-11 gap-1 text-[14px]')}
        >
          <SkipForward className="size-4" />
          {t('confirmationQueue.skip')}
          <OutcomeHint>P</OutcomeHint>
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={props.onEdit}
          className={cn(btnBase, btnSoft, 'h-11 text-[14px]')}
        >
          {t('common.edit')}
          <OutcomeHint>M</OutcomeHint>
        </button>
      </div>
    </div>
  )
}

export function ConfirmationQueuePage() {
  const govLabel = useGovernorateLabel()
  const { token, user } = useAuth()
  const { t } = useI18n()
  const queryScope = useQueryScope()
  const sessionQ = useConfirmationSessionQuery(token, queryScope)
  const setSessionCache = useSetConfirmationSession()
  const sourcesQ = useOrderSourcesQuery(token, queryScope)
  const confSettingsQ = useConfirmationSettingsQuery(token, queryScope)
  const [state, setState] = useState<ConfirmationSessionState | null>(null)
  const [order, setOrder] = useState<ConfirmationOrderCard | null>(null)
  /** Server-reserved N+1 card — shown instantly on outcome click. */
  const [prefetch, setPrefetch] = useState<ConfirmationOrderCard | null>(null)
  const prefetchRef = useRef<ConfirmationOrderCard | null>(null)
  /** Set when UI promotes N+1 from prefetch — stock/upsell effects consume once. */
  const justPromotedIdRef = useRef<string | null>(null)
  const prefetchBundleRef = useRef<{
    orderId: string
    stock: StockPreviewResult | null
    upsell: UpsellPreview | null
  } | null>(null)
  type OutcomeRetryItem = PendingOutcomeItem
  const outcomeRetryRef = useRef<OutcomeRetryItem[]>(readPendingOutcomes())
  const outcomeRetryFlushing = useRef(false)
  const outcomeInflightRef = useRef(new Set<string>())
  const [pendingSyncCount, setPendingSyncCount] = useState(() => readPendingOutcomes().length)
  /** Server rejected the outcome (4xx) — blocking, not a sync-queue item. */
  const [outcomeReject, setOutcomeReject] = useState<{
    orderId: string
    message: string
    lastBody: PendingOutcomeItem['body']
  } | null>(null)
  /** Orders this agent must not auto-promote/prefetch until resolved (retry/skip). */
  const rejectBlockRef = useRef(new Set<string>())
  const { openBugReport } = useBugReport()
  const [idle, setIdle] = useState<QueueIdle | null>(null)
  /** Re-arms the idle retry after every attempt (a failed /next must not stop the loop). */
  const [retryTick, setRetryTick] = useState(0)
  const [claimLoadError, setClaimLoadError] = useState<ClaimLoadErrorKind | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [confirmThenSave, setConfirmThenSave] = useState(false)
  /** Motifs d’annulation ouverts sous la grille (puces inline). */
  const [chipPanel, setChipPanel] = useState<ChipPanel>('none')
  /** Menu déroulant des échéances de rappel (ancré au bouton Rappeler). */
  const [recallMenuOpen, setRecallMenuOpen] = useState(false)
  const [statusMenuOpen, setStatusMenuOpen] = useState(false)
  const [recallCustom, setRecallCustom] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  /** Panneau décision en feuille basse (mobile / tablette). */
  const [mobileSheet, setMobileSheet] = useState(false)
  /** Historique (appels + commandes passées) visible d’emblée. */
  const [historyOpen, setHistoryOpen] = useState(true)
  const [internalNoteOpen, setInternalNoteOpen] = useState(false)
  const [deliveryNoteFocus, setDeliveryNoteFocus] = useState(false)
  /** Édition inline de l’adresse (clic sur le bloc client). */
  const [addressEditing, setAddressEditing] = useState(false)
  const [addressForm, setAddressForm] = useState({ gov: '', city: '', address: '' })
  /** Line whose −/+ was revealed by « Modifier la quantité » (`orderId:index`); offer lines hide them by default. */
  const [qtyUnlocked, setQtyUnlocked] = useState<string | null>(null)
  /** Ajout de produit inline dans le panier. */
  const [addOpen, setAddOpen] = useState(false)
  const [addQuery, setAddQuery] = useState('')
  const [addResults, setAddResults] = useState<VariantSearchHit[]>([])
  /** Product picked in « Ajouter un produit »: its offers are then shown (no quantity input). */
  const [addPick, setAddPick] = useState<{ hit: VariantSearchHit; offers: VariantOffers | null; loading: boolean } | null>(null)
  const [upsellPreview, setUpsellPreview] = useState<UpsellPreview | null>(null)
  const [upsellSummary, setUpsellSummary] = useState<UpsellSummary | null>(null)
  const [offersOpen, setOffersOpen] = useState(false)
  const [offers, setOffers] = useState<UpsellOffer[]>([])
  const [offersLoading, setOffersLoading] = useState(false)
  const [endSummary, setEndSummary] = useState<SessionEndSummary | null>(null)
  const [customCallback, setCustomCallback] = useState('')
  const undoToastId = useRef<string | null>(null)
  const tenantSettings: TenantConfirmationSettings | null = confSettingsQ.data ?? null
  const { access: myAccess } = useMyAccess(token)
  /** « Modifier la quantité librement » (owner / admin by default): keeps the −/+ on lines. Agents pick offers. */
  const canEditQuantity = Boolean(myAccess && (myAccess.isAdmin || myAccess.permissions.includes(EDIT_QUANTITY_PERMISSION)))
  const lineOffers = useVariantOffers(
    token,
    (order?.lines ?? []).map((l) => l.variantId ?? '').filter(Boolean),
  )
  const governorates = sourcesQ.data?.governorates ?? []
  const [soundOn, setSoundOn] = useState(() => {
    try {
      return localStorage.getItem(SOUND_KEY) !== '0'
    } catch {
      return true
    }
  })
  const [arriveFlash, setArriveFlash] = useState(false)
  const [okFlash, setOkFlash] = useState(false)
  const okFlashTimer = useRef<number | null>(null)
  const motionEnabled = useMotionEnabled()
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
  /** Delivery fee being edited (pencil on the Livraison line); null = not editing. */
  const [feeEdit, setFeeEdit] = useState<string | null>(null)
  const currentOrderId = order?.id
  useEffect(() => {
    setFeeEdit(null)
  }, [currentOrderId])
  const [includeRelated, setIncludeRelated] = useState(false)
  const [deliveryNote, setDeliveryNote] = useState('')
  const [internalNote, setInternalNote] = useState('')
  const [shipperDivisions, setShipperDivisions] = useState<{
    level1: Array<{ id: number; name: string }>
    level2: Array<{ id: number; name: string; parent_id: number | null }>
  } | null>(null)

  useEffect(() => {
    orderRef.current = order
  }, [order])

  useEffect(() => {
    prefetchRef.current = prefetch
  }, [prefetch])

  useEffect(() => {
    if (!order) {
      setDeliveryNote('')
      setInternalNote('')
      return
    }
    setDeliveryNote(order.deliveryNote?.trim() || order.shippingNotes?.trim() || '')
    setInternalNote(order.internalNote?.trim() || '')
  }, [order])

  useEffect(() => {
    if (!token || !order?.lines?.length) {
      setStockPreview(null)
      return
    }
    const bundled = prefetchBundleRef.current
    if (bundled?.orderId === order.id && justPromotedIdRef.current === order.id) {
      justPromotedIdRef.current = null
      setStockPreview(bundled.stock)
      prefetchBundleRef.current = null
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

  /** While on N, preload stock + upsell for reserved N+1. */
  useEffect(() => {
    if (!token || !prefetch?.lines?.length) return
    let cancelled = false
    const card = prefetch
    void Promise.all([
      previewOrderStock(
        token,
        card.lines.map((l) => ({
          title: l.title,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          variantId: l.variantId,
          mappingStatus: l.mappingStatus,
        })),
        { shippingGov: card.shippingGov ?? null },
      ).catch(() => null),
      fetchUpsellPreview(token, card.id).catch(() => null),
    ]).then(([stock, upsell]) => {
      if (cancelled || prefetchRef.current?.id !== card.id) return
      prefetchBundleRef.current = { orderId: card.id, stock, upsell }
    })
    return () => {
      cancelled = true
    }
  }, [token, prefetch?.id, prefetch?.lines, prefetch?.subtotal])

  useEffect(() => {
    stateRef.current = state
  }, [state])

  const applySession = useCallback(
    (s: ConfirmationSessionState) => {
      setState(s)
      if (queryScope) setSessionCache(queryScope, s)
    },
    [queryScope, setSessionCache],
  )

  const refreshSession = useCallback(async () => {
    if (!token) return null
    const s = await fetchConfirmationSession(token)
    applySession(s)
    return s
  }, [token, applySession])

  // SWR: hydrate from TanStack cache / refetch without blanking the page.
  useEffect(() => {
    if (!sessionQ.data) return
    setState(sessionQ.data)
    if (loading) setLoading(false)
  }, [sessionQ.data, loading])

  const announceArrival = useCallback(
    (card: ConfirmationOrderCard) => {
      setOrder(card)
      setArriveFlash(true)
      window.setTimeout(() => setArriveFlash(false), 1600)
      if (soundOn) playNewOrderChime()
      document.title = t('confirmationQueue.newOrderTitle')
      window.setTimeout(() => {
        document.title = baseTitleRef.current
      }, 8000)
    },
    [soundOn, t],
  )

  const applyNextPayload = useCallback(
    (res: ConfirmationNextResponse, opts?: { announce?: boolean; keepOrderIfMissing?: boolean }) => {
      setIdle(idleFrom(res))
      const blocked = rejectBlockRef.current
      const nextPrefetch =
        res.prefetch && !res.empty && !blocked.has(res.prefetch.id) ? res.prefetch : null
      setPrefetch(nextPrefetch)
      if (!res.empty && res.order) {
        if (blocked.has(res.order.id)) {
          // Keep current card when server tries to re-serve a rejected order.
          if (!orderRef.current) setOrder(null)
          return
        }
        const st = res.order.status
        if (st !== 'PENDING' && st !== 'POSTPONED') {
          setOrder(null)
          setPrefetch(null)
          return
        }
        if (opts?.announce && !orderRef.current) announceArrival(res.order)
        else setOrder(res.order)
      } else if (!opts?.keepOrderIfMissing) {
        setOrder(null)
      }
    },
    [announceArrival],
  )

  const loadNext = useCallback(
    async (opts?: { announce?: boolean; refreshSession?: boolean }) => {
      if (!token) return
      try {
        const res = await fetchConfirmationNext(token)
        applyNextPayload(res, { announce: opts?.announce })
      } catch (err) {
        const msg = err instanceof Error ? err.message : ''
        if (/sortie de file|plus confirmable|déjà en /i.test(msg)) {
          setOrder(null)
          setPrefetch(null)
        } else {
          throw err
        }
      }
      if (opts?.refreshSession !== false) {
        // Soft: don't block; session counters are bumped locally on outcome.
        void refreshSession()
      }
    },
    [token, refreshSession, applyNextPayload],
  )

  /** After optimistic promote: refill N+1 without touching the current card. */
  const refillPrefetch = useCallback(async () => {
    if (!token) return
    try {
      const res = await fetchConfirmationNext(token)
      setIdle(idleFrom(res))
      const nextPrefetch =
        res.prefetch && !res.empty && !rejectBlockRef.current.has(res.prefetch.id)
          ? res.prefetch
          : null
      setPrefetch(nextPrefetch)
      // If server current drifted from UI, heal — unless that order is blocked after a reject.
      if (!res.empty && res.order && orderRef.current && res.order.id !== orderRef.current.id) {
        if (!rejectBlockRef.current.has(res.order.id)) setOrder(res.order)
      }
    } catch {
      /* non-fatal */
    }
  }, [token])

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
    try {
      await loadNext({ announce: true })
      setClaimLoadError(null)
    } catch (err) {
      setClaimLoadError(classifyClaimLoadError(err))
    }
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
        setClaimLoadError(null)
        setLoading(false)
        if (s?.state === 'ACTIVE') {
          try {
            const res = await fetchConfirmationNext(token)
            if (!cancelled) applyNextPayload(res)
          } catch (err) {
            if (cancelled) return
            const kind = classifyClaimLoadError(err)
            setClaimLoadError(kind)
            setError(
              kind === 'network'
                ? t('confirmationQueue.retryFailed')
                : t('confirmationQueue.claimError'),
            )
          }
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          const kind = classifyClaimLoadError(err)
          setClaimLoadError(kind)
          setError(
            kind === 'network'
              ? t('confirmationQueue.retryFailed')
              : t('confirmationQueue.claimError'),
          )
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [token, refreshSession, applyNextPayload, t])

  /** Bannière réseau : réessaie jusqu’à ce que l’API réponde, puis disparaît. */
  useEffect(() => {
    if (!token || claimLoadError !== 'network') return
    let cancelled = false
    const tick = () => {
      void Promise.all([
        fetchConfirmationSession(token),
        sourcesQ.refetch(),
        confSettingsQ.refetch(),
      ])
        .then(async ([s]) => {
          if (cancelled) return
          applySession(s)
          setError(null)
          setClaimLoadError(null)
          if (s.state === 'ACTIVE' && !orderRef.current) {
            try {
              const res = await fetchConfirmationNext(token)
              if (!cancelled) applyNextPayload(res, { announce: true })
            } catch (err) {
              if (cancelled) return
              const kind = classifyClaimLoadError(err)
              setClaimLoadError(kind)
              setError(
                kind === 'network'
                  ? t('confirmationQueue.retryFailed')
                  : t('confirmationQueue.claimError'),
              )
            }
          }
        })
        .catch(() => undefined)
    }
    const id = window.setInterval(tick, 30_000)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [token, error, claimLoadError, applySession, applyNextPayload, sourcesQ, confSettingsQ, t])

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

  // Multi-tab presence: only the last tab releases locks on close/refresh.
  useEffect(() => {
    if (!token || state?.state !== 'ACTIVE') return
    const stopPresence = startConfirmationTabPresence()
    const onHide = () => {
      beaconReleaseLocks(token)
    }
    window.addEventListener('pagehide', onHide)
    window.addEventListener('beforeunload', onHide)
    return () => {
      stopPresence()
      window.removeEventListener('pagehide', onHide)
      window.removeEventListener('beforeunload', onHide)
    }
  }, [token, state?.state])

  useConfirmationSse(token, queryScope, {
    enabled: state?.state === 'ACTIVE',
    onAvailable: () => {
      void onQueueSignal()
    },
    pollMs: 30_000,
  })

  // Filet de sécurité : un verrou expiré ou une règle de dispatch ne déclenche pas toujours de
  // signal SSE — tant que des commandes attendent, on redemande /next (limite horaire : à l’heure dite).
  const idleWaiting = state?.stats?.waiting ?? 0
  useEffect(() => {
    if (!token || state?.state !== 'ACTIVE' || state.session?.pausedAt || order) return
    let delay: number | null = null
    if (idle?.reason === 'max_per_hour') {
      if (idle.retryAt) delay = Math.max(5_000, new Date(idle.retryAt).getTime() - Date.now() + 1_000)
    } else if (idle?.reason === 'held' || idleWaiting > 0 || claimLoadError) {
      delay = IDLE_RETRY_MS
    }
    if (delay == null) return
    const id = window.setTimeout(() => {
      void loadNext({ announce: true })
        .then(() => {
          setClaimLoadError(null)
          setError(null)
        })
        .catch((err) => {
          const kind = classifyClaimLoadError(err)
          setClaimLoadError(kind)
          setError(
            kind === 'network'
              ? t('confirmationQueue.retryFailed')
              : t('confirmationQueue.claimError'),
          )
        })
        .finally(() => setRetryTick((n) => n + 1))
    }, delay)
    return () => window.clearTimeout(id)
  }, [token, state?.state, state?.session?.pausedAt, order, idle, idleWaiting, claimLoadError, retryTick, loadNext, t])

  useEffect(() => {
    return () => {
      document.title = baseTitleRef.current
    }
  }, [])

  useEffect(() => {
    return () => {
      if (undoToastId.current) toast.dismiss(undoToastId.current)
    }
  }, [])

  async function run(op: () => Promise<unknown>) {
    if (!token) return
    setBusy(true)
    setError(null)
    try {
      await op()
    } catch (err) {
      let msg = err instanceof Error ? err.message : t('common.error')
      // Jamais d’enums bruts (POSTPONED → UNREACHABLE, etc.)
      if (
        /Transition invalide|→\s*[A-Z_]+|[A-Z_]{3,}\s*→|OrderStatus/i.test(msg) ||
        (err instanceof ApiError && err.status >= 500)
      ) {
        msg = t('confirmationQueue.saveOutcomeFailed')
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
    if (undoToastId.current) toast.dismiss(undoToastId.current)
    undoToastId.current = null
    const remainingMs = new Date(expiresAtIso).getTime() - Date.now()
    if (remainingMs <= 0) return
    undoToastId.current = toast.success(t('confirmationQueue.savedToast', { label }), {
      durationMs: remainingMs,
      action: { label: t('confirmationQueue.undo'), onClick: () => void onUndo(attemptId) },
    })
  }

  async function onStart() {
    await run(async () => {
      const s = await startConfirmationSession(token!)
      applySession(s)
      await loadNext()
    })
  }

  const flushOutcomeRetries = useCallback(async () => {
    if (!token || outcomeRetryFlushing.current) return
    outcomeRetryFlushing.current = true
    try {
      while (outcomeRetryRef.current.length > 0) {
        const item = outcomeRetryRef.current[0]!
        try {
          const res = await submitConfirmationOutcome(token, item.body)
          outcomeRetryRef.current.shift()
          writePendingOutcomes(outcomeRetryRef.current)
          setPendingSyncCount(outcomeRetryRef.current.length)
          rejectBlockRef.current.delete(item.orderId)
          if (res.undo) {
            scheduleUndo(res.undo.attemptId, t('confirmationQueue.saved'), res.undo.expiresAt)
          }
          if (res.order) applyNextPayload(res)
          else await loadNext({ refreshSession: false })
        } catch (err) {
          const network =
            err instanceof ApiError
              ? isUnreachableStatus(err.status) || err.status === NETWORK_ERROR_STATUS
              : /Failed to fetch|NETWORK|Proxy Vite|timeout|AbortError/i.test(
                  err instanceof Error ? err.message : '',
                )
          if (!network) {
            outcomeRetryRef.current.shift()
            writePendingOutcomes(outcomeRetryRef.current)
            setPendingSyncCount(outcomeRetryRef.current.length)
            rejectBlockRef.current.add(item.orderId)
            const msg = apiMessageText(
              err instanceof ApiError ? (err.body as ApiMessageSource | null) : null,
              getAppLocale(),
              t,
              err instanceof Error ? err.message : t('confirmationQueue.saveOutcomeFailed'),
            )
            setOutcomeReject({ orderId: item.orderId, message: msg, lastBody: item.body })
            break
          }
          toast.error(t('confirmationQueue.outcomeNotSaved'), {
            action: {
              label: t('confirmationQueue.retry'),
              onClick: () => void flushOutcomeRetries(),
            },
          })
          break
        }
      }
    } finally {
      outcomeRetryFlushing.current = false
    }
  }, [token, t, loadNext, applyNextPayload])

  async function onOutcome(
    outcome: CallOutcome,
    extra?: {
      reason?: string
      recallPreset?: RecallPreset
      callbackAt?: string
      confirmStatus?: ConfirmStatusTarget
    },
  ) {
    if (!token || !order) return
    const current = order
    if (outcomeInflightRef.current.has(current.id)) return
    outcomeInflightRef.current.add(current.id)

    const nextCard = prefetchRef.current
    const bundled = prefetchBundleRef.current
    const orderIds =
      includeRelated
        ? [current.id, ...(current.relatedOrders ?? []).map((r) => r.id)]
        : undefined
    const clientMutationId = newOutcomeMutationId()
    const body = {
      outcome,
      reason: extra?.reason,
      recallPreset: extra?.recallPreset,
      callbackAt: extra?.callbackAt,
      confirmStatus: extra?.confirmStatus,
      orderIds,
      skipNext: true as const,
      clientMutationId,
      expectedUpdatedAt: current.updatedAt,
    }

    // Optimistic promote only after we start the request; network failures keep a
    // pending sync item — validation rejections never enter that queue.
    setOutcomeReject(null)
    setIncludeRelated(false)
    setChipPanel('none')
    setRecallMenuOpen(false)
    setStatusMenuOpen(false)
    setRecallCustom(false)
    setMobileSheet(false)
    setConfirmThenSave(false)
    setEditOpen(false)
    setError(null)

    const promoteOptimistic = () => {
      setOkFlash(true)
      if (okFlashTimer.current) window.clearTimeout(okFlashTimer.current)
      okFlashTimer.current = window.setTimeout(() => setOkFlash(false), 900)
      if (nextCard && !rejectBlockRef.current.has(nextCard.id)) {
        justPromotedIdRef.current = nextCard.id
        if (bundled?.orderId === nextCard.id && bundled.upsell) {
          setUpsellPreview(bundled.upsell)
        } else {
          setUpsellPreview(null)
        }
        setPrefetch(null)
        setOrder(nextCard)
      } else {
        setPrefetch(null)
        setOrder(null)
      }
    }

    promoteOptimistic()

    const confirmedBump =
      outcome === 'confirmed' &&
      (!extra?.confirmStatus || extra.confirmStatus === 'CONFIRMED')
    const bumpStats = (dir: 1 | -1) => {
      setState((prev) => {
        if (!prev?.session || !prev.stats) return prev
        const nextState = {
          ...prev,
          session: {
            ...prev.session,
            processedCount: Math.max(0, prev.session.processedCount + dir),
            confirmedCount: Math.max(
              0,
              prev.session.confirmedCount + (confirmedBump ? dir : 0),
            ),
          },
          stats: {
            ...prev.stats,
            processedToday: Math.max(0, (prev.stats.processedToday ?? 0) + dir),
            confirmedToday: Math.max(
              0,
              prev.stats.confirmedToday + (confirmedBump ? dir : 0),
            ),
            processedInSession: Math.max(0, prev.stats.processedInSession + dir),
            confirmedInSession: Math.max(
              0,
              prev.stats.confirmedInSession + (confirmedBump ? dir : 0),
            ),
            waiting: Math.max(0, (prev.stats.waiting ?? 0) - dir),
          },
        }
        if (queryScope) setSessionCache(queryScope, nextState)
        return nextState
      })
    }
    bumpStats(1)

    // Background save — ack clears pending; server cards win when present.
    void (async () => {
      try {
        const res = await submitConfirmationOutcome(token, body)
        rejectBlockRef.current.delete(current.id)
        outcomeRetryRef.current = outcomeRetryRef.current.filter(
          (p) => p.clientMutationId !== clientMutationId && p.orderId !== current.id,
        )
        writePendingOutcomes(outcomeRetryRef.current)
        setPendingSyncCount(outcomeRetryRef.current.length)
        setOutcomeReject(null)
        if (res.undo) {
          const confirmKey = extra?.confirmStatus
            ? CONFIRM_STATUS_OPTIONS.find((o) => o.id === extra.confirmStatus)?.label
            : undefined
          const outcomeKey = confirmKey ?? OUTCOME_LABEL_KEYS[outcome]
          scheduleUndo(
            res.undo.attemptId,
            outcomeKey ? t(outcomeKey) : outcome,
            res.undo.expiresAt,
          )
        }
        if (res.order) {
          if (rejectBlockRef.current.has(res.order.id)) {
            // Never re-serve a rejected order via prefetch/next until resolved.
            setOrder(current)
            setPrefetch(null)
          } else {
            applyNextPayload(res)
            void refillPrefetch()
          }
        } else if (!nextCard) {
          await loadNext({ refreshSession: false })
        } else {
          void refillPrefetch()
        }
      } catch (err) {
        bumpStats(-1)
        justPromotedIdRef.current = null
        setOrder(current)
        setPrefetch(nextCard && !rejectBlockRef.current.has(nextCard.id) ? nextCard : null)
        if (bundled?.orderId === current.id) {
          setStockPreview(bundled.stock)
          setUpsellPreview(bundled.upsell)
        }

        const network =
          err instanceof ApiError
            ? isUnreachableStatus(err.status) || err.status === NETWORK_ERROR_STATUS
            : /Failed to fetch|NETWORK|Proxy Vite|timeout|AbortError/i.test(
                err instanceof Error ? err.message : '',
              )

        if (network) {
          // Persist for offline retry — badge only for network failures.
          const pendingItem: PendingOutcomeItem = {
            id: `${current.id}-${clientMutationId}`,
            clientMutationId,
            orderId: current.id,
            body,
            savedAt: new Date().toISOString(),
          }
          outcomeRetryRef.current = [
            ...outcomeRetryRef.current.filter((p) => p.orderId !== current.id),
            pendingItem,
          ]
          writePendingOutcomes(outcomeRetryRef.current)
          setPendingSyncCount(outcomeRetryRef.current.length)
          toast.error(t('confirmationQueue.outcomeNotSaved'), {
            action: {
              label: t('confirmationQueue.retry'),
              onClick: () => void flushOutcomeRetries(),
            },
          })
        } else {
          // Validation / business rejection — never queue; block on this card.
          outcomeRetryRef.current = outcomeRetryRef.current.filter(
            (p) => p.orderId !== current.id && p.clientMutationId !== clientMutationId,
          )
          writePendingOutcomes(outcomeRetryRef.current)
          setPendingSyncCount(outcomeRetryRef.current.length)
          rejectBlockRef.current.add(current.id)
          const msg = apiMessageText(
            err instanceof ApiError ? (err.body as ApiMessageSource | null) : null,
            getAppLocale(),
            t,
            err instanceof Error ? err.message : t('confirmationQueue.saveOutcomeFailed'),
          )
          setOutcomeReject({ orderId: current.id, message: msg, lastBody: body })
          setPrefetch((p) => (p && rejectBlockRef.current.has(p.id) ? null : p))
        }
      } finally {
        outcomeInflightRef.current.delete(current.id)
      }
    })()
  }

  async function onSkip() {
    await run(async () => {
      if (order) rejectBlockRef.current.delete(order.id)
      setOutcomeReject(null)
      const res = await skipConfirmationOrder(token!)
      applyNextPayload(res)
      void refreshSession()
    })
  }

  async function onUndo(attemptId: string) {
    if (!token) return
    undoToastId.current = null
    await run(async () => {
      const res = await undoConfirmationAttempt(token, attemptId)
      setOrder(res.order)
      await refreshSession()
    })
  }

  /** Puce de rappel : un clic planifie (« Personnalisé » ouvre la saisie). */
  function fireRecallChip(chip: (typeof RECALL_CHIPS)[number]) {
    if (chip.kind === 'custom') {
      setRecallMenuOpen(false)
      setChipPanel('none')
      setRecallCustom(true)
      return
    }
    if (chip.preset) void onOutcome('recall', { recallPreset: chip.preset })
  }

  async function onSaveCustomer(thenConfirm?: boolean) {
    if (!token || !order) return
    await run(async () => {
      let lines: unknown = undefined
      if (canEditQuantity && editForm.linesJson.trim()) {
        try {
          lines = JSON.parse(editForm.linesJson) as unknown
        } catch {
          throw new Error(t('confirmationQueue.invalidLinesJson'))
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
    setStatusMenuOpen(false)
  }

  function copyPhone() {
    if (!order) return
    void navigator.clipboard.writeText(order.phoneE164 || order.phone)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }

  /** PATCH partiel de la commande en cours (édition inline de la colonne
   * commande) ; la carte renvoyée par le serveur fait foi pour les totaux. */
  async function patchCurrent(patch: Record<string, unknown>) {
    if (!token || !order) return
    await run(async () => {
      const res = await patchConfirmationOrder(token, order.id, patch)
      if (res.order) setOrder(res.order)
    })
  }

  /** Delivery fee set by the agent (any amount ≥ 0): the server recomputes the total and logs history. */
  async function saveFee() {
    if (feeEdit === null) return
    const value = Number(feeEdit.replace(',', '.'))
    if (!Number.isFinite(value) || value < 0) return
    setFeeEdit(null)
    await patchCurrent({ shippingFee: Math.round(value * 1000) / 1000 })
  }

  /** Optimistic card: lines at the same % per unit, so the COD total moves immediately (the server card then wins). */
  function withDiscountTotals(prev: ConfirmationOrderCard, next: ConfirmationOrderCard['lines']): ConfirmationOrderCard {
    const lines = next.map((l) => {
      const pct = l.discountPct ?? 0
      return {
        ...l,
        lineTotal: l.quantity * l.unitPrice,
        discountPct: pct,
        discountAmount: lineDiscountAmount(l, pct),
      }
    })
    const sum = (rows: ConfirmationOrderCard['lines'], f: (l: ConfirmationOrderCard['lines'][number]) => number) =>
      rows.reduce((s, l) => s + f(l), 0)
    const subtotal = sum(lines, (l) => l.lineTotal)
    const delta =
      subtotal - prev.subtotal - (sum(lines, (l) => l.discountAmount ?? 0) - sum(prev.lines, (l) => l.discountAmount ?? 0))
    return { ...prev, lines, subtotal, total: Math.round((prev.total + delta) * 1000) / 1000 }
  }

  function patchLines(next: ConfirmationOrderCard['lines']) {
    if (!token || !order) return
    const prev = order
    const orderId = order.id
    setOrder(withDiscountTotals(prev, next))
    void run(async () => {
      try {
        const res = await patchConfirmationOrder(token, orderId, {
          lines: next.map((l) => ({
            title: l.title,
            variantTitle: l.variantTitle ?? undefined,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            imageUrl: l.imageUrl ?? undefined,
            variantId: l.variantId ?? undefined,
            productId: l.productId ?? undefined,
            mappingStatus: l.mappingStatus ?? undefined,
            channelDiscountPct: typeof l.discountPct === 'number' ? l.discountPct : undefined,
          })),
        })
        if (res.order) setOrder(res.order)
      } catch (err) {
        setOrder(prev)
        throw err
      }
    })
  }

  /** « Remise boutique » retirée sur une ligne : le total à encaisser remonte immédiatement. */
  function removeLineDiscount(index: number) {
    if (!order) return
    patchLines(order.lines.map((l, i) => (i === index ? { ...l, discountPct: 0 } : l)))
  }

  function changeQty(index: number, delta: number) {
    if (!order) return
    patchLines(
      order.lines.map((l, i) =>
        i === index ? { ...l, quantity: Math.max(1, l.quantity + delta) } : l,
      ),
    )
  }

  function removeLine(index: number) {
    if (!token || !order) return
    const prev = order
    setOrder(withDiscountTotals(prev, prev.lines.filter((_, i) => i !== index)))
    void run(async () => {
      try {
        const res = await patchConfirmationOrder(token, prev.id, { removeLine: { lineIndex: index } })
        if (res.order) setOrder(res.order)
      } catch (err) {
        setOrder(prev)
        throw err
      }
    })
  }

  /**
   * Add one more offer of a product already in the cart as a NEW line (3 units + 2 units = 5): the server prices it,
   * reserves its own bag (Pack ×N) and logs « Offre ajoutée ». Totals update right away.
   */
  function addSameOffer(variantId: string, units: number) {
    if (!token || !order) return
    const template = order.lines.find((l) => l.variantId === variantId)
    const spec = lineOffers.offersOf(variantId)?.offers.find((o) => o.units === units)
    if (!template || !spec) return
    const target = computeOffer(template.unitPrice, spec)
    const prev = order
    setOrder(
      withDiscountTotals(prev, [
        ...prev.lines,
        { ...template, quantity: units, discountPct: target.discountPct, unitsPerItem: undefined, channelQuantity: undefined },
      ]),
    )
    void run(async () => {
      try {
        const res = await patchConfirmationOrder(token, prev.id, { addOffer: { variantId, units } })
        if (res.order) setOrder(res.order)
      } catch (err) {
        setOrder(prev)
        throw err
      }
    })
  }

  function closeAdd() {
    setAddOpen(false)
    setAddQuery('')
    setAddResults([])
    setAddPick(null)
  }

  /** « Ajouter un produit »: pick the product, then one of its offers (no quantity input). */
  function pickAddProduct(hit: VariantSearchHit) {
    if (!token) return
    setAddPick({ hit, offers: null, loading: true })
    void fetchVariantOffers(token, [hit.id])
      .then((res) =>
        setAddPick((cur) => (cur && cur.hit.id === hit.id ? { hit, offers: res.items[0] ?? null, loading: false } : cur)),
      )
      .catch(() => setAddPick((cur) => (cur && cur.hit.id === hit.id ? { ...cur, loading: false } : cur)))
  }

  function addWithOffer(hit: VariantSearchHit, units: number) {
    if (!token || !order) return
    const orderId = order.id
    closeAdd()
    setOffersOpen(false)
    void run(async () => {
      const res = await patchConfirmationOrder(token, orderId, { addOffer: { variantId: hit.id, units } })
      if (res.order) setOrder(res.order)
    })
  }

  function addOfferLine(offer: UpsellOffer & { replaceLine?: boolean; sourceVariantId?: string | null; kind?: string }) {
    if (!order || !offer.variant) return
    const priceBefore =
      offer.sourceVariantId != null
        ? order.lines.find((l) => l.variantId === offer.sourceVariantId)?.unitPrice ?? null
        : null
    const hit: VariantSearchHit = {
      id: offer.variant.id,
      title: offer.variant.variantTitle || SHOPIFY_DEFAULT_VARIANT_TITLE,
      sku: null,
      imageUrl: offer.variant.imageUrl,
      price: offer.variant.unitPrice,
      available: 1,
      product: {
        id: offer.variant.productId || offer.variant.id,
        title: offer.label || offer.variant.title,
        imageUrl: offer.variant.imageUrl,
      },
    }
    const replaceIdx =
      offer.replaceLine && offer.sourceVariantId
        ? order.lines.findIndex((l) => l.variantId === offer.sourceVariantId)
        : -1
    if (replaceIdx >= 0 && token) {
      const orderId = order.id
      void run(async () => {
        const res = await patchConfirmationOrder(token, orderId, {
          replaceLine: { lineIndex: replaceIdx, variantId: hit.id },
        })
        if (res.order) setOrder(res.order)
      })
    } else {
      addWithOffer(hit, 1)
    }
    if (token) {
      void recordUpsellOfferEvent(token, {
        orderId: order.id,
        outcome: 'ACCEPTED',
        kind: offer.kind,
        offerId: offer.id.startsWith('auto-') || offer.id.startsWith('fbt:') ? null : offer.id,
        sourceVariantId: offer.sourceVariantId ?? null,
        resultVariantId: offer.variant.id,
        priceBefore,
        priceAfter: offer.variant.unitPrice,
      }).catch(() => undefined)
    }
    setOffersOpen(false)
  }

  /** Recherche produits pour « + Ajouter un produit » (débounce léger). */
  useEffect(() => {
    if (!token || !addOpen || addQuery.trim().length < 2) {
      setAddResults([])
      return
    }
    let cancelled = false
    const id = window.setTimeout(() => {
      void searchVariants(token, addQuery.trim())
        .then((res) => {
          if (!cancelled) setAddResults(res.slice(0, 8))
        })
        .catch(() => {
          if (!cancelled) setAddResults([])
        })
    }, 250)
    return () => {
      cancelled = true
      window.clearTimeout(id)
    }
  }, [token, addOpen, addQuery])

  // Upsell summary is session-scoped — fetch once per active session, not per order.
  useEffect(() => {
    if (!token || state?.state !== 'ACTIVE') return
    let cancelled = false
    void fetchUpsellSummary(token)
      .then((s) => {
        if (!cancelled) setUpsellSummary(s)
      })
      .catch(() => {
        if (!cancelled) setUpsellSummary(null)
      })
    return () => {
      cancelled = true
    }
  }, [token, state?.state])

  useEffect(() => {
    if (!token || !order?.id) {
      setUpsellPreview(null)
      return
    }
    if (justPromotedIdRef.current === order.id && prefetchBundleRef.current?.orderId === order.id) {
      // Preview already applied in onOutcome from prefetch bundle.
      return
    }
    let cancelled = false
    const id = window.setTimeout(() => {
      void fetchUpsellPreview(token, order.id)
        .then((p) => {
          if (!cancelled) setUpsellPreview(p)
        })
        .catch(() => {
          if (!cancelled) setUpsellPreview(null)
        })
    }, 200)
    return () => {
      cancelled = true
      window.clearTimeout(id)
    }
  }, [token, order?.id, order?.lines, order?.subtotal])

  /** Quantity offers above the current ones (« Passer à 3 unités · +12.470 »): the same list the line selectors show. */
  /** Products of the cart that have offers: their « + N unités » buttons sit under the product's last line. */
  const offerProducts = (() => {
    const seen = new Map<string, { variantId: string; title: string; unitPrice: number; lastIndex: number }>()
    ;(order?.lines ?? []).forEach((line, index) => {
      if (!line.variantId || !lineOffers.offersOf(line.variantId)) return
      const cur = seen.get(line.variantId)
      seen.set(line.variantId, {
        variantId: line.variantId,
        title: cur?.title ?? displayLineTitle(line.title, line.variantTitle),
        unitPrice: cur?.unitPrice ?? line.unitPrice,
        lastIndex: index,
      })
    })
    return [...seen.values()]
  })()

  async function openOffers() {
    if (!token || !order) return
    setOffersOpen(true)
    setOffersLoading(true)
    const productIds = [
      ...new Set(
        order.lines
          .map((l) => l.productId)
          .filter((id): id is string => Boolean(id)),
      ),
    ]
    try {
      void markUpsellOfferProposed(token, order.id).catch(() => undefined)
      void recordUpsellOfferEvent(token, {
        orderId: order.id,
        outcome: 'PROPOSED',
        kind: 'COMPLEMENT',
      }).catch(() => undefined)
      const [curated, suggested] = await Promise.all([
        productIds.length ? fetchUpsellOffers(token, productIds) : Promise.resolve([] as UpsellOffer[]),
        fetchUpsellSuggestions(token, order.id).catch(() => ({ items: [] as UpsellSuggestion[] })),
      ])
      const fromSuggestions: UpsellOffer[] = (suggested.items ?? []).map((s) => ({
        id: s.id,
        sourceProductId: '',
        offerVariantId: s.offerVariantId,
        label:
          s.deltaPrice != null && s.deltaPrice > 0
            ? `${s.label ?? ''} (+${s.deltaPrice.toFixed(3)} TND)`
            : s.label,
        kind: s.kind,
        replaceLine: s.replaceLine,
        sourceVariantId: s.sourceVariantId,
        priority: s.priority,
        variant: s.variant
          ? {
              id: s.variant.id,
              title: s.variant.title,
              variantTitle: s.variant.variantTitle ?? null,
              productId: s.variant.productId ?? s.variant.id,
              unitPrice: s.variant.unitPrice,
              imageUrl: s.variant.imageUrl,
            }
          : {
              id: s.offerVariantId,
              title: s.label || s.offerVariantId,
              variantTitle: null,
              productId: s.offerVariantId,
              unitPrice: s.unitPrice ?? 0,
              imageUrl: null,
            },
      }))
      const seen = new Set<string>()
      const merged: UpsellOffer[] = []
      for (const o of [...fromSuggestions, ...curated]) {
        const key = o.offerVariantId || o.id
        if (seen.has(key)) continue
        seen.add(key)
        merged.push(o)
      }
      setOffers(merged)
    } catch {
      setOffers([])
    } finally {
      setOffersLoading(false)
    }
  }

  function startAddressEdit() {
    if (!order) return
    setAddressForm({
      gov: order.shippingGov ?? '',
      city: order.shippingCity ?? '',
      address: order.shippingAddress ?? '',
    })
    setAddressEditing(true)
  }

  function saveAddress() {
    setAddressEditing(false)
    void patchCurrent({
      shippingGov: addressForm.gov,
      shippingCity: addressForm.city,
      shippingAddress: addressForm.address,
    })
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // Échap ferme d’abord les chips / menus, même depuis un champ.
      if (e.key === 'Escape') {
        if (chipPanel !== 'none' || recallMenuOpen || statusMenuOpen) {
          e.preventDefault()
          setChipPanel('none')
          setRecallMenuOpen(false)
          setStatusMenuOpen(false)
          setRecallCustom(false)
        }
        return
      }
      const tag = (e.target as HTMLElement | null)?.tagName
      const inField =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (e.target as HTMLElement)?.isContentEditable
      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        if (inField) return
        e.preventDefault()
        setHelpOpen((v) => !v)
        return
      }
      if (inField || !order || state?.state !== 'ACTIVE' || busy) return

      // Menu ouvert (statut / rappel) ou motifs affichés : 1–7 choisit l’option.
      if (
        /^[1-7]$/.test(e.key) &&
        (chipPanel !== 'none' || recallMenuOpen || statusMenuOpen)
      ) {
        e.preventDefault()
        const n = Number(e.key)
        if (statusMenuOpen) {
          const opt = CONFIRM_STATUS_OPTIONS[n - 1]
          if (opt) void onOutcome('confirmed', { confirmStatus: opt.id })
        } else if (recallMenuOpen) {
          const chip = RECALL_CHIPS[n - 1]
          if (chip) void fireRecallChip(chip)
        } else {
          const chip = CANCEL_CHIPS[n - 1]
          if (chip) void onOutcome(chip.outcome, { reason: chip.reason })
        }
        return
      }

      // Entrée ouvre le menu des statuts quand aucun champ n’a le focus
      // (menu ouvert : Entrée est laissé au menu pour valider l’item focalisé).
      if (e.key === 'Enter') {
        if (statusMenuOpen) return
        e.preventDefault()
        setStatusMenuOpen(true)
        setRecallMenuOpen(false)
        setChipPanel('none')
        setRecallCustom(false)
        return
      }
      const k = e.key.toLowerCase()
      if (k === 'c') {
        e.preventDefault()
        setStatusMenuOpen((v) => !v)
        setRecallMenuOpen(false)
        setChipPanel('none')
        setRecallCustom(false)
      } else if (k === 'r') {
        e.preventDefault()
        setRecallMenuOpen((v) => !v)
        setChipPanel('none')
        setRecallCustom(false)
      } else if (k === 'a') {
        e.preventDefault()
        setChipPanel((v) => (v === 'cancel' ? 'none' : 'cancel'))
      } else if (k === 'h') {
        e.preventDefault()
        void onOutcome('hesitant')
      } else if (k === 'n') {
        e.preventDefault()
        void onOutcome('no_answer')
      } else if (k === 'o') {
        e.preventDefault()
        void onOutcome('busy')
      } else if (k === 'e') {
        e.preventDefault()
        void onOutcome('phone_off')
      } else if (k === 'p') {
        e.preventDefault()
        void onSkip()
      } else if (k === 'm') {
        e.preventDefault()
        openEdit(false)
      } else if (e.code === 'Space') {
        e.preventDefault()
        copyPhone()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order, state?.state, busy, chipPanel, recallMenuOpen, statusMenuOpen])

  if (loading || !state) {
    if (error && !loading) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-3 p-4" style={dtFont}>
          <div className="max-w-lg rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            <p>{error}</p>
            <p className="mt-1 text-[12px] opacity-80">{t('confirmationQueue.reconnecting')}</p>
          </div>
          <Spinner className="text-neutral-400" />
        </div>
      )
    }
    return (
      <div className="h-full p-4 md:p-5" style={dtFont}>
        <ConfirmationQueueSkeleton />
      </div>
    )
  }

  const stats = state.stats
  const nextOpenTime = formatOpeningTime(idle?.nextOpenAt ?? state.callHoursNextOpenAt)
  const closedLabel = nextOpenTime
    ? t('confirmationQueue.closed.backAt', { time: nextOpenTime })
    : t('confirmationQueue.closed.title')
  const active = state.state === 'ACTIVE'
  const paused = state.state === 'PAUSED'

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 bg-surface-1 p-4 md:p-5" style={dtFont}>
      <header
        className={cn(
          'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-4 py-2.5',
          dt.headerLine,
          dt.surface,
        )}
      >
        <div className={cn('truncate text-[15px] font-semibold', dt.primary)}>
          {state.agent.name}
          {user?.membershipRole === 'AGENT' ? (
            <span className={cn('ms-2 text-[12px] font-normal', dt.secondary)}>{t('confirmationQueue.agentBadge')}</span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
          <StatChip
            icon={<Check className="size-3.5 text-emerald-600" />}
            label={
              <>
                <TweenNumber value={stats.confirmedInSession} /> {t('confirmationQueue.stat.confirmed')}
              </>
            }
            title={t('confirmationQueue.stat.confirmedTitle')}
          />
          <StatChip
            icon={<Flame className="size-3.5 text-orange-500" />}
            label={
              <>
                <TweenNumber value={stats.waiting} /> {t('confirmationQueue.stat.remaining')}
              </>
            }
          />
          {pendingSyncCount > 0 ? (
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[12px] font-medium text-amber-900 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200"
              onClick={() => void flushOutcomeRetries()}
            >
              {t('confirmationQueue.pendingSync', { count: pendingSyncCount })}
            </button>
          ) : null}
          <span className="inline-flex items-center gap-2">
            <StatChip
              icon={<Target className="size-3.5 text-blue-600" />}
              label={
                <>
                  <TweenNumber value={stats.processedInSession} /> {t('confirmationQueue.stat.processedGoal')}{' '}
                  {stats.dailyGoal}
                </>
              }
              title={t('confirmationQueue.stat.todayTitle', {
                processed: stats.processedToday ?? 0,
                confirmed: stats.confirmedToday,
              })}
            />
            <span
              className="h-1.5 w-24 overflow-hidden rounded-full bg-neutral-200 dark:bg-white/10"
              role="progressbar"
              aria-valuenow={stats.processedInSession}
              aria-valuemin={0}
              aria-valuemax={stats.dailyGoal || undefined}
            >
              <span
                className="motion-progress-fill block h-full w-full rounded-full bg-emerald-500"
                style={{
                  transform: `scaleX(${Math.min(1, stats.dailyGoal > 0 ? stats.processedInSession / stats.dailyGoal : 0)})`,
                }}
              />
            </span>
          </span>
        </div>

        <div className="ms-auto flex flex-wrap items-center gap-2">
          {upsellSummary ? (
            <Link
              to="/app/orders/mes-points"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200/80 bg-amber-50/80 px-2.5 py-1.5 text-[12px] font-medium text-amber-900 transition-colors hover:bg-amber-100/80 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-100 dark:hover:bg-amber-500/15"
              title={t('upsell.points.myPoints')}
            >
              <Sparkles className="size-3.5 shrink-0" />
              <span>
                {t('upsell.points.myPoints')} :{' '}
                <span className="tabular-nums">
                  {Math.round(upsellSummary.validatedPoints)}
                </span>{' '}
                {t('upsell.points.validatedShort')} ·{' '}
                <span className="tabular-nums">
                  {Math.round(upsellSummary.pendingPoints)}
                </span>{' '}
                {t('upsell.points.pendingShort')}
                {upsellSummary.rank != null ? (
                  <>
                    {' '}
                    · #{upsellSummary.rank}
                    {upsellSummary.totalAgents
                      ? `/${upsellSummary.totalAgents}`
                      : ''}{' '}
                    {t('upsell.points.thisMonth')}
                  </>
                ) : null}
              </span>
            </Link>
          ) : null}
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
              soundOn ? t('confirmationQueue.sound.on') : t('confirmationQueue.sound.off')
            }
          >
            {soundOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
          </button>
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            className="inline-flex size-9 items-center justify-center rounded-lg border border-neutral-200 text-neutral-500 dark:border-white/10"
            title={t('confirmationQueue.shortcutsButton')}
          >
            <HelpCircle className="size-4" />
          </button>
          {state.state === 'NO_SESSION' || state.state === 'ENDED' ? (
            <Button
              type="button"
              disabled={busy || state.callHoursOpen === false}
              title={state.callHoursOpen === false ? closedLabel : undefined}
              onClick={() => void onStart()}
              className="h-9"
            >
              <Play className="size-3.5" />
              {t('confirmationQueue.session.start')}
            </Button>
          ) : (
            <>
              {paused ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || state.callHoursOpen === false}
                  title={state.callHoursOpen === false ? closedLabel : undefined}
                  onClick={() =>
                    void run(async () => {
                      applySession(await resumeConfirmationSession(token!))
                      await loadNext()
                    })
                  }
                >
                  <Play className="size-3.5" />
                  {t('confirmationQueue.resume')}
                </Button>
              ) : (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="outline" disabled={busy}>
                      <Pause className="size-3.5" />
                      {t('confirmationQueue.pause')}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuLabel>{t('confirmationQueue.pauseReason')}</DropdownMenuLabel>
                    {(
                      [
                        ['lunch', 'confirmationQueue.pause.lunch'],
                        ['break', 'confirmationQueue.pause.break'],
                        ['other', 'confirmationQueue.pause.other'],
                      ] as const
                    ).map(([id, label]) => (
                      <DropdownMenuItem
                        key={id}
                        onSelect={() =>
                          void run(async () => {
                            applySession(await pauseConfirmationSession(token!, id))
                            setOrder(null)
                          })
                        }
                      >
                        {t(label)}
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
                    applySession(ended)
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
                {t('confirmationQueue.end')}
              </Button>
            </>
          )}
        </div>
      </header>

      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          <p>{error}</p>
          {claimLoadError === 'network' ? (
            <p className="mt-1 text-[12px] opacity-80">{t('confirmationQueue.reconnecting')}</p>
          ) : null}
        </div>
      ) : null}

      {state.state === 'NO_SESSION' || state.state === 'ENDED' ? (
        <EmptySession
          waiting={stats.waiting}
          onStart={() => void onStart()}
          busy={busy}
          closedLabel={state.callHoursOpen === false ? closedLabel : null}
        />
      ) : paused ? (
        <div className={cn('flex flex-1 flex-col items-center justify-center rounded-xl border', dt.headerLine, dt.surface)}>
          <Pause className="mb-3 size-8 text-neutral-400" />
          <p className={cn('text-[16px] font-semibold', dt.primary)}>{t('confirmationQueue.paused.title')}</p>
          <p className={cn('mt-1 text-[13px]', dt.secondary)}>
            {t('confirmationQueue.paused.waiting', { count: stats.waiting })}
          </p>
        </div>
      ) : !order ? (
        <QueueIdlePanel
          idle={idle}
          waiting={stats.waiting}
          nextCallbackAt={stats.nextCallbackAt}
          hasConnectedStore={stats.hasConnectedStore}
          closedLabel={closedLabel}
          busy={busy}
          claimLoadError={claimLoadError}
          onRetry={() =>
            void run(async () => {
              try {
                await loadNext({ announce: true })
                setClaimLoadError(null)
                setError(null)
              } catch (err) {
                const kind = classifyClaimLoadError(err)
                setClaimLoadError(kind)
                setError(
                  kind === 'network'
                    ? t('confirmationQueue.retryFailed')
                    : t('confirmationQueue.claimError'),
                )
                throw err
              }
            })
          }
        />
      ) : (
        <div className="grid min-h-0 flex-1 gap-3 pb-[76px] lg:grid-cols-[11fr_9fr] lg:pb-0">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.section
              key={order.id}
              initial={motionEnabled ? { opacity: 0, x: 24 } : false}
              animate={{ opacity: 1, x: 0 }}
              exit={
                motionEnabled
                  ? { opacity: 0, x: -24, transition: { duration: 0.22, ease: [0.4, 0, 1, 1] } }
                  : { opacity: 0, transition: { duration: 0 } }
              }
              transition={
                motionEnabled
                  ? { duration: 0.22, ease: [0.2, 0, 0, 1] }
                  : { duration: 0 }
              }
              className={cn(
                'min-h-0 overflow-auto rounded-xl border transition-shadow duration-500',
                dt.headerLine,
                dt.surface,
                arriveFlash && 'ring-2 ring-emerald-400/80 shadow-[0_0_0_4px_rgba(52,211,153,0.15)]',
              )}
            >
            {/* Méta commande : réf · canal · âge · tentatives (une ligne discrète) */}
            <div className="border-b border-neutral-100 px-4 py-2.5 dark:border-white/[0.06]">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
                <span
                  className={cn(
                    'inline-flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-md border border-black/5 p-0.5 dark:border-white/10',
                    order.connection ? appLogoBg(order.connection.provider) : 'bg-neutral-100',
                  )}
                >
                  <img
                    src={appLogoSrc(order.connection?.provider ?? 'custom-api')}
                    alt=""
                    className="size-full object-contain"
                  />
                </span>
                <span className={cn('font-mono text-[14px] font-semibold', dt.primary, dt.nums)}>
                  {formatOrderRef(order.externalNumber, order.id)}
                </span>
                <span
                  className={cn(
                    'rounded px-1.5 py-0.5 text-[11px] font-medium',
                    orderStatusTone(order.status),
                  )}
                >
                  {orderStatusLabel(order.status)}
                </span>
                {order.slaBreach ? (
                  <span className={cn('rounded px-1.5 py-0.5 text-[11px] font-medium', statusTone.red)}>
                    SLA {tenantSettings?.slaHours ?? 24}h
                  </span>
                ) : null}
                <span className={cn('ms-auto', dt.secondary, dt.nums)}>
                  {timeAgo(order.createdAt)} · {order.attemptCount}/{order.maxAttempts ?? 5}{' '}
                  {t('confirmationQueue.meta.noAnswer')}
                  {order.callbackAt
                    ? t('confirmationQueue.meta.callback', {
                        date: formatAppDateTime(order.callbackAt),
                      })
                    : ''}
                </span>
              </div>
            </div>

            {outcomeReject && outcomeReject.orderId === order.id ? (
              <div className="mx-4 mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-[13px] text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
                <p className="font-semibold">{t('confirmationQueue.outcomeRejectedTitle')}</p>
                <p className="mt-1">{outcomeReject.message}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      const body = outcomeReject.lastBody
                      setOutcomeReject(null)
                      void onOutcome(body.outcome, {
                        reason: body.reason,
                        recallPreset: body.recallPreset,
                        callbackAt: body.callbackAt,
                        confirmStatus: body.confirmStatus,
                      })
                    }}
                  >
                    {t('confirmationQueue.outcomeRejectedRetry')}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void onSkip()}
                  >
                    {t('confirmationQueue.outcomeRejectedSkip')}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      openBugReport({
                        prefillsDescription: t('confirmationQueue.outcomeRejectedBugPrefill', {
                          orderRef: formatOrderRef(order.externalNumber, order.id),
                          message: outcomeReject.message,
                        }),
                      })
                    }
                  >
                    {t('confirmationQueue.outcomeRejectedReport')}
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="space-y-3 px-4 py-3">
              {/* Bloc client */}
              <div className="min-w-0">
                {order.boutique ? (
                  <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-medium text-neutral-500">
                    {order.boutique.logo ? (
                      <img
                        src={order.boutique.logo}
                        alt=""
                        className="size-4 rounded-sm object-cover"
                      />
                    ) : null}
                    <span>{order.boutique.name}</span>
                  </div>
                ) : null}
                {order.boutique?.confirmationScript ? (
                  <details className="mb-2 rounded-lg border border-neutral-200 bg-surface-2 px-3 py-2 text-[13px] dark:border-white/10">
                    <summary className="cursor-pointer font-medium text-neutral-600 dark:text-neutral-300">
                      {t('confirmationQueue.storeScript')}
                    </summary>
                    <p className="mt-1.5 whitespace-pre-wrap text-neutral-700 dark:text-neutral-200" dir="auto">
                      {order.boutique.confirmationScript}
                    </p>
                  </details>
                ) : null}
                <p className={cn('text-[20px] font-semibold leading-tight', dt.primary)} dir="auto">
                  {order.customerName}
                </p>
                {addressEditing ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <select
                      value={addressForm.gov}
                      onChange={(e) => setAddressForm((f) => ({ ...f, gov: e.target.value }))}
                      className="h-10 rounded-lg border border-neutral-200 bg-surface-2 px-2 text-[13px] dark:border-white/10"
                      aria-label={t('confirmationQueue.address.gov')}
                    >
                      <option value="">{t('confirmationQueue.address.gov')}</option>
                      {[...new Set([addressForm.gov, ...governorates].filter(Boolean))].map((g) => (
                        <option key={g} value={g}>
                          {govLabel(g)}
                        </option>
                      ))}
                    </select>
                    <input
                      value={addressForm.city}
                      onChange={(e) => setAddressForm((f) => ({ ...f, city: e.target.value }))}
                      placeholder={t('confirmationQueue.address.city')}
                      className="h-10 w-36 rounded-lg border border-neutral-200 px-2.5 text-[13px] outline-none dark:border-white/10 dark:bg-white/[0.04]"
                    />
                    <input
                      value={addressForm.address}
                      onChange={(e) => setAddressForm((f) => ({ ...f, address: e.target.value }))}
                      placeholder={t('confirmationQueue.address.address')}
                      className="h-10 min-w-52 flex-1 rounded-lg border border-neutral-200 px-2.5 text-[13px] outline-none dark:border-white/10 dark:bg-white/[0.04]"
                    />
                    <Button type="button" size="lg" onClick={saveAddress}>
                      {t('common.save')}
                    </Button>
                    <Button
                      type="button"
                      size="lg"
                      variant="secondary"
                      onClick={() => setAddressEditing(false)}
                    >
                      {t('common.cancel')}
                    </Button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={startAddressEdit}
                    title={t('confirmationQueue.address.editHint')}
                    className={cn(
                      'mt-0.5 block max-w-full truncate text-left text-[15px] leading-snug underline-offset-2 hover:underline',
                      dt.meta,
                    )}
                    dir="auto"
                  >
                    {formatAddressLine(
                      order.shippingAddress,
                      govLabel(order.shippingGov),
                      order.shippingCity,
                    )}
                  </button>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {order.history.count > 0 ? (
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full px-2 py-0.5 text-[12px] font-medium',
                        order.history.highRisk
                          ? 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200'
                          : 'bg-neutral-100 text-neutral-700 dark:bg-white/[0.07] dark:text-neutral-200',
                      )}
                    >
                      {t('confirmationQueue.customer.returning', {
                        orders: order.history.count,
                        returns: (order.history.items ?? []).filter((h) => h.status === 'RETURNED').length,
                      })}
                      {order.history.highRisk
                        ? t('confirmationQueue.customer.returnRate', { rate: order.history.returnRate })
                        : ''}
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-neutral-100 px-2 py-0.5 text-[12px] font-medium text-neutral-600 dark:bg-white/[0.07] dark:text-neutral-300">
                      {t('confirmationQueue.customer.new')}
                    </span>
                  )}
                  {(order.probableDuplicate || (order.phoneOrdersIn48h?.count ?? 0) > 1) ? (
                    <span className="inline-flex items-center rounded-full bg-red-600 px-2 py-0.5 text-[12px] font-semibold text-white dark:bg-red-500">
                      {t('orderDrawer.probableDuplicate')}
                    </span>
                  ) : null}
                  {order.externalChangedAt ? (
                    <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[12px] font-medium text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
                      {t('orderDrawer.changedOnShop')}
                    </span>
                  ) : null}
                  {(order.relatedCount ?? 0) > 0 ? (
                    <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-[12px] font-medium', statusTone.amber)}>
                      {t('confirmationQueue.customer.relatedCount', { count: order.relatedCount! + 1 })}
                    </span>
                  ) : null}
                </div>
              </div>

              {(order.phoneOrdersIn48h?.count ?? 0) > 1 || order.probableDuplicate ? (
                <div
                  role="alert"
                  className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[13px] leading-snug text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100"
                >
                  <span className="font-semibold">
                    {(order.phoneOrdersIn48h?.count ?? 0) > 1
                      ? t('confirmationQueue.dup.phone48h', { count: order.phoneOrdersIn48h!.count })
                      : t('confirmationQueue.dup.probable')}
                  </span>
                  <span className="opacity-90">
                    {' '}
                    {t('confirmationQueue.dup.check')}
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

              {(order.relatedOrders?.length ?? 0) > 0 ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 dark:border-amber-900/40 dark:bg-amber-950/20">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                    <span className="font-medium text-amber-900 dark:text-amber-200">
                      {t('confirmationQueue.related.title')}
                    </span>
                    {order.relatedOrders!.map((r) => (
                      <span key={r.id} className="tabular-nums text-amber-900/90 dark:text-amber-100/90">
                        {formatOrderRef(r.externalNumber, r.id)} · {r.total} {r.currency}
                      </span>
                    ))}
                    <label className="ms-auto inline-flex items-center gap-1.5 text-[13px]">
                      <input
                        type="checkbox"
                        checked={includeRelated}
                        onChange={(e) => setIncludeRelated(e.target.checked)}
                        className="size-4 accent-neutral-900"
                      />
                      {t('confirmationQueue.related.applyAll', { count: (order.relatedCount ?? 0) + 1 })}
                    </label>
                  </div>
                </div>
              ) : null}

              {/* Panier */}
              <div>
                <h3 className={cn('mb-1 text-[11px] font-medium uppercase tracking-[0.06em]', dt.secondary)}>
                  {t('orderDrawer.products')}
                </h3>
                <ul className="divide-y divide-neutral-100 dark:divide-white/[0.06]">
                  {(order.lines ?? []).map((line, i) => {
                    const stock = stockPreview?.lines.find((l) => l.index === i)
                    return (
                      <li key={`${line.title}-${i}`} className="flex flex-wrap items-center gap-3 py-2.5">
                        <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-neutral-100 dark:bg-white/10">
                          {line.imageUrl ? (
                            <img src={line.imageUrl} alt="" className="size-full object-cover" />
                          ) : (
                            <span className="text-[12px] font-semibold text-neutral-400">
                              {(line.title || '?').slice(0, 2).toUpperCase()}
                            </span>
                          )}
                        </div>
                        <div className="min-w-[150px] flex-1">
                          <p className={cn('truncate text-[15px] font-medium leading-snug', dt.primary)} dir="auto">
                            {displayLineTitle(line.title, line.variantTitle)}
                            {line.isBundle ? (
                              <span className="ms-1.5 inline-flex rounded-md bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-700 dark:bg-violet-950/40 dark:text-violet-200">
                                {t('packs.badge')}
                              </span>
                            ) : null}
                          </p>
                          {line.unitsPerItem && line.unitsPerItem > 1 ? (
                            <p className="mt-0.5 text-[12px] text-sky-700 dark:text-sky-300">
                              {t('qcand.lineHint', {
                                items: line.channelQuantity ?? Math.round(line.quantity / line.unitsPerItem),
                                variant: line.variantTitle ?? '',
                                units: line.quantity,
                              })}
                            </p>
                          ) : null}
                          {line.isBundle && line.bundleComponents?.length ? (
                            <ul className={cn('mt-1 space-y-0.5 text-[12px]', dt.secondary)}>
                              {line.bundleComponents.map((c) => (
                                <li key={`${c.variantId}-${c.qty}`}>
                                  {c.qty}× {c.title || c.variantId.slice(-6)}
                                </li>
                              ))}
                            </ul>
                          ) : null}
                          <p className={cn('mt-0.5 flex flex-wrap items-center gap-1.5 text-[13px] leading-snug', dt.secondary, dt.nums)}>
                            <span>{money(line.unitPrice, order.currency)}</span>
                            {(line.discountPct ?? 0) > 0 && (canEditQuantity || !lineOffers.offersOf(line.variantId)) ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                                {t('confirmationQueue.line.shopDiscount', { pct: Number((line.discountPct ?? 0).toFixed(2)) })}
                                {canEditQuantity ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    aria-label={t('confirmationQueue.line.shopDiscountRemove')}
                                    title={t('confirmationQueue.line.shopDiscountRemove')}
                                    onClick={() => removeLineDiscount(i)}
                                    className="inline-flex size-4 items-center justify-center rounded hover:bg-emerald-100 disabled:opacity-40 dark:hover:bg-emerald-900/50"
                                  >
                                    <X className="size-3" />
                                  </button>
                                ) : null}
                              </span>
                            ) : null}
                            {stock ? (
                              <span
                                className={cn(
                                  'inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide',
                                  isUnmappedStockLine(stock)
                                    ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200'
                                    : stock.tone === 'red'
                                      ? 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200'
                                      : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200',
                                )}
                                title={
                                  stock && stockPreview?.reservationMode === 'PARCEL_ONLY'
                                    ? undefined // availability only, never the stock numbers (agents don't see them)
                                    : stock
                                    ? [
                                        `${isUnmappedStockLine(stock) ? t('confirmationQueue.stock.unlinked') : stock.label}${stock.available != null ? t('orderDrawer.available', { count: stock.available }) : ''}`,
                                        ...(stock.byWarehouse ?? []).map(
                                          (w) => `${w.warehouseName}: ${w.available}`,
                                        ),
                                      ].join(' · ')
                                    : undefined
                                }
                              >
                                {isUnmappedStockLine(stock)
                                  ? t('confirmationQueue.stock.unlinked')
                                  : stockPreview?.reservationMode === 'PARCEL_ONLY'
                                    ? stock.tone === 'red'
                                      ? t('confirmationQueue.stock.parcelsNone')
                                      : t('confirmationQueue.stock.parcels')
                                    : stock.tone === 'red'
                                      ? t('confirmationQueue.stock.unavailable')
                                      : stock.available != null
                                        ? t('confirmationQueue.stock.available', { count: stock.available })
                                        : t('confirmationQueue.stock.availableNoCount')}
                              </span>
                            ) : null}
                          </p>
                          <LineOfferSelector
                            line={{ quantity: line.quantity, unitPrice: line.unitPrice, discountPct: line.discountPct }}
                            offers={lineOffers.offersOf(line.variantId)}
                            currency={order.currency}
                            t={t}
                            formatMoney={money}
                          />
                          {line.variantId && offerProducts.some((p) => p.lastIndex === i) ? (
                            <OfferAddButtons
                              className="mt-1.5"
                              offers={lineOffers.offersOf(line.variantId)}
                              unitPrice={line.unitPrice}
                              currency={order.currency}
                              disabled={busy}
                              t={t}
                              formatMoney={money}
                              onAdd={(units) => addSameOffer(line.variantId!, units)}
                            />
                          ) : null}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <LineQuantityControls
                            quantity={line.quantity}
                            canEditQuantity={canEditQuantity}
                            offerLine={Boolean(lineOffers.offersOf(line.variantId))}
                            unlocked={qtyUnlocked === `${order.id}:${i}`}
                            onUnlock={() => setQtyUnlocked(`${order.id}:${i}`)}
                            disabled={busy}
                            t={t}
                            numClassName={cn(dt.primary, dt.nums)}
                            onDelta={(delta) => changeQty(i, delta)}
                          />
                          <button
                            type="button"
                            aria-label={t('confirmationQueue.line.remove')}
                            disabled={busy}
                            onClick={() => removeLine(i)}
                            className="inline-flex size-8 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-40 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                        <span className={cn('w-24 shrink-0 text-right text-[15px] font-semibold', dt.nums, dt.primary)}>
                          {(line.discountAmount ?? 0) > 0 ? (
                            <span className={cn('block text-[11px] font-normal line-through', dt.tertiary)}>
                              {money(line.lineTotal, order.currency)}
                            </span>
                          ) : null}
                          {money(line.lineTotal - (line.discountAmount ?? 0), order.currency)}
                        </span>
                      </li>
                    )
                  })}
                </ul>
                {stockPreview?.willAwaitStock ? (
                  <p className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[12px] text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/40 dark:text-amber-100">
                    {t(stockPreview.reservationMode === 'PARCEL_ONLY' ? 'confirmationQueue.willAwaitParcelNote' : 'confirmationQueue.willAwaitNote')}
                  </p>
                ) : null}

                {addOpen ? (
                  <div className="mt-2 rounded-lg border border-neutral-200 p-2 dark:border-white/10">
                    {addPick ? (
                      <div>
                        <p className={cn('mb-1.5 truncate text-[13px] font-medium', dt.primary)} dir="auto">
                          {t('offers.pickFor', {
                            product: `${addPick.hit.product.title}${addPick.hit.title && !isDefaultVariantTitle(addPick.hit.title) ? ` — ${addPick.hit.title}` : ''}`,
                          })}
                        </p>
                        <OfferPickList
                          offers={addPick.offers}
                          loading={addPick.loading}
                          unitPrice={addPick.hit.price ?? 0}
                          currency={order.currency}
                          disabled={busy}
                          t={t}
                          formatMoney={money}
                          onPick={(units) => addWithOffer(addPick.hit, units)}
                        />
                        <button
                          type="button"
                          onClick={() => setAddPick(null)}
                          className="mt-1.5 px-1.5 text-[13px] font-medium text-neutral-500 underline-offset-2 hover:underline"
                        >
                          {t('offers.pickBack')}
                        </button>
                      </div>
                    ) : (
                      <>
                    <input
                      autoFocus
                      value={addQuery}
                      onChange={(e) => setAddQuery(e.target.value)}
                      placeholder={t('confirmationQueue.add.searchPh')}
                      className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-[13px] outline-none dark:border-white/10 dark:bg-white/[0.04]"
                    />
                    {addResults.length > 0 ? (
                      <ul className="mt-1.5 divide-y divide-neutral-100 dark:divide-white/[0.06]">
                        {addResults.map((hit) => (
                          <li key={hit.id}>
                            <button
                              type="button"
                              onClick={() => pickAddProduct(hit)}
                              className="flex w-full items-center gap-2.5 px-1.5 py-2 text-left hover:bg-neutral-50 dark:hover:bg-white/[0.04]"
                            >
                              <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-neutral-100 dark:bg-white/10">
                                {hit.imageUrl || hit.product.imageUrl ? (
                                  <img
                                    src={hit.imageUrl ?? hit.product.imageUrl ?? ''}
                                    alt=""
                                    className="size-full object-cover"
                                  />
                                ) : (
                                  <Package className="size-4 text-neutral-400" />
                                )}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className={cn('block truncate text-[13px] font-medium', dt.primary)} dir="auto">
                                  {hit.product.title}
                                  {hit.title && !isDefaultVariantTitle(hit.title) ? ` — ${hit.title}` : ''}
                                </span>
                                <span className={cn('block text-[12px]', dt.secondary, dt.nums)}>
                                  {hit.sku ? `${hit.sku} · ` : ''}
                                  {hit.isQuantityOffer && hit.offer
                                    ? t('qoffers.offerOf', { n: hit.offer.qty, product: hit.offer.baseProductTitle })
                                    : t('confirmationQueue.add.available', { count: hit.available ?? 0 })}
                                </span>
                              </span>
                              <span className={cn('shrink-0 text-[13px] font-semibold tabular-nums', dt.primary, dt.nums)}>
                                {money(hit.price ?? 0, order.currency)}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : addQuery.trim().length >= 2 ? (
                      <p className={cn('px-1.5 py-2 text-[13px]', dt.secondary)}>{t('confirmationQueue.add.none')}</p>
                    ) : null}
                      </>
                    )}
                    <button
                      type="button"
                      onClick={closeAdd}
                      className="mt-1 px-1.5 text-[13px] font-medium text-neutral-500 underline-offset-2 hover:underline"
                    >
                      {t('common.close')}
                    </button>
                  </div>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setAddOpen(true)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-dashed border-neutral-300 px-3 text-[13px] font-medium text-neutral-600 transition-colors hover:bg-neutral-50 dark:border-white/15 dark:text-neutral-300 dark:hover:bg-white/[0.04]"
                    >
                      <Plus className="size-4" />
                      {t('confirmationQueue.add.button')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void openOffers()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300/80 bg-amber-50/70 px-3 text-[13px] font-medium text-amber-900 transition-colors hover:bg-amber-100/80 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100 dark:hover:bg-amber-500/15"
                    >
                      <Sparkles className="size-4" />
                      {t('confirmationQueue.offers.propose')}
                    </button>
                  </div>
                )}

                <div className="mt-2 space-y-1 border-t border-neutral-100 pt-2 text-[13px] dark:border-white/[0.06]">
                  <div className="flex items-center justify-between">
                    <span className={dt.secondary}>{t('confirmationQueue.totals.subtotal')}</span>
                    <span className={cn('tabular-nums', dt.primary, dt.nums)}>
                      {money(order.subtotal, order.currency)}
                    </span>
                  </div>
                  {(() => {
                    // Channel discount (EasySell / Shopify quantity offers): lines are at the pre-discount unit price, the total is net.
                    const cod = resolveCodTotal({ total: order.total, shippingFee: order.shippingFee })
                    const discount = resolveOrderDiscount({ linesSubtotal: order.subtotal, fee: cod.fee, codTotal: cod.total })
                    return (
                      <>
                        {discount > 0 ? (
                          <div className="flex items-center justify-between">
                            <span className={dt.secondary}>
                              {t('confirmationQueue.totals.discount')}
                              {order.discountLabel ? ` (${order.discountLabel})` : ''}
                            </span>
                            <span className={cn('tabular-nums text-emerald-700 dark:text-emerald-400', dt.nums)}>
                              −{money(discount, order.currency)}
                            </span>
                          </div>
                        ) : null}
                        <div className="flex items-center justify-between">
                          <span className={dt.secondary}>{t('confirmationQueue.totals.delivery')}</span>
                          <span className="flex items-center gap-1.5">
                            {feeEdit !== null ? (
                              <>
                                <input
                                  autoFocus
                                  type="number"
                                  min={0}
                                  step="0.001"
                                  inputMode="decimal"
                                  aria-label={t('confirmationQueue.delivery.feeInput')}
                                  value={feeEdit}
                                  onChange={(e) => setFeeEdit(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') void saveFee()
                                    if (e.key === 'Escape') setFeeEdit(null)
                                  }}
                                  className="h-7 w-24 rounded-md border border-neutral-300 bg-white px-2 text-end text-[13px] tabular-nums outline-none focus:border-neutral-500 dark:border-white/15 dark:bg-[#1c1c1c]"
                                />
                                <button
                                  type="button"
                                  aria-label={t('common.save')}
                                  title={t('common.save')}
                                  disabled={busy}
                                  onClick={() => void saveFee()}
                                  className="inline-flex size-6 items-center justify-center rounded-md text-emerald-700 transition-colors hover:bg-emerald-50 disabled:opacity-40 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                                >
                                  <Check className="size-3.5" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={t('common.cancel')}
                                  title={t('common.cancel')}
                                  onClick={() => setFeeEdit(null)}
                                  className="inline-flex size-6 items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-neutral-100 dark:hover:bg-white/10"
                                >
                                  <X className="size-3.5" />
                                </button>
                              </>
                            ) : (
                              <>
                                {order.source !== 'manual' ? (
                                  <span className="inline-flex items-center rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11px] font-semibold text-neutral-600 dark:bg-white/[0.08] dark:text-neutral-300">
                                    {order.shippingFeeEdited
                                      ? t('confirmationQueue.delivery.badgeEdited')
                                      : integrationLabel(order.source ?? '', t)}
                                  </span>
                                ) : order.shippingFeeEdited ? (
                                  <span className="inline-flex items-center rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11px] font-semibold text-neutral-600 dark:bg-white/[0.08] dark:text-neutral-300">
                                    {t('confirmationQueue.delivery.badgeEdited')}
                                  </span>
                                ) : null}
                                <span className={cn('tabular-nums', dt.primary, dt.nums)}>{money(cod.fee, order.currency)}</span>
                                <button
                                  type="button"
                                  aria-label={t('confirmationQueue.delivery.edit')}
                                  title={t('confirmationQueue.delivery.edit')}
                                  disabled={busy}
                                  onClick={() => setFeeEdit(String(cod.fee))}
                                  className="inline-flex size-6 items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 disabled:opacity-40 dark:hover:bg-white/10"
                                >
                                  <Pencil className="size-3.5" />
                                </button>
                                {cod.fee > 0 ? (
                                  <button
                                    type="button"
                                    aria-label={t('confirmationQueue.delivery.removeFee')}
                                    title={t('confirmationQueue.delivery.removeFee')}
                                    disabled={busy}
                                    onClick={() => void patchCurrent({ shippingFee: 0 })}
                                    className="inline-flex size-6 items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-40 dark:hover:bg-red-950/40"
                                  >
                                    <X className="size-3.5" />
                                  </button>
                                ) : null}
                              </>
                            )}
                          </span>
                        </div>
                      </>
                    )
                  })()}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className={cn('text-[15px] font-semibold', dt.primary)}>
                      {t('confirmationQueue.totals.toCollect')}
                    </span>
                    <span className="flex items-center gap-2">
                      {upsellPreview && upsellPreview.totalPoints > 0 ? (
                        <span
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200"
                          title={t('confirmationQueue.points.pendingTitle')}
                        >
                          {t('confirmationQueue.points.pending', { count: Math.round(upsellPreview.totalPoints) })}
                        </span>
                      ) : null}
                      <span className={cn('text-[20px] font-bold tabular-nums', dt.primary, dt.nums)}>
                        {money(
                          resolveCodTotal({
                            total: order.total,
                            shippingFee: order.shippingFee,
                          }).total,
                          order.currency,
                        )}
                      </span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Livraison : carte claire, grosses cibles, remarques en 1 clic */}
              <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/70 px-3 py-3 dark:border-white/10 dark:bg-white/[0.03]">
                <div className="flex items-center gap-2">
                  <span className="inline-flex size-7 items-center justify-center rounded-lg bg-white text-neutral-500 dark:bg-white/[0.06] dark:text-neutral-300">
                    <Truck className="size-4" />
                  </span>
                  <span className={cn('text-[13px] font-semibold', dt.primary)}>{t('confirmationQueue.totals.delivery')}</span>
                </div>

                <label className="grid gap-1">
                  <span className="flex flex-wrap items-center gap-1.5 text-[12px] font-medium text-neutral-600 dark:text-neutral-300">
                    {t('confirmationQueue.delivery.note')}
                    <span className="inline-flex items-center gap-1 rounded-full bg-neutral-200/70 px-1.5 py-0.5 text-[11px] font-medium text-neutral-600 dark:bg-white/[0.08] dark:text-neutral-300">
                      <Printer className="size-3" />
                      {t('confirmationQueue.delivery.printed')}
                    </span>
                  </span>
                  <textarea
                    value={deliveryNote}
                    onChange={(e) => setDeliveryNote(e.target.value)}
                    onFocus={() => setDeliveryNoteFocus(true)}
                    onBlur={() => {
                      setDeliveryNoteFocus(false)
                      if (!order) return
                      void patchCurrent({ deliveryNote: deliveryNote || null })
                    }}
                    rows={deliveryNoteFocus ? 3 : 1}
                    placeholder={t('orderDrawer.courierNotePh')}
                    className="w-full resize-none rounded-lg border border-neutral-200 bg-white px-2.5 py-2 text-[13px] outline-none focus:border-neutral-400 dark:border-white/10 dark:bg-[#1c1c1c]"
                  />
                </label>

                {internalNoteOpen || internalNote ? (
                  <label className="grid gap-1 rounded-lg border border-amber-200/80 bg-amber-50/60 px-2.5 py-2 dark:border-amber-500/20 dark:bg-amber-500/[0.06]">
                    <span className="flex items-center gap-1.5 text-[12px] font-medium text-amber-800 dark:text-amber-200">
                      <EyeOff className="size-3.5" />
                      {t('orderDrawer.internalNote')}
                    </span>
                    <textarea
                      value={internalNote}
                      onChange={(e) => setInternalNote(e.target.value)}
                      onBlur={() => {
                        if (!order) return
                        void patchCurrent({ internalNote: internalNote || null })
                      }}
                      rows={2}
                      placeholder={t('confirmationQueue.delivery.internalNotePh')}
                      className="w-full resize-none rounded-lg border border-amber-200/80 bg-white px-2.5 py-2 text-[13px] outline-none focus:border-amber-400 dark:border-amber-500/20 dark:bg-[#1c1c1c]"
                    />
                  </label>
                ) : (
                  <button
                    type="button"
                    onClick={() => setInternalNoteOpen(true)}
                    className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-neutral-300 text-[13px] font-medium text-neutral-500 transition-colors hover:bg-white dark:border-white/15 dark:text-neutral-300 dark:hover:bg-white/[0.04]"
                  >
                    <StickyNote className="size-4" />
                    {t('confirmationQueue.delivery.addInternalNote')}
                  </button>
                )}
              </div>

              {/* Historique replié */}
              <div className="rounded-lg border border-neutral-200 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setHistoryOpen((v) => !v)}
                  aria-expanded={historyOpen}
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-left"
                >
                  <ChevronDown
                    className={cn('size-4 shrink-0 text-neutral-400 transition-transform', !historyOpen && '-rotate-90')}
                  />
                  <History className="size-4 shrink-0 text-neutral-400" />
                  <span className={cn('text-[13px] font-semibold', dt.primary)}>{t('orderDrawer.tab.history')}</span>
                  <span className={cn('text-[12px]', dt.secondary, dt.nums)}>
                    {t('confirmationQueue.history.summary', {
                      calls: order.attempts?.length ?? 0,
                      orders: order.history.count,
                    })}
                  </span>
                  {order.history.count > 0 ? (
                    <span
                      className={cn(
                        'ms-auto rounded px-1.5 py-0.5 text-[11px] font-medium',
                        order.history.highRisk ? statusTone.red : dt.count,
                      )}
                    >
                      {t('confirmationQueue.history.returnRate', { rate: order.history.returnRate })}
                    </span>
                  ) : null}
                </button>
                <Collapsible open={historyOpen}>
                  <CollapsibleContent>
                    <div className="grid gap-4 border-t border-neutral-100 px-3 py-3 sm:grid-cols-2 dark:border-white/[0.06]">
                      <div>
                        <h4 className={cn('mb-2 flex items-center gap-1.5 text-[12px] font-semibold', dt.primary)}>
                          <PhoneCall className="size-3.5 text-neutral-400" />
                          {t('confirmationQueue.history.calls')}
                          <span className={cn('rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums', dt.count)}>
                            {order.attempts?.length ?? 0}
                          </span>
                        </h4>
                        {(order.attempts?.length ?? 0) === 0 ? (
                          <div className="flex flex-col items-center gap-1 rounded-lg border border-dashed border-neutral-200 px-3 py-4 text-center dark:border-white/10">
                            <PhoneCall className="size-5 text-neutral-300 dark:text-neutral-500" />
                            <p className={cn('text-[13px] font-medium', dt.primary)}>{t('confirmationQueue.history.noCalls')}</p>
                            <p className={cn('text-[12px]', dt.secondary)}>
                              {t('confirmationQueue.history.noCallsDesc')}
                            </p>
                          </div>
                        ) : (
                          <ul className="max-h-44 space-y-1 overflow-auto pe-1">
                            {order.attempts!.map((a) => {
                              const tone = callOutcomeTone(a.outcome)
                              return (
                                <li key={a.id} className="flex items-start gap-2.5 py-1">
                                  <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', tone)} />
                                  <span className="min-w-0 flex-1">
                                    <span
                                      className={cn(
                                        'inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-semibold',
                                        tone,
                                      )}
                                    >
                                      {OUTCOME_LABEL_KEYS[a.outcome] ? t(OUTCOME_LABEL_KEYS[a.outcome]!) : a.outcome}
                                    </span>
                                    <span className={cn('mt-0.5 block truncate text-[12px] tabular-nums', dt.secondary)}>
                                      {formatHistoryWhen(a.createdAt)}
                                      {a.agentName ? ` · ${a.agentName}` : ''}
                                      {a.callbackAt ? t('confirmationQueue.meta.callback', { date: formatHistoryWhen(a.callbackAt) }) : ''}
                                    </span>
                                  </span>
                                </li>
                              )
                            })}
                          </ul>
                        )}
                      </div>
                      <div>
                        <h4 className={cn('mb-2 flex items-center gap-1.5 text-[12px] font-semibold', dt.primary)}>
                          <ShoppingBag className="size-3.5 text-neutral-400" />
                          {t('confirmationQueue.history.previous')}
                          <span className={cn('rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums', dt.count)}>
                            {order.history.count}
                          </span>
                        </h4>
                        {(order.history.items ?? []).length === 0 ? (
                          <div className="flex flex-col items-center gap-1 rounded-lg border border-dashed border-neutral-200 px-3 py-4 text-center dark:border-white/10">
                            <ShoppingBag className="size-5 text-neutral-300 dark:text-neutral-500" />
                            <p className={cn('text-[13px] font-medium', dt.primary)}>{t('confirmationQueue.history.noPrevious')}</p>
                            <p className={cn('text-[12px]', dt.secondary)}>
                              {t('confirmationQueue.history.firstOrder')}
                            </p>
                          </div>
                        ) : (
                          <ul className="max-h-44 space-y-1 overflow-auto pe-1">
                            {(order.history.items ?? []).map((h) => {
                              const bad = h.status === 'RETURNED' || h.status === 'CANCELLED'
                              return (
                                <li
                                  key={h.id}
                                  className={cn(
                                    'rounded-md px-2 py-1.5',
                                    bad && 'bg-red-50/60 dark:bg-red-950/20',
                                  )}
                                >
                                  <span className="flex items-center gap-2">
                                    <span className={cn('shrink-0 font-mono text-[12px] font-semibold', dt.nums, dt.primary)}>
                                      {formatOrderRef(h.externalNumber, h.id)}
                                    </span>
                                    <span
                                      className={cn(
                                        'inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[11px] font-semibold',
                                        orderStatusTone(h.status),
                                      )}
                                    >
                                      {orderStatusLabel(h.status)}
                                    </span>
                                    <span className={cn('ms-auto shrink-0 text-[12px] font-semibold tabular-nums', dt.primary, dt.nums)}>
                                      {money(h.total, h.currency)}
                                    </span>
                                  </span>
                                  <span className={cn('mt-0.5 block text-[12px] tabular-nums', dt.secondary)}>
                                    {formatHistoryWhen(h.createdAt)}
                                    {h.actorName ? ` · ${h.actorName}` : ''}
                                  </span>
                                </li>
                              )
                            })}
                          </ul>
                        )}
                      </div>
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              </div>
            </div>
            </motion.section>
          </AnimatePresence>

          {/* Panneau décision — colonne droite sticky (desktop) */}
          <aside className={cn('sticky top-0 hidden min-h-0 flex-col rounded-xl border lg:flex', dt.headerLine, dt.surface)}>
            <DecisionPanel
              okFlash={okFlash}
              order={order}
              busy={busy}
              active={active}
              copied={copied}
              willAwaitStock={Boolean(stockPreview?.willAwaitStock)}
              parcelMode={stockPreview?.reservationMode === 'PARCEL_ONLY'}
              chipPanel={chipPanel}
              onChipPanelChange={setChipPanel}
              recallMenuOpen={recallMenuOpen && !mobileSheet}
              onRecallMenuChange={setRecallMenuOpen}
              workHours={
                tenantSettings
                  ? { start: tenantSettings.workdayStart, end: tenantSettings.workdayEnd }
                  : null
              }
              statusMenuOpen={statusMenuOpen}
              onStatusMenuChange={setStatusMenuOpen}
              recallCustom={recallCustom}
              onRecallCustomChange={setRecallCustom}
              customCallback={customCallback}
              onCustomCallbackChange={setCustomCallback}
              onOutcome={(outcome, extra) => void onOutcome(outcome, extra)}
              onRecallChip={fireRecallChip}
              onSkip={() => void onSkip()}
              onEdit={() => openEdit(false)}
              onCopyPhone={copyPhone}
            />
          </aside>

          {/* Barre décision mobile / tablette : 4 issues + Plus */}
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-neutral-200 bg-white/95 px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-2 backdrop-blur dark:border-white/10 dark:bg-[#1c1c1c]/95 lg:hidden">
            <div className="grid grid-cols-[1.3fr_1.15fr_1.2fr_1.05fr_0.72fr] gap-1.5">
              <button
                type="button"
                disabled={busy || !active}
                onClick={() => void onOutcome('confirmed')}
                className={cn(
                  'inline-flex h-12 min-w-0 items-center justify-center gap-1 rounded-lg px-1 text-[13px] font-semibold text-white disabled:opacity-50',
                  stockPreview?.willAwaitStock ? 'bg-amber-600' : 'bg-emerald-600',
                )}
              >
                <CheckCircle2 className="size-4 shrink-0 max-[479px]:hidden" />
                {t('confirmationQueue.confirm')}
              </button>
              <button
                type="button"
                disabled={busy || !active}
                onClick={() => {
                  setChipPanel('none')
                  setRecallCustom(false)
                  setRecallMenuOpen(true)
                  setMobileSheet(true)
                }}
                className="inline-flex h-12 min-w-0 items-center justify-center gap-1 rounded-lg px-1 bg-orange-500 text-[13px] font-medium text-white disabled:opacity-50"
              >
                <PhoneForwarded className="size-4 shrink-0 max-[479px]:hidden" />
                {t('confirmationQueue.outcome.recall')}
              </button>
              <button
                type="button"
                disabled={busy || !active}
                onClick={() => void onOutcome('no_answer')}
                className={cn(btnBase, btnSoft, 'h-12 min-w-0 gap-1 px-1 text-[13px]')}
              >
                <PhoneMissed className="size-4 shrink-0 max-[479px]:hidden" />
                <span className="text-center leading-[1.1]">{t('confirmationQueue.outcome.noAnswer')}</span>
              </button>
              <button
                type="button"
                disabled={busy || !active}
                onClick={() => {
                  setRecallMenuOpen(false)
                  setChipPanel('cancel')
                  setMobileSheet(true)
                }}
                className="inline-flex h-12 min-w-0 items-center justify-center gap-1 rounded-lg px-1 bg-red-600 text-[13px] font-medium text-white disabled:opacity-50"
              >
                <XCircle className="size-4 shrink-0 max-[479px]:hidden" />
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={busy || !active}
                onClick={() => {
                  setRecallMenuOpen(false)
                  setChipPanel('none')
                  setMobileSheet(true)
                }}
                className={cn(btnBase, btnSoft, 'h-12 min-w-0 gap-1 px-1 text-[13px]')}
              >
                <Plus className="size-4 shrink-0" />
                {t('confirmationQueue.more')}
              </button>
            </div>
          </div>

          {/* Feuille basse mobile : le panneau décision complet */}
          <Sheet
            open={mobileSheet}
            onOpenChange={(open) => {
              setMobileSheet(open)
              if (!open) setRecallMenuOpen(false)
            }}
          >
            <SheetContent
              side="bottom"
              className="flex max-h-[88dvh] flex-col gap-0 overflow-hidden rounded-t-2xl bg-surface-2 p-0 lg:hidden dark:text-neutral-100"
            >
              <SheetHeader className="sr-only">
                <SheetTitle>{t('confirmationQueue.sheetTitle')}</SheetTitle>
                <SheetDescription>
                  {formatOrderRef(order.externalNumber, order.id)} · {order.customerName}
                </SheetDescription>
              </SheetHeader>
              <DecisionPanel
                okFlash={okFlash}
                order={order}
                busy={busy}
                active={active}
                copied={copied}
                willAwaitStock={Boolean(stockPreview?.willAwaitStock)}
                parcelMode={stockPreview?.reservationMode === 'PARCEL_ONLY'}
                chipPanel={chipPanel}
                onChipPanelChange={setChipPanel}
                recallMenuOpen={recallMenuOpen && mobileSheet}
                onRecallMenuChange={setRecallMenuOpen}
                workHours={
                  tenantSettings
                    ? { start: tenantSettings.workdayStart, end: tenantSettings.workdayEnd }
                    : null
                }
                statusMenuOpen={statusMenuOpen}
                onStatusMenuChange={setStatusMenuOpen}
                recallCustom={recallCustom}
                onRecallCustomChange={setRecallCustom}
                customCallback={customCallback}
                onCustomCallbackChange={setCustomCallback}
                onOutcome={(outcome, extra) => void onOutcome(outcome, extra)}
                onRecallChip={fireRecallChip}
                onSkip={() => void onSkip()}
                onEdit={() => openEdit(false)}
                onCopyPhone={copyPhone}
              />
            </SheetContent>
          </Sheet>
        </div>
      )}

      <Dialog open={offersOpen} onOpenChange={setOffersOpen}>
        <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-[440px]">
          <DialogHeader className="space-y-1 border-b border-neutral-100 px-5 py-4 dark:border-white/10">
            <DialogTitle className="flex items-center gap-2 text-[16px] font-semibold tracking-[-0.02em]">
              <span className="inline-flex size-8 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--brand-orange)_14%,transparent)] text-[var(--brand-orange)]">
                <Sparkles className="size-4" />
              </span>
              {t('confirmationQueue.offers.propose')}
            </DialogTitle>
            <DialogDescription className="text-[13px] text-neutral-500">
              {t('confirmationQueue.offers.desc')}
            </DialogDescription>
          </DialogHeader>

          <div className="px-5 py-4">
            {offerProducts.length > 0 && order ? (
              <div className="mb-3" data-testid="quantity-upsells">
                <h4 className="mb-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-neutral-500">
                  {t('offers.propose.title')}
                </h4>
                <ul className="space-y-2">
                  {offerProducts.map((p) => (
                    <li key={p.variantId}>
                      <p className="mb-1 truncate text-[13px] font-medium" dir="auto">
                        {p.title}
                      </p>
                      <OfferAddButtons
                        offers={lineOffers.offersOf(p.variantId)}
                        unitPrice={p.unitPrice}
                        currency={order.currency}
                        disabled={busy}
                        t={t}
                        formatMoney={money}
                        onAdd={(units) => {
                          addSameOffer(p.variantId, units)
                          setOffersOpen(false)
                        }}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {offersLoading ? (
              <div className="space-y-2.5" aria-busy="true">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="flex items-center gap-3 rounded-xl border border-neutral-100 p-3 dark:border-white/10"
                  >
                    <div className="size-12 animate-pulse rounded-lg bg-neutral-100 dark:bg-white/10" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="h-3.5 w-2/3 animate-pulse rounded bg-neutral-100 dark:bg-white/10" />
                      <div className="h-3 w-1/3 animate-pulse rounded bg-neutral-50 dark:bg-white/[0.06]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : offers.length === 0 && offerProducts.length > 0 ? null : offers.length === 0 ? (
              <div className="flex flex-col items-center px-2 py-6 text-center">
                <div className="relative mb-4">
                  <div
                    aria-hidden
                    className="absolute inset-0 rounded-full bg-[color-mix(in_srgb,var(--brand-orange)_18%,transparent)] blur-xl"
                  />
                  <div className="relative inline-flex size-16 items-center justify-center rounded-2xl border border-neutral-200/80 bg-gradient-to-b from-white to-neutral-50 shadow-[0_1px_0_rgba(255,255,255,0.8)_inset,0_8px_24px_rgba(0,0,0,0.06)] dark:border-white/10 dark:from-neutral-900 dark:to-neutral-950">
                    <ShoppingBag className="size-7 text-neutral-400 dark:text-neutral-500" />
                  </div>
                </div>
                <p className="text-[15px] font-semibold tracking-[-0.02em] text-neutral-900 dark:text-white">
                  {t('confirmationQueue.offers.emptyTitle')}
                </p>
                <p className="mt-1.5 max-w-[300px] text-[13px] leading-relaxed text-neutral-500">
                  {t('confirmationQueue.offers.emptyDesc')}
                </p>
                <div className="mt-5 flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
                  <Button type="button" asChild className="gap-2">
                    <Link to="/app/settings/confirmation/points" onClick={() => setOffersOpen(false)}>
                      <Settings2 className="size-3.5" />
                      {t('confirmationQueue.offers.configure')}
                    </Link>
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setOffersOpen(false)}>
                    {t('confirmationQueue.offers.later')}
                  </Button>
                </div>
                <p className="mt-4 text-[11px] leading-snug text-neutral-400">
                  {t('confirmationQueue.offers.path')}
                </p>
              </div>
            ) : (
              <ul className="max-h-[min(52vh,360px)] space-y-2 overflow-auto pe-0.5">
                {offers.map((o) => (
                  <li key={o.id}>
                    <button
                      type="button"
                      disabled={!o.variant || busy}
                      onClick={() => addOfferLine(o)}
                      className={cn(
                        'group flex w-full items-center gap-3 rounded-xl border border-neutral-200/90 bg-white p-2.5 text-start',
                        ['shadow-[0_1px_0_rgba(0,0,0,0.02)]', 'transition-[transform,background-color,border-color,box-shadow]', 'duration-150'],
                        'hover:border-neutral-300 hover:bg-neutral-50/80 hover:shadow-sm active:scale-[0.99]',
                        ['disabled:opacity-50', 'disabled:hover:border-neutral-200/90', 'disabled:hover:bg-white', 'disabled:hover:shadow-none', 'disabled:active:scale-100'],
                        'dark:border-white/10 dark:bg-white/[0.02] dark:hover:bg-white/[0.05]',
                      )}
                    >
                      {o.variant?.imageUrl ? (
                        <img
                          src={o.variant.imageUrl}
                          alt=""
                          className="size-12 shrink-0 rounded-lg object-cover ring-1 ring-black/5"
                        />
                      ) : (
                        <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-lg bg-neutral-100 ring-1 ring-black/5 dark:bg-white/10">
                          <Package className="size-5 text-neutral-400" />
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold tracking-[-0.01em] text-neutral-900 dark:text-white">
                          {o.label || o.variant?.title || t('confirmationQueue.offers.fallback')}
                        </span>
                        {o.sourceProductTitle ? (
                          <span className="mt-0.5 block truncate text-[11px] text-neutral-400">
                            {t('confirmationQueue.offers.for', { title: o.sourceProductTitle })}
                          </span>
                        ) : null}
                        {o.variant ? (
                          <span className="mt-0.5 block text-[12px] font-medium tabular-nums text-neutral-600 dark:text-neutral-300">
                            {money(o.variant.unitPrice, order?.currency ?? 'TND')}
                          </span>
                        ) : (
                          <span className="mt-0.5 block text-[12px] text-red-600">
                            {t('confirmationQueue.offers.variantMissing')}
                          </span>
                        )}
                      </span>
                      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 transition-colors group-hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300 dark:group-hover:bg-emerald-900/60">
                        <Plus className="size-4" />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {offers.length > 0 && !offersLoading ? (
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setOffersOpen(false)}>
                {t('common.close')}
              </Button>
            </DialogFooter>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent aria-describedby={undefined} className="max-w-md">
          <div className={cn('p-5', dt.surface)}>
            <DialogTitle className={cn('text-[16px] font-semibold', dt.primary)}>{t('confirmationQueue.help.title')}</DialogTitle>
            <ul className={cn('mt-3 space-y-1.5 text-[13px]', dt.secondary)}>
              <li>
                <kbd className="font-mono">C</kbd> {t('confirmationQueue.help.or')}{' '}
                <kbd className="font-mono">{t('confirmationQueue.help.enterKey')}</kbd> — {t('confirmationQueue.help.confirm')}
              </li>
              <li><kbd className="font-mono">R</kbd> — {t('confirmationQueue.help.recall')}</li>
              <li><kbd className="font-mono">H</kbd> — {t('confirmationQueue.outcome.hesitant')}</li>
              <li><kbd className="font-mono">N</kbd> — {t('confirmationQueue.outcome.noAnswer')}</li>
              <li><kbd className="font-mono">O</kbd> — {t('confirmationQueue.outcome.busy')}</li>
              <li><kbd className="font-mono">E</kbd> — {t('confirmationQueue.outcome.phoneOff')}</li>
              <li><kbd className="font-mono">A</kbd> — {t('confirmationQueue.help.cancel')}</li>
              <li><kbd className="font-mono">P</kbd> — {t('confirmationQueue.skip')}</li>
              <li><kbd className="font-mono">M</kbd> — {t('confirmationQueue.edit.title')}</li>
              <li><kbd className="font-mono">1</kbd>–<kbd className="font-mono">7</kbd> — {t('confirmationQueue.help.pick')}</li>
              <li><kbd className="font-mono">{t('confirmationQueue.help.escKey')}</kbd> — {t('confirmationQueue.help.closeChips')}</li>
              <li><kbd className="font-mono">{t('confirmationQueue.help.spaceKey')}</kbd> — {t('confirmationQueue.help.copyPhone')}</li>
              <li><kbd className="font-mono">?</kbd> — {t('confirmationQueue.help.thisHelp')}</li>
            </ul>
            <Button type="button" className="mt-4" onClick={() => setHelpOpen(false)}>
              {t('common.close')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Sheet
        open={editOpen}
        onOpenChange={(open) => {
          setEditOpen(open)
          if (!open) setConfirmThenSave(false)
        }}
      >
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 overflow-hidden bg-surface-2 p-0 sm:max-w-[440px] dark:text-neutral-100"
        >
          <SheetHeader className="border-b border-neutral-100 pe-12 dark:border-white/10">
            <SheetTitle className="text-[16px]">{t('confirmationQueue.edit.title')}</SheetTitle>
            <SheetDescription className="text-[13px]">
              {order
                ? `${formatOrderRef(order.externalNumber, order.id)} · ${order.customerName}`
                : t('confirmationQueue.edit.desc')}
            </SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            {(
              [
                ['customerName', 'confirmationQueue.edit.name'],
                ['customerPhone', 'confirmationQueue.edit.phone'],
                ['customerPhone2', 'confirmationQueue.edit.phone2'],
                ['shippingAddress', 'confirmationQueue.address.address'],
                ['shippingGov', 'confirmationQueue.address.gov'],
                ['shippingCity', 'confirmationQueue.address.city'],
                ['shippingFee', 'confirmationQueue.edit.deliveryFee'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="grid gap-1 text-[12px] text-neutral-500">
                {t(label)}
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
            {canEditQuantity ? (
              <label className="grid gap-1 text-[12px] text-neutral-500">
                {t('confirmationQueue.edit.linesJson')}
                <textarea
                  value={editForm.linesJson}
                  onChange={(e) => setEditForm((f) => ({ ...f, linesJson: e.target.value }))}
                  rows={6}
                  className="rounded-md border border-neutral-200 px-2 py-1.5 font-mono text-[12px] dark:border-white/10 dark:bg-[#242424]"
                />
              </label>
            ) : null}
          </div>
          <SheetFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setEditOpen(false)
                setConfirmThenSave(false)
              }}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              disabled={busy || !order}
              onClick={() => void onSaveCustomer(confirmThenSave)}
            >
              {confirmThenSave ? t('confirmationQueue.edit.saveConfirm') : t('common.save')}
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
                    <DialogTitle className="text-[18px]">{t('confirmationQueue.endSummary.title')}</DialogTitle>
                    <DialogDescription className="text-[13px] leading-relaxed">
                      {t('confirmationQueue.endSummary.desc', { name: endSummary.agentName })}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div className="grid grid-cols-2 gap-2.5 px-6 py-5">
                <div className="rounded-xl border border-neutral-200 bg-[#fafafa] px-4 py-3 dark:border-white/10 dark:bg-white/[0.04]">
                  <div className="flex items-center gap-1.5 text-[12px] text-neutral-500">
                    <Phone className="size-3.5" />
                    {t('confirmationQueue.endSummary.processed')}
                  </div>
                  <p className={cn('mt-1 text-[28px] font-semibold tracking-tight', dt.primary, dt.nums)}>
                    {endSummary.processed}
                  </p>
                </div>
                <div className="rounded-xl border border-neutral-200 bg-[#fafafa] px-4 py-3 dark:border-white/10 dark:bg-white/[0.04]">
                  <div className="flex items-center gap-1.5 text-[12px] text-neutral-500">
                    <CheckCircle2 className="size-3.5 text-emerald-600" />
                    {t('confirmationQueue.endSummary.confirmed')}
                  </div>
                  <p className={cn('mt-1 text-[28px] font-semibold tracking-tight text-emerald-600', dt.nums)}>
                    {endSummary.confirmed}
                  </p>
                </div>
                <div className="col-span-2 rounded-xl border border-neutral-200 bg-[#fafafa] px-4 py-3 dark:border-white/10 dark:bg-white/[0.04]">
                  <div className="text-[12px] text-neutral-500">{t('confirmationQueue.endSummary.duration')}</div>
                  <p className={cn('mt-1 text-[28px] font-semibold tracking-tight', dt.primary, dt.nums)}>
                    {formatSessionDuration(endSummary.durationMs)}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2 px-6 pb-2 text-[13px] text-neutral-500">
                <ListOrdered className="mt-0.5 size-4 shrink-0" />
                <p className={dt.nums}>
                  {t('confirmationQueue.endSummary.remaining', { count: endSummary.waiting })}
                </p>
              </div>

              <DialogFooter>
                <Button type="button" onClick={() => setEndSummary(null)}>
                  {t('common.close')}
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
  closedLabel,
}: {
  waiting: number
  onStart: () => void
  busy: boolean
  /** Non null = hors horaires d’appel (« … — reprise à 09:00 »). */
  closedLabel: string | null
}) {
  const { t } = useI18n()
  return (
    <div className={cn('flex flex-1 flex-col items-center justify-center rounded-xl border px-6 py-16', dt.headerLine, dt.surface)}>
      {closedLabel ? (
        <Clock className="mb-4 size-10 text-neutral-300 dark:text-neutral-600" />
      ) : (
        <Phone className="mb-4 size-10 text-neutral-300 dark:text-neutral-600" />
      )}
      <p className={cn('text-[18px] font-semibold', dt.primary)}>
        {closedLabel ?? t('confirmationQueue.session.none')}
      </p>
      <p className={cn('mt-1 text-[14px]', dt.secondary, dt.nums)}>
        {t('confirmationQueue.session.waiting', { count: waiting })}
      </p>
      {closedLabel ? null : (
        <Button type="button" className="mt-6 h-11 px-8 text-[15px]" loading={busy} onClick={onStart}>
          <Play className="size-4" />
          {t('confirmationQueue.session.start')}
        </Button>
      )}
    </div>
  )
}

/** Session active sans commande : la raison exacte, jamais « file vide » si des commandes attendent. */
function QueueIdlePanel({
  idle,
  waiting,
  nextCallbackAt,
  hasConnectedStore,
  closedLabel,
  busy,
  claimLoadError,
  onRetry,
}: {
  idle: QueueIdle | null
  waiting: number
  nextCallbackAt: string | null | undefined
  hasConnectedStore: boolean | undefined
  closedLabel: string
  busy: boolean
  claimLoadError: ClaimLoadErrorKind | null
  onRetry: () => void
}) {
  const { t } = useI18n()
  const shell = cn('flex flex-1 flex-col items-center justify-center rounded-xl border px-6', dt.headerLine, dt.surface)
  const desc = cn('mt-1 max-w-md text-center text-[13px]', dt.secondary)
  const retryButton = (
    <Button type="button" variant="outline" className="mt-4" disabled={busy} onClick={onRetry}>
      <RefreshCw className="size-3.5" />
      {t('confirmationQueue.retry')}
    </Button>
  )
  // Pas encore de réponse /next (ou dernier appel en échec) : ne jamais afficher « tenu par l’équipe ».
  // Claim-load message is only in the page error banner (one clear line).
  if (!idle) {
    return (
      <div className={shell}>
        <Spinner className="mb-3 size-8 text-neutral-400" />
        <p className={cn('text-[16px] font-semibold', dt.primary)}>{t('confirmationQueue.searching.title')}</p>
        {claimLoadError ? retryButton : null}
      </div>
    )
  }
  const reason = idle.reason

  if (reason === 'outside_hours') {
    return (
      <div className={shell}>
        <Clock className="mb-3 size-8 text-neutral-400" />
        <p className={cn('text-[16px] font-semibold', dt.primary)}>{closedLabel}</p>
      </div>
    )
  }
  if (reason === 'max_per_hour') {
    const at = formatOpeningTime(idle?.retryAt)
    return (
      <div className={shell}>
        <Clock className="mb-3 size-8 text-amber-500" />
        <p className={cn('text-[16px] font-semibold', dt.primary)}>{t('confirmationQueue.maxPerHour.title')}</p>
        {at ? <p className={cn(desc, dt.nums)}>{t('confirmationQueue.maxPerHour.desc', { time: at })}</p> : null}
      </div>
    )
  }
  if (reason === 'held') {
    const held = idle.heldBy
    const releaseMs = held?.releasesAt ? Math.max(0, new Date(held.releasesAt).getTime() - Date.now()) : null
    const releaseMin =
      releaseMs != null ? Math.max(1, Math.ceil(releaseMs / 60_000)) : null
    return (
      <div className={shell}>
        <Users className="mb-3 size-8 text-amber-500" />
        <p className={cn('text-[16px] font-semibold', dt.primary)}>{t('confirmationQueue.held.title')}</p>
        {held && releaseMin != null ? (
          <p className={cn(desc, dt.nums)}>
            {t('confirmationQueue.held.withAgent', {
              count: held.orderCount,
              agent: held.agentName,
              minutes: releaseMin,
            })}
          </p>
        ) : (
          <p className={cn(desc, dt.nums)}>{t('confirmationQueue.held.desc', { count: waiting })}</p>
        )}
        {retryButton}
      </div>
    )
  }
  const callbackAt = formatCallbackHint(nextCallbackAt)
  return (
    <div className={shell}>
      <Check className="mb-3 size-8 text-emerald-500" />
      <p className={cn('text-[16px] font-semibold', dt.primary)}>{t('confirmationQueue.empty.title')}</p>
      {hasConnectedStore === false ? (
        <p className={desc}>
          {t('confirmationQueue.noStore.desc')}{' '}
          <Link to="/app/settings/canaux" className="underline">
            {t('confirmationQueue.noStore.action')}
          </Link>
        </p>
      ) : (
        <p className={cn(desc, dt.nums)}>
          {callbackAt
            ? t('confirmationQueue.empty.nextCallback', { time: callbackAt })
            : t('confirmationQueue.empty.desc')}
        </p>
      )}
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
  const { t } = useI18n()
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
      {t('confirmationQueue.shipperDelegation')}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 rounded-md border border-neutral-200 px-2 text-[13px] dark:border-white/10 dark:bg-[#242424]"
      >
        <option value="">{t('confirmationQueue.toSpecify')}</option>
        {options.map((row) => (
          <option key={row.id} value={row.name}>
            {row.name}
          </option>
        ))}
      </select>
    </label>
  )
}

function StatChip({ icon, label, title }: { icon: ReactNode; label: ReactNode; title?: string }) {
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
