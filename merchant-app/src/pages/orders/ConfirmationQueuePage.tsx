import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Ban,
  BellOff,
  CalendarClock,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  ClipboardCopy,
  Copy,
  EyeOff,
  FlaskConical,
  HelpCircle,
  ListOrdered,
  MapPinOff,
  Package,
  PackageX,
  Pause,
  Phone,
  PhoneForwarded,
  PhoneMissed,
  PhoneOff,
  Play,
  Plus,
  Printer,
  RefreshCw,
  Pencil,
  UserRound,
  SkipForward,
  Square,
  Users,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'

import {
  hasOpenAlPop,
  SkeletonBar,
  Spinner,
  StatusPill,
  TweenNumber,
  toast,
  useMotionEnabled,
} from '@afterlead/ui'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { claimHelpKey } from '@/lib/keyboard-shortcuts'
import { queryKeys } from '@/lib/query-keys'
import { fetchOrderCarrierPreview } from '@/lib/shipping-api'
import { fetchGeoPlaceCoverage } from '@/lib/geo-api'
import { LivreurPopover } from '@/components/livreur/LivreurPopover'
import { livreurName, livreurUncoveredFor, useLivreursQuery } from '@/lib/livreur'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  useConfirmationSettingsQuery,
  useInventorySettingsQuery,
  useOrderSourcesQuery,
} from '@/lib/config-queries'
import {
  previewOrderStock,
  type StockPreviewResult,
} from '@/lib/inventory-api'
import { ApiError, NETWORK_ERROR_STATUS } from '@/lib/api'
import { isUnreachableStatus } from '@/lib/api-reachability'
import { apiMessageText, type ApiMessageSource } from '@/lib/api-text'
import { useBugReport } from '@/components/bug-report/BugReportProvider'
import { currentAppDateLocale, TUNIS_TIME_ZONE, formatAppDateTime } from '@/lib/date-format'
import { withOfflineFlushLock } from '@/lib/offline-queues'
import {
  beaconReleaseLocks,
  confirmationHeartbeat,
  endConfirmationSession,
  fetchConfirmationNext,
  fetchConfirmationPrefetch,
  fetchConfirmationSession,
  newOutcomeMutationId,
  OUTCOME_LABEL_KEYS,
  pauseConfirmationSession,
  patchConfirmationOrder,
  markUpsellOfferProposed,
  readPendingOutcomes,
  resumeConfirmationSession,
  skipConfirmationOrder,
  submitRecallOutcome,
  startConfirmationSession,
  startConfirmationTabPresence,
  submitConfirmationOutcome,
  undoConfirmationAttempt,
  whatsappUrl,
  writePendingOutcomes,
  type CallOutcome,
  type ConfirmStatusTarget,
  type DeliverySchedule,
  type RecallOutcome,
  type ConfirmationOrderCard,
  type ConfirmationNextResponse,
  type ConfirmationSessionState,
  type PendingOutcomeItem,
  type RecallPreset,
  type TenantConfirmationSettings,
} from '@/lib/confirmation-api'
import {
  currentStepAction,
  defaultRelancePlan,
  nextCallHintForOutcome,
  normalizeRelancePlan,
} from '@/lib/relance-plan'
import {
  useConfirmationSessionQuery,
  useConfirmationSse,
  useSetConfirmationSession,
} from '@/lib/confirmation-queries'
import { useQueryScope } from '@/lib/use-query-scope'
import { lineSourceTag } from '@/lib/line-source'
import { type AddProductPick } from '@/pages/orders/AddProductPopover'
import { type ComputedOffer } from '@afterlead/shared'
import { OrderLinesEditor } from '@/pages/orders/OrderLinesEditor'
import { integrationLabel } from '@/lib/sales-channels-api'
import { formatMoney, lineDiscountAmount, resolveCodTotal, resolveOrderDiscount } from '@/lib/money'
import { formatOrderRef } from '@/lib/format-order-ref'
import { formatRelativeAgoIso } from '@/lib/relative-ago'
import {
  fetchUpsellPreview,
  fetchUpsellSummary,
  recordUpsellOfferEvent,
  type UpsellPreview,
  type UpsellSummary,
} from '@/lib/upsell-points-api'
import { getAppLocale, translate, useI18n, type MessageKey } from '@/lib/i18n'
import { storageGet, storageSet } from '@/lib/storage'
import { shortDate } from '@/lib/tunis-day'
import { RECALL_CHIPS, recallChipView } from '@/pages/orders/recall-chips'
import { RecallBeforeShipPanel } from '@/pages/orders/RecallBeforeShipPanel'
import { ScheduleDeliveryPanel } from '@/pages/orders/ScheduleDeliveryPanel'
import { CustomerAddressBlock, type AddressPatch } from '@/pages/orders/CustomerAddressBlock'
import {
  resolveConfirmReasonSlot,
  type ConfirmReasonSlotState,
} from '@/pages/orders/confirm-block-reasons'
import { parcelCheckPending, parcelConfirmState } from '@/pages/orders/confirmation-parcel'
import { useConfirmationAddress, zoneBlocks } from '@/pages/orders/confirmation-address'
import {
  abandonPendingOutcome,
  classifyOutcomeError,
  nextPendingOutcome,
  recordOutcomeAttemptError,
  retryPendingOutcome,
} from '@/pages/orders/pending-outcomes'
import { shouldIgnoreSchedulePopoverOutsideClick } from '@/pages/orders/confirmation-decision-schedule'
import { describeConfirmationOrderChanges } from '@/pages/orders/confirmation-order-changes'
import { isOrderChangedByOtherError } from '@/pages/orders/confirmation-outcome-errors'
import { useConfirmationOrderTabLock } from '@/lib/confirmation-tab-lock'
import { PendingSyncChip } from '@/pages/orders/PendingSyncChip'
import { ResponsiveHeaderActions } from '@/components/layout/responsive-header-actions'
import { AddressFields, addressLabelCls } from '@/components/address/AddressFields'
import {
  addressPatch,
  EMPTY_ADDRESS,
  toAddressValue,
  zipInvalid,
  zoneEditInvalid,
  type AddressValue,
} from '@/components/address/address-model'
import { translateDiscountLabel } from '@/lib/discount-label'
import { isUnmappedStockLine } from '@/lib/inventory-api'
import { cn } from '@/lib/utils'
import { ConfirmationQueueSkeleton } from '@/components/skeletons/page-skeletons'
import { dt, dtFont, statusTone } from '@/components/data-table'
import type { OrderStatusApi } from '@/lib/orders-api'
import {
  statusMuted,
  statusProgress,
  statusTone as lifecycleStatusTone,
} from '@/pages/orders/order-status-visuals'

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




/** « SCHEDULED » = « Confirmer · livrer plus tard »: opens the date panel, then confirms as CONFIRMED. */
type ConfirmMenuId = ConfirmStatusTarget | 'SCHEDULED'

const CONFIRM_STATUS_OPTIONS: Array<{
  id: ConfirmMenuId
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
    id: 'SCHEDULED',
    label: 'scheduledDelivery.option',
    hint: 'scheduledDelivery.optionHint',
    Icon: CalendarDays,
  },
  {
    id: 'POSTPONED',
    label: 'confirmationQueue.status.postponed',
    hint: 'confirmationQueue.status.postponedHint',
    Icon: CalendarClock,
  },
]

/** Options of the « Confirmer » split menu, in key order (1, 2, 3…): no « Attente stock » in parcel-only mode. */
function confirmStatusOptions(parcelMode: boolean) {
  return CONFIRM_STATUS_OPTIONS.filter((opt) => !(parcelMode && opt.id === 'AWAITING_STOCK'))
}

const STATUS_TONE: Record<ConfirmMenuId, string> = {
  CONFIRMED: 'bg-success-soft text-success-strong',
  AWAITING_STOCK: 'bg-warning-soft text-warning-strong',
  SCHEDULED: 'bg-ai-soft text-ai-strong',
  POSTPONED: 'bg-info-soft text-info-strong',
}

/** Auto height (never a fixed one): the description may wrap to 2 lines. */
const STATUS_ROW_CLASS = cn(
  'grid h-auto min-h-[48px] cursor-pointer grid-cols-[20px_28px_minmax(0,1fr)_auto] items-center gap-x-[10px] rounded-[10px] px-[10px] py-[8px] text-popover-foreground',
  'focus:bg-fill-hover focus:text-popover-foreground dark:focus:bg-fill-hover dark:focus:text-popover-foreground',
)

function MenuKeyChip({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex h-[20px] min-w-[20px] items-center justify-center rounded-[6px] border border-surface-border bg-fill px-[4px] text-body-xs font-medium tabular-nums text-content-secondary',
      )}
    >
      {children}
    </span>
  )
}

/** Motifs d’annulation : une seule liste (les anciennes « Autres issues » y sont
 * rangées, sans doublon). Touches 1–9 puis 0 pour « Autre ». */
const CANCEL_CHIPS: Array<{
  key: string
  label: MessageKey
  outcome: CallOutcome
  reason?: string
  Icon: typeof CheckCircle2
}> = [
  { key: '1', label: 'confirmationQueue.cancel.clientCancelled', outcome: 'cancelled', reason: 'client_cancelled', Icon: XCircle },
  { key: '2', label: 'confirmationQueue.outcome.priceRefuse', outcome: 'price_refuse', Icon: Ban },
  { key: '3', label: 'confirmationQueue.outcome.duplicate', outcome: 'duplicate', Icon: Copy },
  { key: '4', label: 'confirmationQueue.outcome.fakeNumber', outcome: 'fake_number', Icon: PhoneOff },
  { key: '5', label: 'confirmationQueue.outcome.outOfZone', outcome: 'out_of_zone', Icon: MapPinOff },
  { key: '6', label: 'confirmationQueue.outcome.doNotCall', outcome: 'cancelled', reason: 'do_not_call', Icon: BellOff },
  { key: '7', label: 'confirmationQueue.outcome.deliveryRefuse', outcome: 'delivery_refuse', Icon: Package },
  { key: '8', label: 'confirmationQueue.outcome.productUnavailable', outcome: 'product_unavailable', Icon: PackageX },
  { key: '9', label: 'confirmationQueue.outcome.testOrder', outcome: 'test_order', Icon: FlaskConical },
  { key: '0', label: 'confirmationQueue.cancel.other', outcome: 'cancelled', reason: 'other', Icon: HelpCircle },
]

const btnBase =
  'inline-flex h-10 items-center justify-center rounded-md text-button transition-colors disabled:opacity-50'
const btnSoft =
  'border border-surface-border bg-surface-2 text-content hover:bg-surface-hover'
/** Outcome buttons: same soft tone pairs as the Badge / StatusPill (hover = one step stronger). */
const OUTCOME_TONE = {
  info: 'bg-info-soft text-info-strong hover:bg-info-soft-hover',
  ai: 'bg-ai-soft text-ai-strong hover:bg-ai-soft-hover',
  warning: 'bg-warning-soft text-warning-strong hover:bg-warning-soft-hover',
  caution: 'bg-caution-soft text-caution-strong hover:bg-caution-soft-hover',
  neutral: 'bg-neutral-soft text-[#303030] hover:bg-neutral-soft-hover dark:text-[#e3e3e3]',
  critical: 'bg-critical-soft text-critical-strong hover:bg-critical-soft-hover',
} as const
const confirmShellCard = 'rounded-[20px] border-0 bg-card p-[16px] shadow-card'
/** Right column cards: exact 16px padding (rem is scaled by the text-size setting). */
const callPanelCard = 'rounded-[20px] border-0 bg-card p-[16px] shadow-card'
const sessionStatChip =
  'inline-flex h-6 items-center gap-1 rounded-full bg-fill px-2 text-body-sm text-muted-foreground'

/** Brand name of the shop an order came from (« Shopify »), or null for a manual / POS order. */
function channelLabel(order: Pick<ConfirmationOrderCard, 'source' | 'connection'>): string | null {
  const provider = order.connection?.provider ?? order.source
  if (provider === 'shopify') return 'Shopify'
  if (provider === 'woocommerce') return 'WooCommerce'
  return null
}

function agentInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0]!.charAt(0) + parts[1]!.charAt(0)).toUpperCase()
  return name.trim().slice(0, 2).toUpperCase() || '?'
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

function formatHistoryDay(iso: string): string {
  try {
    return new Intl.DateTimeFormat(currentAppDateLocale(), { timeZone: TUNIS_TIME_ZONE, day: '2-digit', month: 'short' }).format(
      new Date(iso),
    )
  } catch {
    return iso.slice(0, 10)
  }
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
    return 'bg-success-soft text-success-strong'
  }
  // Same tones as the outcome buttons (Rappeler info, Hésitant ai, Ne répond pas warning, Occupé caution, Tél. éteint neutral).
  if (outcome === 'recall' || outcome === 'postpone') return 'bg-info-soft text-info-strong'
  if (outcome === 'hesitant') return 'bg-ai-soft text-ai-strong'
  if (outcome === 'no_answer') return 'bg-warning-soft text-warning-strong'
  if (outcome === 'busy') return 'bg-caution-soft text-caution-strong'
  if (outcome === 'phone_off') return 'bg-neutral-soft text-neutral-strong'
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
    return 'bg-critical-soft text-critical-strong'
  }
  return 'bg-fill text-content'
}

function orderStatusLabel(status: string): string {
  return (tr(`workflow.status.${status}` as MessageKey) as string | undefined) ?? status
}

type ChipPanel = 'none' | 'cancel' | 'schedule'

/** Last call attempts of this order, then previous orders of the same number; fills the rest of the column. */
export function CallHistoryCard({ order }: { order: ConfirmationOrderCard }) {
  const { t } = useI18n()
  const attempts = [...(order.attempts ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const previous = order.history?.items ?? []
  const row = 'flex min-w-0 items-center gap-[10px] border-t border-surface-border-subtle py-2 first:border-t-0 dark:border-white/[0.06]'
  const when = 'ms-auto shrink-0 text-body-sm text-muted-foreground tabular-nums'
  return (
    <section data-testid="call-history" className={cn(callPanelCard, 'flex min-h-0 flex-1 flex-col')}>
      <div className="mb-2 flex shrink-0 items-center gap-2">
        <h3 className="text-call-title text-foreground">{t('confirmationQueue.history.toggle')}</h3>
        <span className="ms-auto text-body-sm text-muted-foreground">{t('confirmationQueue.history.samePhone')}</span>
        {order.history.count > 0 ? (
          <span
            className={cn('shrink-0 rounded px-1.5 py-0.5 text-body-xs', order.history.highRisk ? statusTone.red : dt.count)}
          >
            {t('confirmationQueue.history.returnRate', { rate: order.history.returnRate })}
          </span>
        ) : null}
      </div>
      {attempts.length === 0 && previous.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-1 p-[16px] text-center">
          <UserRound className="size-5 text-muted-foreground" aria-hidden />
          <p className="text-body-md text-content-secondary">{t('confirmationQueue.history.firstContact')}</p>
          <p className="text-body-sm text-muted-foreground">{t('confirmationQueue.history.noPreviousForPhone')}</p>
        </div>
      ) : (
        <ul className="-me-2 min-h-0 flex-1 overflow-y-auto pe-2 text-call-meta text-foreground">
          {attempts.map((a) => (
            <li key={a.id} className={row}>
              <Badge className={cn('shrink-0 border-0', callOutcomeTone(a.outcome))}>
                {OUTCOME_LABEL_KEYS[a.outcome] ? t(OUTCOME_LABEL_KEYS[a.outcome]!) : a.outcome}
              </Badge>
              <span className="min-w-0 truncate">
                {a.reason && /Tentative|Attempt|محاولة|prochain|plan|dernière|last attempt/i.test(a.reason)
                  ? a.reason
                  : t('confirmationQueue.history.attemptBy', { agent: a.agentName || '—' })}
              </span>
              <span className={when}>{formatHistoryWhen(a.createdAt)}</span>
            </li>
          ))}
          {previous.map((h) => (
            <li key={h.id} className={row}>
              <Badge variant="neutral" className="shrink-0">
                {t('confirmationQueue.history.order')}
              </Badge>
              <span className="flex min-w-0 items-center gap-1.5 truncate">
                <span className="font-medium tabular-nums">{formatOrderRef(h.externalNumber, h.id)}</span>
                <StatusPill
                  label={orderStatusLabel(h.status)}
                  tone={lifecycleStatusTone(h.status as OrderStatusApi)}
                  progress={statusProgress(h.status as OrderStatusApi)}
                  muted={statusMuted(h.status as OrderStatusApi)}
                />
                <span className="truncate tabular-nums text-muted-foreground">{formatMoney(h.total, h.currency)}</span>
              </span>
              <span className={when}>{formatHistoryDay(h.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function OutcomeHint({
  children,
  dark,
  className,
}: {
  children: string
  dark?: boolean
  className?: string
}) {
  return (
    <kbd
      className={cn(
        'pointer-events-none ms-auto inline-flex h-[20px] shrink-0 items-center rounded px-1.5 font-sans text-call-key',
        dark ? 'bg-black/[0.18] text-white' : 'bg-black/[0.06] text-current dark:bg-white/10',
        className,
      )}
    >
      {children}
    </kbd>
  )
}

type CartLine = ConfirmationOrderCard['lines'][number]
/** A cart line, optionally an optimistic one still being saved. */
type CartLineView = CartLine & { pending?: boolean }
const LINE_MUTATION_KEY = ['confirmation', 'order-lines'] as const
/** Toast duration after removing a product (undo is a click that re-adds; the PATCH already left on remove). */
const LINE_UNDO_MS = 6000

/**
 * Panneau d’appel et de décision (colonne droite desktop, feuille basse
 * mobile). « Confirmer » confirme en un clic (Confirmée / Attente stock) ;
 * le chevron ouvre le menu des autres statuts (1–3 au clavier).
 * l’annulation garde ses motifs en puces inline sous la grille.
 */
function linesKeyOf(lines: ConfirmationOrderCard['lines']): string {
  return lines
    .map((l) => `${l.variantId ?? ''}|${l.title}|${l.quantity}|${l.unitPrice}|${l.mappingStatus ?? ''}`)
    .join(';')
}

/** What a stock preview depends on: the order, its lines and its gouvernorat. */
function stockPreviewKey(o: Pick<ConfirmationOrderCard, 'id' | 'lines' | 'shippingGov'>): string {
  return `${o.id}|${linesKeyOf(o.lines ?? [])}|${o.shippingGov ?? ''}`
}

const confirmationPerfOrigin = { t0: 0 }

function perfMark(kind: 'next' | 'carrier' | 'stock' | 'upsell', phase: 'start' | 'end') {
  try {
    const mark = `confirmation:${kind}:${phase}`
    const now = performance.now()
    if (phase === 'start' && kind === 'next' && confirmationPerfOrigin.t0 === 0) {
      confirmationPerfOrigin.t0 = now
    }
    const since =
      confirmationPerfOrigin.t0 > 0 ? Math.round(now - confirmationPerfOrigin.t0) : 0
    performance.mark(mark)
    if (phase === 'start') {
      console.info(`[confirmation] ${kind}:start +${since}ms`)
    } else {
      let durationMs: number | null = null
      try {
        performance.measure(`confirmation:${kind}`, `confirmation:${kind}:start`, mark)
        const entries = performance.getEntriesByName(`confirmation:${kind}`, 'measure')
        const last = entries[entries.length - 1]
        durationMs = last ? Math.round(last.duration) : null
      } catch {
        /* measure may fail if start missing */
      }
      console.info(
        `[confirmation] ${kind}:end +${since}ms` +
          (durationMs != null ? ` (took ${durationMs}ms)` : ''),
      )
    }
  } catch {
    /* optional */
  }
}

export function DecisionPanel(props: {
  okFlash?: boolean
  order: ConfirmationOrderCard
  busy: boolean
  active: boolean
  copied: boolean
  willAwaitStock: boolean
  /** No product line: « Confirmer » is disabled (the server rejects it too). */
  emptyOrder: boolean
  /** The order's carrier needs a délégation and it is empty: « Confirmer » is disabled. */
  zoneMissing: boolean
  /** Name of the order's carrier when it does not deliver the chosen place: « Confirmer » is disabled with the reason. */
  outOfZone: string | null
  /** « Changer de livreur »: opens the carrier menu of the Livraison card. */
  onChangeCarrier: () => void
  /** PARCEL_ONLY: the wait is « Attente colis » (no free bag for the quantity), never « Attente stock ». */
  parcelMode: boolean
  /** « Confirmer sans colis prêt » is OFF and no ready bag matches: the message, and « Confirmer » is disabled. */
  parcelBlock: string | null
  /** The address card as the agent sees it (unsaved edits included): the blocking reasons read this. */
  address: AddressValue
  /** The ready-parcel check of this card has not loaded yet: « Confirmer » is a disabled skeleton. */
  parcelChecking?: boolean
  /** Missing bag formats (« x1 ») when the parcel rule blocks « Confirmer »; null otherwise. */
  parcelBlockFormats?: string | null
  chipPanel: ChipPanel
  onChipPanelChange: (p: ChipPanel) => void
  recallMenuOpen: boolean
  onRecallMenuChange: (open: boolean) => void
  workHours?: { start: string; end: string } | null
  statusMenuOpen: boolean
  onStatusMenuChange: (open: boolean) => void
  onRequestSchedulePanel: () => void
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
      deliverySchedule?: DeliverySchedule
    },
  ) => void
  onRecallOutcome: (outcome: RecallOutcome, date?: string) => void
  onRecallChip: (chip: (typeof RECALL_CHIPS)[number]) => void
  onSkip: () => void
  onEdit: () => void
  onCopyPhone: () => void
  attemptCount: number
  maxAttempts: number
  onCompleteAddress: () => void
}) {
  const {
    order,
    busy,
    active,
    copied,
    willAwaitStock,
    emptyOrder,
    zoneMissing,
    outOfZone,
    parcelMode,
    parcelBlock,
    chipPanel,
    onChipPanelChange,
    onOutcome,
  } = props
  const { t } = useI18n()
  const disabled = busy || !active
  const confirmBlocked = emptyOrder || zoneMissing || Boolean(outOfZone) || Boolean(parcelBlock)
  const checking = Boolean(props.parcelChecking) && !confirmBlocked
  const confirmOff = confirmBlocked || checking
  const statusOptions = confirmStatusOptions(parcelMode)
  const [reasonSlotState, setReasonSlotState] = useState<ConfirmReasonSlotState | null>(null)
  const reasonSlot = resolveConfirmReasonSlot(reasonSlotState, {
    orderId: order.id,
    emptyOrder,
    address: props.address,
    parcelFormats: parcelBlock ? (props.parcelBlockFormats ?? '') : null,
    parcelChecking: Boolean(props.parcelChecking),
    outOfZone,
  })
  if (reasonSlot.nextState !== reasonSlotState) setReasonSlotState(reasonSlot.nextState)
  const outcomeBtn =
    'inline-flex h-[52px] w-full items-center justify-start gap-2.5 rounded-full border-0 px-4 text-call-action transition-[background-color,box-shadow,transform] duration-300 ease-out outline-none active:scale-[0.97] focus-visible:shadow-[inset_0_0_0_2px_currentColor] disabled:opacity-45 disabled:active:scale-100'
  const outcomeSelected = 'shadow-[inset_0_0_0_2px_currentColor]'
  const relancePlan = normalizeRelancePlan(order.relancePlan ?? defaultRelancePlan())
  const suggestWa =
    currentStepAction(relancePlan, props.attemptCount) === 'whatsapp_suggest'
  const noContactNext = (outcomeMinMinutes: number) => {
    const hint = nextCallHintForOutcome({
      plan: relancePlan,
      attemptCount: props.attemptCount,
      outcomeMinMinutes,
      workdayStart: props.workHours?.start || '09:00',
    })
    if (hint.kind === 'finale') {
      if (hint.afterLast === 'CANCELLED') return t('confirmationQueue.outcomeNext.lastCancelled')
      if (hint.afterLast === 'KEEP_LOW') return t('confirmationQueue.outcomeNext.lastKeep')
      return t('confirmationQueue.outcomeNext.lastUnreachable')
    }
    if (hint.labelKey === 'tomorrow_open') {
      return t('confirmationQueue.outcomeNext.tomorrow', { time: hint.atLabel || '09:00' })
    }
    if (hint.labelKey === 'hours') {
      return t('confirmationQueue.outcomeNext.scheduleHours', { n: hint.atLabel || '1' })
    }
    return t('confirmationQueue.outcomeNext.scheduleMin', { n: hint.atLabel || '30' })
  }
  const isLastNoContact =
    props.attemptCount + 1 >= relancePlan.maxAttempts ||
    props.attemptCount >= relancePlan.maxAttempts

  return (
    <div className="flex h-full min-h-0 flex-col justify-start gap-[12px]">
      <section className={cn(callPanelCard, 'shrink-0')}>
        <div className="mb-3 flex items-center gap-2">
          <h3 className="text-call-title text-foreground">{t('confirmationQueue.call.panel')}</h3>
          <span className="ms-auto text-call-meta text-muted-foreground">
            {t('confirmationQueue.call.attempt', {
              current: props.attemptCount + 1,
              max: props.maxAttempts,
            })}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={`tel:${order.phoneE164}`}
            className="-my-[5px] min-w-0 py-[5px] text-call-phone text-foreground"
            dir="ltr"
          >
            {order.phone}
          </a>
          <button
            type="button"
            aria-label={t('confirmationQueue.copyNumber')}
            title={t('confirmationQueue.copyHint')}
            onClick={props.onCopyPhone}
            className="relative inline-flex size-[32px] shrink-0 items-center justify-center rounded-full text-muted-foreground after:absolute after:-inset-1.5 after:content-[''] hover:bg-surface-hover"
          >
            {copied ? <Check className="size-[18px] text-success-strong" /> : <ClipboardCopy className="size-[18px]" />}
          </button>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-[10px]">
          <a
            href={`tel:${order.phoneE164}`}
            className="inline-flex h-[48px] items-center justify-center gap-2 rounded-full bg-foreground text-call-action text-background transition-opacity hover:opacity-90"
          >
            <Phone className="size-[18px]" />
            {t('confirmationQueue.call')}
          </a>
          <a
            href={whatsappUrl(
              order.phoneE164 || order.phone,
              suggestWa ? t('confirmationQueue.whatsappSuggestTemplate') : undefined,
            )}
            target="_blank"
            rel="noreferrer"
            className={cn(
              'inline-flex h-[48px] items-center justify-center gap-2 rounded-full border text-call-action shadow-[0_0_0_1px_rgba(0,0,0,0.07)]',
              suggestWa
                ? 'border-[#25D366] bg-[#25D366]/15 text-foreground ring-2 ring-[#25D366]/40'
                : 'border-surface-border bg-card text-foreground hover:bg-surface-hover',
            )}
          >
            <span className="size-[18px] shrink-0 rounded-full bg-[#25D366]" aria-hidden />
            {t('confirmationQueue.whatsapp')}
          </a>
        </div>
      </section>

      <section className={cn(callPanelCard, 'shrink-0')}>
        <h3 className="mb-3 shrink-0 text-call-title text-foreground">{t('confirmationQueue.callResult')}</h3>
        {order.recallTask && order.deliveryNotBefore ? (
          <RecallBeforeShipPanel
            key={order.id}
            deliveryDay={order.deliveryNotBefore}
            disabled={disabled}
            onOutcome={props.onRecallOutcome}
          />
        ) : (
        <>

        {/* « Livrer plus tard » opens over the panel, anchored to Confirmer: the outcome grid below never moves. */}
        <Popover open={chipPanel === 'schedule'} onOpenChange={(open) => !open && onChipPanelChange('none')}>
        <PopoverAnchor asChild>
        <div className="flex w-full shrink-0 overflow-hidden rounded-full">
          <button
            type="button"
            disabled={disabled || confirmOff}
            aria-label={t('confirmationQueue.confirmAria')}
            aria-busy={checking || undefined}
            data-testid="confirm-outcome"
            className={cn(
              'inline-flex h-[56px] min-w-0 flex-1 items-center justify-start gap-2.5 rounded-s-full px-4 text-call-confirm transition-colors',
              checking && 'skeleton-pulse',
              confirmOff
                ? 'cursor-not-allowed bg-black/[0.08] text-[#8a8a8a] dark:bg-white/[0.10] dark:text-[#8a8a8a]'
                : 'bg-[#29845a] text-white shadow-[0_1px_2px_rgba(0,0,0,0.2),inset_0_1px_0_rgba(255,255,255,0.2)] hover:bg-[#1f6b48] disabled:opacity-50',
            )}
            title={
              emptyOrder
                ? t('confirmationQueue.emptyOrderHint')
                : zoneMissing
                  ? t('confirmationQueue.zoneRequired')
                  : outOfZone
                    ? t('confirmationQueue.block.outOfZone', { carrier: outOfZone })
                  : parcelBlock
                    ? parcelBlock
                  : willAwaitStock
                    ? t(parcelMode ? 'confirmationQueue.insufficientToAwaitParcel' : 'confirmationQueue.insufficientToAwait')
                    : t('confirmationQueue.confirmHint')
            }
            onClick={() =>
              onOutcome('confirmed', {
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
                <Check className="size-[20px]" />
              </motion.span>
            ) : (
              <CheckCircle2 className="size-[20px] shrink-0" />
            )}
            <span className="truncate">
              {props.okFlash
                ? t('confirmationQueue.saved')
                : `${t('confirmationQueue.confirm')}${willAwaitStock && !confirmOff ? t(parcelMode ? 'confirmationQueue.confirmAwaitParcelSuffix' : 'confirmationQueue.confirmAwaitSuffix') : ''}`}
            </span>
            <OutcomeHint dark>C</OutcomeHint>
          </button>
          <DropdownMenu
            open={props.statusMenuOpen}
            onOpenChange={(open) => {
              if (open && (zoneMissing || outOfZone || parcelBlock || checking)) return
              props.onStatusMenuChange(open)
            }}
          >
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                disabled={disabled || confirmOff}
                aria-label={t('confirmationQueue.confirmTo')}
                className={cn(
                  'inline-flex h-[56px] w-[56px] shrink-0 items-center justify-center rounded-e-full border-s transition-colors',
                  checking && 'skeleton-pulse',
                  confirmOff
                    ? 'cursor-not-allowed border-transparent bg-black/[0.08] text-[#8a8a8a] dark:bg-white/[0.10] dark:text-[#8a8a8a]'
                    : 'border-white/25 bg-[#29845a] text-white shadow-[0_1px_2px_rgba(0,0,0,0.2),inset_0_1px_0_rgba(255,255,255,0.2)] hover:bg-[#1f6b48]',
                )}
              >
                <ChevronDown className="size-[20px] opacity-90" />
              </button>
            </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            sideOffset={6}
            className={cn('w-[360px] max-w-[calc(100vw-16px)] rounded-[16px] p-[6px]')}
            onCloseAutoFocus={(e) => e.preventDefault()}
          >
            <DropdownMenuLabel
              className={cn(
                'flex items-center justify-between gap-2 px-[10px] pb-[6px] pt-[6px] text-body-sm font-medium normal-case tracking-normal text-content-secondary',
              )}
            >
              <span>{t('confirmationQueue.confirmTo')}</span>
              <MenuKeyChip title={t('confirmationQueue.keysTitle', { range: `1–${statusOptions.length}` })}>
                {`1–${statusOptions.length}`}
              </MenuKeyChip>
            </DropdownMenuLabel>
            {statusOptions.map((opt, i) => {
              const isDefault =
                opt.id === (willAwaitStock && !parcelMode ? 'AWAITING_STOCK' : 'CONFIRMED')
              const hint =
                opt.id === 'CONFIRMED' && willAwaitStock
                  ? t(parcelMode ? 'confirmationQueue.insufficientToAwaitParcel' : 'confirmationQueue.insufficientToAwait')
                  : t(opt.hint)
              return (
                <DropdownMenuItem
                  key={opt.id}
                  data-testid={`confirm-status-${opt.id}`}
                  className={STATUS_ROW_CLASS}
                  onSelect={(e) => {
                    if (opt.id === 'SCHEDULED') {
                      e.preventDefault()
                      props.onRequestSchedulePanel()
                      props.onStatusMenuChange(false)
                      return
                    }
                    onOutcome('confirmed', { confirmStatus: opt.id })
                  }}
                >
                  <MenuKeyChip>{i + 1}</MenuKeyChip>
                  <span className={cn('inline-flex size-[28px] items-center justify-center rounded-[8px]', STATUS_TONE[opt.id])}>
                    <opt.Icon className={cn('!size-[16px] !text-current')} />
                  </span>
                  <span className="min-w-0">
                    <span className={cn('block truncate text-body-md font-semibold leading-[18px]')}>{t(opt.label)}</span>
                    <span className={cn('line-clamp-2 text-body-sm leading-[16px] text-content-secondary')}>{hint}</span>
                  </span>
                  {isDefault ? (
                    <span className={cn('inline-flex h-[20px] items-center rounded-full bg-fill px-[8px] text-body-xs font-medium text-content-secondary')}>
                      {t('confirmationQueue.default')}
                    </span>
                  ) : (
                    <span aria-hidden />
                  )}
                </DropdownMenuItem>
              )
            })}
          </DropdownMenuContent>
        </DropdownMenu>
        </div>
        </PopoverAnchor>
        <PopoverContent
          align="end"
          sideOffset={6}
          className="w-[360px] max-w-[calc(100vw-16px)] rounded-[16px] p-[6px]"
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => {
            if (shouldIgnoreSchedulePopoverOutsideClick(e.target)) e.preventDefault()
          }}
        >
          <ScheduleDeliveryPanel
            key={order.id}
            mode="confirm"
            disabled={disabled}
            className="mt-0"
            onSubmit={(deliverySchedule) => onOutcome('confirmed', { confirmStatus: 'CONFIRMED', deliverySchedule })}
            onClose={() => onChipPanelChange('none')}
          />
        </PopoverContent>
        </Popover>
        {reasonSlot.reservedRows > 0 ? (
          <ul
            className="mt-2 flex shrink-0 flex-col gap-1"
            role={reasonSlot.reasons.length ? 'status' : undefined}
            aria-busy={reasonSlot.showParcelSkeleton || undefined}
            aria-hidden={!reasonSlot.reasons.length && !reasonSlot.showParcelSkeleton ? true : undefined}
            data-testid="confirm-block-reasons"
          >
            {reasonSlot.reasons.map((r) => {
              const label = t(r.key as MessageKey, r.params)
              return (
                <li
                  key={r.id}
                  className="flex h-lh items-center gap-1.5 text-call-meta text-critical-strong"
                  data-testid="confirm-block-reason"
                >
                  <span className="size-1.5 shrink-0 rounded-full bg-critical-strong" aria-hidden />
                  <span className="min-w-0 truncate" title={label}>
                    {label}
                  </span>
                  {r.fix === 'address' ? (
                    <button
                      type="button"
                      className="-my-[15px] ms-auto shrink-0 py-[15px] font-medium text-foreground underline underline-offset-2"
                      onClick={props.onCompleteAddress}
                    >
                      {t('confirmationQueue.confirm.completeAddress')}
                    </button>
                  ) : r.fix === 'carrier' ? (
                    <Button
                      type="button"
                      variant="link"
                      data-testid="confirm-change-carrier"
                      className="-my-[15px] ms-auto h-auto shrink-0 p-0 py-[15px] text-call-meta font-medium text-foreground underline underline-offset-2"
                      onClick={props.onChangeCarrier}
                    >
                      {t('orderCarrier.change')}
                    </Button>
                  ) : r.fix === 'preparation' ? (
                    <Link
                      to="/app/wms/preparation"
                      className="ms-auto shrink-0 font-medium text-foreground underline underline-offset-2"
                    >
                      {t('confirmationQueue.block.seePreparation')}
                    </Link>
                  ) : null}
                </li>
              )
            })}
            {reasonSlot.showParcelSkeleton ? (
              <li
                key="parcel-checking"
                aria-hidden
                data-testid="confirm-block-reason-skeleton"
                className="flex h-lh items-center gap-1.5 text-call-meta"
                style={{ ['--skeleton-delay' as string]: '0ms' }}
              >
                <SkeletonBar className="w-44 max-w-full" />
              </li>
            ) : null}
            {Array.from({ length: reasonSlot.spacerRows }).map((_, i) => (
              <li key={`spacer-${i}`} aria-hidden className="h-lh text-call-meta" />
            ))}
          </ul>
        ) : null}

        <div className="mt-3 grid grid-cols-2 gap-[10px]">
          <DropdownMenu open={props.recallMenuOpen} onOpenChange={props.onRecallMenuChange}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                disabled={disabled}
                aria-label={t('confirmationQueue.recallAria')}
                className={cn(
                  outcomeBtn,
                  OUTCOME_TONE.info,
                  props.recallMenuOpen && outcomeSelected,
                )}
              >
                <PhoneForwarded className="size-[18px] shrink-0" />
                <span className="truncate">{t('confirmationQueue.outcome.recall')}</span>
                <ChevronDown className="size-[18px] shrink-0 opacity-80" />
                <OutcomeHint>R</OutcomeHint>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              sideOffset={6}
              className="w-72 rounded-xl p-2"
              onCloseAutoFocus={(e) => e.preventDefault()}
            >
              <DropdownMenuLabel className="px-2 py-1.5 text-body-xs uppercase tracking-[0.04em] text-content-secondary">
                {t('confirmationQueue.recallWhen')}{' '}
                <span className="font-normal normal-case opacity-70">{t('confirmationQueue.keysHint', { range: '1–7' })}</span>
              </DropdownMenuLabel>
              {RECALL_CHIPS.map((chip, chipIndex) => ({ chip, chipIndex, view: recallChipView(chip, props.workHours) }))
                .filter(({ view }) => !view.hidden)
                .map(({ chip, chipIndex, view }) => (
                <DropdownMenuItem
                  key={chip.key}
                  disabled={disabled}
                  className="min-h-12 cursor-pointer gap-2.5 rounded-lg px-2 py-2 text-body-md"
                  onSelect={() => props.onRecallChip(chip)}
                >
                  <motion.span
                    className="flex min-w-0 flex-1 items-center gap-2.5"
                    initial={{ opacity: 0, x: -4 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.12, delay: chipIndex * 0.02 }}
                  >
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-warning-strong text-body-xs text-on-inverse">
                      {chip.key}
                    </span>
                    <span className="min-w-0 flex-1 font-medium">{t(chip.label)}</span>
                    {chip.kind === 'custom' ? (
                      <CalendarClock className="size-4 shrink-0 text-content-secondary" />
                    ) : view.hint ? (
                      <span className="shrink-0 text-details tabular-nums text-content-secondary">
                        {view.hint}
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
            className={cn(outcomeBtn, OUTCOME_TONE.ai)}
          >
            <HelpCircle className="size-[18px] shrink-0" />
            <span className="truncate">{t('confirmationQueue.outcome.hesitant')}</span>
            <OutcomeHint>H</OutcomeHint>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onOutcome('no_answer')}
            className={cn(outcomeBtn, OUTCOME_TONE.warning, 'flex-col items-stretch gap-0.5 py-2')}
          >
            <span className="flex w-full items-center gap-2.5">
              <PhoneMissed className="size-[18px] shrink-0" />
              <span className="truncate">{t('confirmationQueue.outcome.noAnswer')}</span>
              <OutcomeHint>N</OutcomeHint>
            </span>
            <span
              className={cn(
                'ps-7 text-body-xs',
                isLastNoContact ? 'text-amber-700 dark:text-amber-300' : 'text-muted-foreground',
              )}
            >
              {noContactNext(60)}
            </span>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onOutcome('busy')}
            className={cn(outcomeBtn, OUTCOME_TONE.caution, 'flex-col items-stretch gap-0.5 py-2')}
          >
            <span className="flex w-full items-center gap-2.5">
              <Ban className="size-[18px] shrink-0" />
              <span className="truncate">{t('confirmationQueue.outcome.busy')}</span>
              <OutcomeHint>O</OutcomeHint>
            </span>
            <span
              className={cn(
                'ps-7 text-body-xs',
                isLastNoContact ? 'text-amber-700 dark:text-amber-300' : 'text-muted-foreground',
              )}
            >
              {noContactNext(30)}
            </span>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onOutcome('phone_off')}
            className={cn(outcomeBtn, OUTCOME_TONE.neutral, 'flex-col items-stretch gap-0.5 py-2')}
          >
            <span className="flex w-full items-center gap-2.5">
              <PhoneOff className="size-[18px] shrink-0" />
              <span className="truncate">{t('confirmationQueue.outcome.phoneOff')}</span>
              <OutcomeHint>E</OutcomeHint>
            </span>
            <span
              className={cn(
                'ps-7 text-body-xs',
                isLastNoContact ? 'text-amber-700 dark:text-amber-300' : 'text-muted-foreground',
              )}
            >
              {noContactNext(180)}
            </span>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChipPanelChange(chipPanel === 'cancel' ? 'none' : 'cancel')}
            className={cn(
              outcomeBtn,
              OUTCOME_TONE.critical,
              chipPanel === 'cancel' && outcomeSelected,
            )}
          >
            <XCircle className="size-[18px] shrink-0" />
            <span className="truncate">{t('common.cancel')}</span>
            <OutcomeHint>A</OutcomeHint>
          </button>
        </div>

        {props.recallCustom ? (
          <div className="rounded-lg border-0 bg-warning-soft/70 p-2.5">
            <p className="pb-2 text-body-sm text-warning-strong">
              {t('confirmationQueue.customRecall')}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="datetime-local"
                value={props.customCallback}
                onChange={(e) => props.onCustomCallbackChange(e.target.value)}
                className="h-[44px] rounded-lg border border-surface-border bg-surface-2 px-2 text-button dark:border-white/10"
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
                className="inline-flex h-[44px] items-center gap-1.5 rounded-lg bg-warning-strong px-3.5 text-body-md text-on-inverse disabled:opacity-40"
              >
                <CalendarClock className="size-4" />
                {t('confirmationQueue.schedule')}
              </button>
              <button
                type="button"
                onClick={() => props.onRecallCustomChange(false)}
                className="h-[44px] px-2 text-body-md text-content-secondary underline-offset-2 hover:underline"
              >
                {t('common.close')}
              </button>
            </div>
          </div>
        ) : null}


        {chipPanel === 'cancel' ? (
          <div className="rounded-lg border-0 bg-critical-soft/70 p-2">
            <p className="px-1 pb-1.5 text-body-sm text-critical-strong">
              {t('confirmationQueue.cancelReason')}{' '}
              <span className="font-normal opacity-70">{t('confirmationQueue.keysHint', { range: '1–9, 0' })}</span>
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {CANCEL_CHIPS.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  disabled={disabled}
                  onClick={() => onOutcome(chip.outcome, { reason: chip.reason })}
                  className="inline-flex h-[44px] min-w-0 items-center gap-2 rounded-lg border border-critical-soft bg-surface-2 px-2.5 text-start text-body-md text-content transition-colors hover:bg-critical-soft disabled:opacity-50"
                >
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-critical-strong text-body-xs text-on-inverse">
                    {chip.key}
                  </span>
                  <chip.Icon className="size-4 shrink-0 text-content-secondary" />
                  <span className="truncate">{t(chip.label)}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        </>
        )}

        <div className="my-3 h-px shrink-0 bg-surface-border-subtle dark:bg-white/[0.06]" />
        <div className="grid grid-cols-2 gap-[10px]">
          <button
            type="button"
            disabled={disabled}
            onClick={props.onSkip}
            className="inline-flex h-[44px] items-center justify-start gap-2.5 rounded-full border border-surface-border bg-card px-4 text-call-action text-content-secondary hover:bg-surface-hover disabled:opacity-50"
          >
            <SkipForward className="size-[18px]" />
            {t('confirmationQueue.skip')}
            <OutcomeHint>P</OutcomeHint>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={props.onEdit}
            className="inline-flex h-[44px] items-center justify-start gap-2.5 rounded-full border border-surface-border bg-card px-4 text-call-action text-content-secondary hover:bg-surface-hover disabled:opacity-50"
          >
            <Pencil className="size-[18px] shrink-0" />
            {t('common.edit')}
            <OutcomeHint>M</OutcomeHint>
          </button>
        </div>
      </section>

      <CallHistoryCard order={order} />
    </div>
  )
}

export function ConfirmationQueuePage() {
  const { token, user } = useAuth()
  const canDefinePacks = canManageApps(user)
  const { t } = useI18n()
  const navigate = useNavigate()
  const queryScope = useQueryScope()
  const sessionQ = useConfirmationSessionQuery(token, queryScope)
  const setSessionCache = useSetConfirmationSession()
  const sourcesQ = useOrderSourcesQuery(token, queryScope)
  const confSettingsQ = useConfirmationSettingsQuery(token, queryScope)
  const invSettingsQ = useInventorySettingsQuery(token, queryScope)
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
  const outcomeRetryRef = useRef<OutcomeRetryItem[]>([])
  const outcomeRetryFlushing = useRef(false)
  const outcomeInflightRef = useRef(new Set<string>())
  const [pendingOutcomes, setPendingOutcomes] = useState<OutcomeRetryItem[]>([])
  const [syncListOpen, setSyncListOpen] = useState(false)
  const commitOutcomeQueue = useCallback(
    (next: OutcomeRetryItem[]) => {
      outcomeRetryRef.current = next
      setPendingOutcomes(next)
      if (queryScope) void writePendingOutcomes(queryScope, next).catch(() => undefined)
    },
    [queryScope],
  )
  useEffect(() => {
    if (!queryScope) {
      outcomeRetryRef.current = []
      setPendingOutcomes([])
      return
    }
    let cancelled = false
    void readPendingOutcomes(queryScope).then((items) => {
      if (cancelled) return
      outcomeRetryRef.current = items
      setPendingOutcomes(items)
    })
    return () => {
      cancelled = true
    }
  }, [queryScope?.tenantId, queryScope?.userId])
  /** Server rejected the outcome (4xx) — blocking, not a sync-queue item. */
  const [outcomeReject, setOutcomeReject] = useState<{
    orderId: string
    message: string
    lastBody: PendingOutcomeItem['body']
    changes?: string[]
  } | null>(null)
  /** Orders this agent must not auto-promote/prefetch until resolved (retry/skip). */
  const rejectBlockRef = useRef(new Set<string>())
  const { openBugReport } = useBugReport()
  const [idle, setIdle] = useState<QueueIdle | null>(null)
  /** Re-arms the idle retry after every attempt (a failed /next must not stop the loop). */
  const [retryTick, setRetryTick] = useState(0)
  const [claimLoadError, setClaimLoadError] = useState<ClaimLoadErrorKind | null>(null)
  const [claimingNext, setClaimingNext] = useState(false)
  /** True only until the first session+/next boot finishes — never re-armed by refetch. */
  const [loading, setLoading] = useState(true)
  const bootTokenRef = useRef<string | null>(null)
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
  // This screen has its own contextual « ? » help: keep the global shortcuts dialog closed here.
  useEffect(() => claimHelpKey(), [])
  /** Panneau décision en feuille basse (mobile / tablette). */
  const [mobileSheet, setMobileSheet] = useState(false)
  const [internalNoteOpen, setInternalNoteOpen] = useState(false)
  const [deliveryNoteFocus, setDeliveryNoteFocus] = useState(false)
  /** « + Ajouter » popover. Lifted here only to pause background refreshes while it is open. */
  const [addOpen, setAddOpen] = useState(false)
  const addOpenRef = useRef(false)
  useEffect(() => {
    addOpenRef.current = addOpen
  }, [addOpen])
  const [upsellPreview, setUpsellPreview] = useState<UpsellPreview | null>(null)
  const [upsellSummary, setUpsellSummary] = useState<UpsellSummary | null>(null)
  const [endSummary, setEndSummary] = useState<SessionEndSummary | null>(null)
  const [customCallback, setCustomCallback] = useState('')
  const undoToastId = useRef<string | null>(null)
  const tenantSettings: TenantConfirmationSettings | null = confSettingsQ.data ?? null
  const recallWorkHours = useMemo(
    () => (tenantSettings ? { start: tenantSettings.workdayStart, end: tenantSettings.workdayEnd } : null),
    [tenantSettings],
  )
  const [soundOn, setSoundOn] = useState(() => {
    try {
      return storageGet<'0' | '1'>('confirmationSound') !== '0'
    } catch {
      return true
    }
  })
  const [arriveFlash, setArriveFlash] = useState(false)
  const [okFlash, setOkFlash] = useState(false)
  const okFlashTimer = useRef<number | null>(null)
  const motionEnabled = useMotionEnabled()
  const orderRef = useRef<ConfirmationOrderCard | null>(null)
  const scheduleAfterStatusMenuRef = useRef(false)
  const { foreign: orderTabForeign, takeOver: takeOverOrderTab } = useConfirmationOrderTabLock(
    order?.id ?? null,
  )
  const [packLowerPrompt, setPackLowerPrompt] = useState<{
    index: number
    offer: ComputedOffer
    from: number
  } | null>(null)
  const [packLowerReason, setPackLowerReason] = useState('')
  const requestSchedulePanel = useCallback(() => {
    scheduleAfterStatusMenuRef.current = true
  }, [])
  const onStatusMenuChange = useCallback((open: boolean) => {
    setStatusMenuOpen(open)
    if (!open && scheduleAfterStatusMenuRef.current) {
      scheduleAfterStatusMenuRef.current = false
      queueMicrotask(() => setChipPanel('schedule'))
    }
  }, [])
  // The order's carrier (rules by gouvernorat, store, default) and whether it needs a délégation: « Confirmer » waits for it.
  const carrierPreviewQ = useQuery({
    queryKey: queryScope
      ? queryKeys.config.settings(
          queryScope,
          `carrierPreview:${order?.id ?? ''}:${order?.shippingGov ?? ''}:${order?.shippingCity ?? ''}`,
        )
      : ['config', 'settings', 'carrierPreview', 'disabled'],
    queryFn: () => {
      perfMark('carrier', 'start')
      return fetchOrderCarrierPreview(token!, order!.id).finally(() => perfMark('carrier', 'end'))
    },
    enabled: Boolean(token && queryScope && order?.id),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  })
  const livreursQ = useLivreursQuery(token)
  // The address card as the agent sees it (unsaved edits included) decides « Délégation manquante » and Confirmer.
  const {
    addressNow,
    zoneMissing,
    onDraftChange: onAddressDraftChange,
    currentAddress: draftAddressOf,
    flushAddressDraft: flushDraftOf,
  } = useConfirmationAddress(order)
  /** Bumped by D / « Compléter l'adresse »: the address card opens on its place search. */
  const [addressSearchRequest, setAddressSearchRequest] = useState(0)
  const focusAddressSearch = () => setAddressSearchRequest((n) => n + 1)
  /** « Changer de livreur » under « Confirmer » opens the carrier menu of the Livraison card. */
  const [carrierMenuOpen, setCarrierMenuOpen] = useState(false)
  const openCarrierMenu = () => {
    document.querySelector('[data-testid="confirmation-carrier"]')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    setCarrierMenuOpen(true)
  }
  const carrierPreview = carrierPreviewQ.data
  // Same query as the address card's coverage badge (shared cache): the carrier tariff shown under « Livraison client ».
  const feeGov = addressNow?.shippingGov ?? order?.shippingGov ?? ''
  const feeDelegation = addressNow?.shippingCity ?? order?.shippingCity ?? ''
  const carrierFeeQ = useQuery({
    queryKey: queryScope
      ? queryKeys.confirmation.geoSearch(queryScope, { gov: feeGov, delegation: feeDelegation, carrier: carrierPreview?.carrierId ?? '' })
      : ['confirmation', 'geoSearch', 'place', 'off'],
    queryFn: ({ signal }) =>
      fetchGeoPlaceCoverage(token!, { gov: feeGov, delegation: feeDelegation, carrierAccountId: carrierPreview!.carrierId! }, signal),
    enabled: Boolean(token && queryScope && carrierPreview?.carrierId && feeGov && feeDelegation),
    staleTime: 60_000,
  })
  const carrierFee = carrierFeeQ.data?.items[0]?.coverage?.fee ?? null
  /** The order's carrier when it does not deliver the gouvernorat on the card (unsaved edit included). */
  const outOfZoneCarrierFor = (address: AddressValue | null) =>
    address && !zoneBlocks(address) && carrierPreview?.carrierId &&
    livreurUncoveredFor(livreursQ.data?.items, carrierPreview.carrierId, address.shippingGov)
      ? livreurName({ carrierKey: carrierPreview.carrierKey, name: carrierPreview.carrierName }, t)
      : null
  const outOfZoneCarrier = outOfZoneCarrierFor(addressNow)
  const stateRef = useRef<ConfirmationSessionState | null>(null)
  const baseTitleRef = useRef(typeof document !== 'undefined' ? document.title : 'After Lead')
  const [editForm, setEditForm] = useState({
    customerName: '',
    customerPhone: '',
    customerPhone2: '',
    ...EMPTY_ADDRESS,
  })
  const [stockPreview, setStockPreview] = useState<StockPreviewResult | null>(null)
  /** Order + lines the preview was computed for: until it matches the card, the ready-parcel check is still loading. */
  const [stockPreviewFor, setStockPreviewFor] = useState<string | null>(null)
  /** Last known « strict parcel » workspace (PARCEL_ONLY + setting OFF); seeded from cached inventory settings. */
  const [strictParcel, setStrictParcel] = useState<boolean | null>(null)
  const strictParcelFromSettings = invSettingsQ.data
    ? invSettingsQ.data.reservationMode === 'PARCEL_ONLY' && invSettingsQ.data.allowConfirmWithoutParcel !== true
    : null
  const effectiveStrictParcel = strictParcel ?? strictParcelFromSettings
  const applyStockPreview = (key: string | null, res: StockPreviewResult | null) => {
    setStockPreview(res)
    setStockPreviewFor(key)
    if (res) setStrictParcel(res.reservationMode === 'PARCEL_ONLY' && res.allowConfirmWithoutParcel !== true)
  }
  /** Changes only when a line really changes — a refreshed card object alone must not refetch/flash the stock badges. */
  const linesKey = linesKeyOf(order?.lines ?? [])
  const previewKey = order ? stockPreviewKey(order) : null
  const orderStockPreview = order && stockPreviewFor?.startsWith(`${order.id}|`) ? stockPreview : null
  const parcelModeNow = (orderStockPreview?.reservationMode ?? invSettingsQ.data?.reservationMode) === 'PARCEL_ONLY'
  const exactStockPreview = previewKey && stockPreviewFor === previewKey ? stockPreview : null
  // Confirmer stays disabled (skeleton) until this card's ready-parcel check is in — never enabled for a moment.
  const parcelChecking = parcelCheckPending({
    hasLines: Boolean(order?.lines?.length),
    previewFor: stockPreviewFor,
    currentKey: previewKey,
    strictParcel: effectiveStrictParcel,
  })
  // Parcel mode: is a ready bag available for this order's product × quantity? OFF setting + no bag = Confirmer blocked.
  const parcel = parcelConfirmState(exactStockPreview)
  const parcelBlock = parcel?.blocked ? t('confirmationQueue.parcel.blocked', { formats: parcel.formats }) : null
  const parcelBadge = parcel
    ? {
        ready: parcel.ready,
        label: parcel.ready ? t('confirmationQueue.parcel.ready') : t('confirmationQueue.parcel.none'),
        title: parcel.ready
          ? undefined
          : (parcelBlock ?? t('confirmationQueue.parcel.toPrepare', { formats: parcel.formats })),
      }
    : null
  const [includeRelated, setIncludeRelated] = useState(false)
  const [deliveryNote, setDeliveryNote] = useState('')
  const [internalNote, setInternalNote] = useState('')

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
    // Per order only: a line change (new card object) must not wipe what the agent is typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.id])

  useEffect(() => {
    const cur = orderRef.current
    if (!token || !cur?.lines?.length) {
      applyStockPreview(null, null)
      return
    }
    const order = cur
    const key = stockPreviewKey(order)
    const bundled = prefetchBundleRef.current
    if (bundled?.orderId === order.id && justPromotedIdRef.current === order.id) {
      applyStockPreview(key, bundled.stock)
      return
    }
    let cancelled = false
    perfMark('stock', 'start')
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
        if (!cancelled) applyStockPreview(key, res)
      })
      .catch(() => {
        if (!cancelled) applyStockPreview(key, null)
      })
      .finally(() => {
        if (!cancelled) perfMark('stock', 'end')
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, order?.id, linesKey, order?.shippingGov])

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
      // /next no longer carries the N+1 card (it is fetched on its own): keep the one we hold, unless it is now current.
      const served = !res.empty ? res.order?.id : null
      setPrefetch((held) => {
        const fromServer = res.prefetch && !res.empty && !blocked.has(res.prefetch.id) && res.prefetch.lines ? res.prefetch : null
        const keep = fromServer ?? held
        return keep && keep.id !== served && !blocked.has(keep.id) ? keep : null
      })
      if (!res.empty && res.order) {
        if (blocked.has(res.order.id)) {
          // Keep current card when server tries to re-serve a rejected order.
          if (!orderRef.current) setOrder(null)
          return
        }
        const st = res.order.status
        if (st !== 'PENDING' && st !== 'POSTPONED' && !res.order.recallTask) {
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
      setClaimingNext(true)
      perfMark('next', 'start')
      try {
        const res = await fetchConfirmationNext(token)
        applyNextPayload(res, { announce: opts?.announce })
        if (opts?.refreshSession !== false) {
          // Soft: don't block; session counters are bumped locally on outcome.
          void refreshSession()
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : ''
        if (/sortie de file|plus confirmable|déjà en /i.test(msg)) {
          setOrder(null)
          setPrefetch(null)
        } else {
          throw err
        }
      } finally {
        perfMark('next', 'end')
        setClaimingNext(false)
      }
    },
    [token, refreshSession, applyNextPayload],
  )

  /** Fetches (and reserves) N+1 in the background so the next order shows instantly. Never touches the current card. */
  const refillPrefetch = useCallback(async () => {
    if (!token) return
    try {
      const res = await fetchConfirmationPrefetch(token)
      const card = res.order
      const keep =
        card && !rejectBlockRef.current.has(card.id) && card.id !== orderRef.current?.id ? card : null
      setPrefetch((held) => keep ?? (held && held.id !== orderRef.current?.id ? held : null))
    } catch {
      /* non-fatal */
    }
  }, [token])

  // While the agent works on an order, N+1 is loaded in the background (once per current order).
  const prefetchAskedFor = useRef<string | null>(null)
  useEffect(() => {
    if (!order?.id || !token || state?.state !== 'ACTIVE') return
    if (prefetchRef.current && prefetchRef.current.id !== order.id) return
    if (prefetchAskedFor.current === order.id) return
    prefetchAskedFor.current = order.id
    void refillPrefetch()
  }, [order?.id, token, state?.state, refillPrefetch])

  const onQueueSignal = useCallback(async () => {
    const s = stateRef.current
    if (!token || !s || s.state !== 'ACTIVE' || s.session?.pausedAt) {
      await refreshSession()
      return
    }
    if (orderRef.current) {
      // En cours d’appel : maj compteur restantes seulement; a new order may now fill the empty N+1 slot.
      if (!prefetchRef.current) void refillPrefetch()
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
    // Only a real token change re-boots — callback identity churn must never re-show the skeleton.
    if (bootTokenRef.current === token) return
    bootTokenRef.current = token
    let cancelled = false
    setLoading(true)
    confirmationPerfOrigin.t0 = performance.now()
    console.info('[confirmation] boot:start +0ms')
    // Keep the card skeleton until session + first /next resolve (no spinner flash in between).
    void refreshSession()
      .then(async (s) => {
        if (cancelled) return
        setError(null)
        setClaimLoadError(null)
        console.info(
          `[confirmation] session:end +${Math.round(performance.now() - confirmationPerfOrigin.t0)}ms state=${s?.state ?? 'null'}`,
        )
        if (s?.state === 'ACTIVE') {
          try {
            if (!cancelled) setClaimingNext(true)
            perfMark('next', 'start')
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
          } finally {
            if (!cancelled) {
              perfMark('next', 'end')
              setClaimingNext(false)
              setLoading(false)
            }
          }
        } else if (!cancelled) {
          setLoading(false)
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
    // refreshSession / applyNextPayload / t are read from the render that armed this boot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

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
      // « + Ajouter » open: no background refresh until it closes.
      if (addOpenRef.current) return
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
      await flushLineOps()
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

  /**
   * Sends the waiting call results in order. A 4xx (noReadyParcel, validation…) marks its item failed with the
   * server's reason and the next one goes on; failed items are never sent again without « Réessayer ».
   */
  const flushOutcomeRetries = useCallback(async () => {
    if (!token || !queryScope || outcomeRetryFlushing.current) return
    outcomeRetryFlushing.current = true
    try {
      await withOfflineFlushLock(async () => {
      for (let item = nextPendingOutcome(outcomeRetryRef.current); item; item = nextPendingOutcome(outcomeRetryRef.current)) {
        const sent = item
        try {
          const res = await submitConfirmationOutcome(token, sent.body)
          commitOutcomeQueue(abandonPendingOutcome(outcomeRetryRef.current, sent.id))
          rejectBlockRef.current.delete(sent.orderId)
          if (res.undo) {
            scheduleUndo(res.undo.attemptId, t('confirmationQueue.saved'), res.undo.expiresAt)
          }
          if (res.order) applyNextPayload(res)
          else await loadNext({ refreshSession: false })
        } catch (err) {
          const kind = classifyOutcomeError(err)
          const msg =
            kind === 'network'
              ? t('confirmationQueue.sync.networkError')
              : apiMessageText(
                  err instanceof ApiError ? (err.body as ApiMessageSource | null) : null,
                  getAppLocale(),
                  t,
                  err instanceof Error ? err.message : t('confirmationQueue.saveOutcomeFailed'),
                )
          if (kind === 'rejected' && isOrderChangedByOtherError(err)) {
            commitOutcomeQueue(outcomeRetryRef.current.filter((p) => p.orderId !== sent.orderId))
            rejectBlockRef.current.add(sent.orderId)
            const stale =
              orderRef.current?.id === sent.orderId ? orderRef.current : null
            const fresh = stale ? await healOrder(sent.orderId) : null
            const changes =
              stale && fresh ? describeConfirmationOrderChanges(stale, fresh, t) : []
            setOutcomeReject({
              orderId: sent.orderId,
              message: msg,
              lastBody: sent.body,
              changes,
            })
            continue
          }
          commitOutcomeQueue(recordOutcomeAttemptError(outcomeRetryRef.current, sent.id, kind, msg))
          if (kind === 'rejected') {
            rejectBlockRef.current.add(sent.orderId)
            setOutcomeReject({ orderId: sent.orderId, message: msg, lastBody: sent.body })
            continue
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
      })
    } finally {
      outcomeRetryFlushing.current = false
    }
  }, [token, queryScope, t, loadNext, applyNextPayload, commitOutcomeQueue])

  function retryOutcome(id: string) {
    commitOutcomeQueue(retryPendingOutcome(outcomeRetryRef.current, id))
    void flushOutcomeRetries()
  }

  function abandonOutcome(id: string) {
    const item = outcomeRetryRef.current.find((i) => i.id === id)
    if (item) {
      rejectBlockRef.current.delete(item.orderId)
      setOutcomeReject((r) => (r?.orderId === item.orderId ? null : r))
    }
    const next = abandonPendingOutcome(outcomeRetryRef.current, id)
    commitOutcomeQueue(next)
    if (!next.length) setSyncListOpen(false)
  }

  async function onOutcome(
    outcome: CallOutcome,
    extra?: {
      reason?: string
      recallPreset?: RecallPreset
      callbackAt?: string
      confirmStatus?: ConfirmStatusTarget
      deliverySchedule?: DeliverySchedule
    },
  ) {
    if (!token || !order || orderTabForeign) return
    if (order.recallTask) return
    if (outcomeInflightRef.current.has(order.id)) return
    // Never confirm without gouvernorat + délégation (the address card is already open on the missing field).
    // The card as the agent sees it counts: a délégation picked but not saved yet is saved just below.
    if (outcome === 'confirmed' && zoneBlocks(currentAddress(order))) {
      toast.error(t('confirmationQueue.zoneRequired'))
      return
    }
    if (outcome === 'confirmed' && zipInvalid(currentAddress(order).shippingZip)) {
      toast.error(t('confirmationQueue.address.zipInvalid'))
      return
    }
    // The carrier does not deliver there: change the carrier (or the place) first, never confirm silently.
    const uncoveredBy = outcome === 'confirmed' ? outOfZoneCarrierFor(currentAddress(order)) : null
    if (uncoveredBy) {
      toast.error(t('confirmationQueue.block.outOfZone', { carrier: uncoveredBy }))
      openCarrierMenu()
      return
    }
    // No ready parcel and « Confirmer sans colis prêt » is OFF: blocked (the server rejects it too). The other call
    // results (rappeler, injoignable, annulée…) are never blocked.
    if (outcome === 'confirmed' && parcelBlock) {
      toast.error(parcelBlock)
      return
    }
    if (outcome === 'confirmed' && parcelChecking) return
    // Never confirm an empty order (the server rejects it too).
    if (outcome === 'confirmed' && orderRef.current && orderRef.current.lines.length === 0) {
      toast.error(t('confirmationQueue.emptyOrderHint'))
      return
    }
    outcomeInflightRef.current.add(order.id)
    // Unsaved address edits go with the outcome (saved first); a failed save keeps the card and sends nothing.
    if (!(await flushAddressDraft())) {
      outcomeInflightRef.current.delete(order.id)
      return
    }
    // Pending line changes first: the card (and its updatedAt) must be current for the outcome.
    if (lineOpsRef.current.size > 0) {
      await flushLineOps()
      if (outcome === 'confirmed' && (orderRef.current?.lines.length ?? 0) === 0) {
        outcomeInflightRef.current.delete(order.id)
        toast.error(t('confirmationQueue.emptyOrderHint'))
        return
      }
    }
    const current = orderRef.current?.id === order.id ? orderRef.current : order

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
      ...(extra?.deliverySchedule ? { deliverySchedule: extra.deliverySchedule } : {}),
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
        if (bundled?.orderId === nextCard.id) {
          applyStockPreview(stockPreviewKey(nextCard), bundled.stock)
          setUpsellPreview(bundled.upsell ?? null)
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
        commitOutcomeQueue(
          outcomeRetryRef.current.filter((p) => p.clientMutationId !== clientMutationId && p.orderId !== current.id),
        )
        setOutcomeReject(null)
        if (res.undo) {
          const confirmKey = extra?.confirmStatus
            ? CONFIRM_STATUS_OPTIONS.find((o) => o.id === extra.confirmStatus)?.label
            : undefined
          const outcomeKey = confirmKey ?? OUTCOME_LABEL_KEYS[outcome]
          scheduleUndo(
            res.undo.attemptId,
            extra?.deliverySchedule
              ? t('scheduledDelivery.toast.confirmed', { date: shortDate(extra.deliverySchedule.date) })
              : outcomeKey
                ? t(outcomeKey)
                : outcome,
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
          applyStockPreview(stockPreviewKey(current), bundled.stock)
          setUpsellPreview(bundled.upsell)
        }

        const network = classifyOutcomeError(err) === 'network'

        if (network) {
          // Persist for offline retry — badge only for network failures.
          const pendingItem: PendingOutcomeItem = {
            id: `${current.id}-${clientMutationId}`,
            clientMutationId,
            orderId: current.id,
            sessionId: stateRef.current?.session?.id,
            tenantId: queryScope?.tenantId,
            userId: queryScope?.userId,
            body,
            savedAt: new Date().toISOString(),
            orderRef: formatOrderRef(current.externalNumber, current.id),
            status: 'pending',
            lastError: t('confirmationQueue.sync.networkError'),
            retryCount: 0,
          }
          commitOutcomeQueue([...outcomeRetryRef.current.filter((p) => p.orderId !== current.id), pendingItem])
          toast.error(t('confirmationQueue.outcomeNotSaved'), {
            action: {
              label: t('confirmationQueue.retry'),
              onClick: () => void flushOutcomeRetries(),
            },
          })
        } else {
          const msg = apiMessageText(
            err instanceof ApiError ? (err.body as ApiMessageSource | null) : null,
            getAppLocale(),
            t,
            err instanceof Error ? err.message : t('confirmationQueue.saveOutcomeFailed'),
          )
          commitOutcomeQueue(
            outcomeRetryRef.current.filter((p) => p.orderId !== current.id && p.clientMutationId !== clientMutationId),
          )
          rejectBlockRef.current.add(current.id)
          if (isOrderChangedByOtherError(err)) {
            const fresh = await healOrder(current.id)
            const changes = fresh
              ? describeConfirmationOrderChanges(current, fresh, t)
              : []
            setOutcomeReject({ orderId: current.id, message: msg, lastBody: body, changes })
          } else {
            setOutcomeReject({ orderId: current.id, message: msg, lastBody: body })
          }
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

  /** « Rappel avant envoi »: OK, envoyer / Décaler la date / Annuler, then the next card. */
  async function onRecallOutcome(outcome: RecallOutcome, date?: string) {
    if (!token || !order) return
    const day = date ?? order.deliveryNotBefore ?? ''
    await run(async () => {
      const res = await submitRecallOutcome(token, { outcome, ...(date ? { date } : {}) })
      toast.success(
        outcome === 'cancel'
          ? t('scheduledDelivery.recall.done.cancelled')
          : t(outcome === 'reschedule' ? 'scheduledDelivery.recall.done.rescheduled' : 'scheduledDelivery.recall.done.ok', {
              date: shortDate(day),
            }),
      )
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
    if (thenConfirm && zoneBlocks(editForm)) {
      toast.error(t('confirmationQueue.zoneRequired'))
      return
    }
    if (zoneEditInvalid(toAddressValue(order), editForm) || zipInvalid(editForm.shippingZip)) return
    const before = order
    const address = addressPatch(toAddressValue(order), editForm)
    const optimistic: ConfirmationOrderCard = {
      ...order,
      customerName: editForm.customerName,
      ...address,
    }
    // The card updates in place right away; the server copy replaces it when the PATCH returns.
    setOrder(optimistic)
    orderRef.current = optimistic
    setEditOpen(false)
    if (!thenConfirm) setConfirmThenSave(false)
    let saved = false
    await run(async () => {
      try {
        await flushLineOps() // the cart changed from the sheet must be on the server before the card is replaced
        const res = await patchConfirmationOrder(token, order.id, {
          customerName: editForm.customerName,
          customerPhone: editForm.customerPhone,
          customerPhone2: editForm.customerPhone2 || null,
          ...address,
        })
        if (orderRef.current?.id === res.order.id) {
          setOrder(res.order)
          orderRef.current = res.order
        }
        saved = true
      } catch (err) {
        if (orderRef.current?.id === before.id) {
          setOrder(before)
          orderRef.current = before
          setEditOpen(true)
        }
        throw err
      }
    })
    if (saved && thenConfirm) await onOutcome('confirmed')
  }

  function openEdit(forConfirm = false) {
    if (!order) return
    setEditForm({
      customerName: order.customerName,
      customerPhone: order.phoneE164 || order.phone,
      customerPhone2: order.phone2E164 || order.phone2 || '',
      ...(addressNow ?? toAddressValue(order)),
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
    if (!token || !order || orderTabForeign) return
    await run(async () => {
      const res = await patchConfirmationOrder(token, order.id, patch)
      if (res.order) setOrder(res.order)
    })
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

  // ——— Cart lines: optimistic, serialized, never dims the page ———
  // A line change updates the card (lines + totals) at once; the server card replaces it only when no other line
  // change is waiting, so a fast « +2 unités, +3 unités » never flickers. Only the affected line shows a spinner.
  const queryClient = useQueryClient()
  const lineOpsRef = useRef(new Set<Promise<unknown>>())
  const upsellProposedFor = useRef<string | null>(null)

  const lineMutationsInFlight = () => queryClient.isMutating({ mutationKey: LINE_MUTATION_KEY })

  function setLocalOrder(next: ConfirmationOrderCard) {
    orderRef.current = next
    setOrder(next)
  }

  /** The server card wins when no other line change is still in flight. */
  function applyServerCard(card: ConfirmationOrderCard) {
    if (orderRef.current?.id !== card.id) return
    // The store label never disappears when a card without it (fast path) replaces one that had it.
    const next = card.boutique ? card : { ...card, boutique: orderRef.current.boutique ?? card.boutique }
    setLocalOrder(next)
  }

  /** After a failed change while others are queued: reload the card instead of guessing a rollback. */
  async function healOrder(orderId: string): Promise<ConfirmationOrderCard | null> {
    if (!token) return null
    try {
      const res = await fetchConfirmationNext(token)
      if (!res.empty && res.order?.id === orderId) {
        applyServerCard(res.order)
        return res.order
      }
    } catch {
      /* the next change or outcome re-syncs */
    }
    return orderRef.current?.id === orderId ? orderRef.current : null
  }

  function lineErrorText(err: unknown) {
    return err instanceof Error && err.message ? err.message : t('common.error')
  }

  const addLineMutation = useMutation({
    mutationKey: LINE_MUTATION_KEY,
    scope: { id: 'confirmation-lines' },
    mutationFn: (v: { orderId: string; variantId: string; units: number; line: CartLineView }) =>
      patchConfirmationOrder(token!, v.orderId, { addOffer: { variantId: v.variantId, units: v.units } }),
    onMutate: (v) => {
      const cur = orderRef.current
      if (!cur || cur.id !== v.orderId) return { prev: null }
      setLocalOrder(withDiscountTotals(cur, [...cur.lines, v.line]))
      return { prev: cur }
    },
    onSuccess: (res, v) => {
      if (res.order && res.order.id === v.orderId && lineMutationsInFlight() <= 1) applyServerCard(res.order)
    },
    onError: (err, v, ctx) => {
      toast.error(lineErrorText(err))
      if (lineMutationsInFlight() <= 1 && ctx?.prev && orderRef.current?.id === v.orderId) setLocalOrder(ctx.prev)
      else void healOrder(v.orderId)
    },
  })

  const removeLineMutation = useMutation({
    mutationKey: LINE_MUTATION_KEY,
    scope: { id: 'confirmation-lines' },
    mutationFn: (v: { orderId: string; index: number; line: CartLine }) =>
      patchConfirmationOrder(token!, v.orderId, { removeLine: { lineIndex: v.index } }),
    onSuccess: (res, v) => {
      if (res.order && res.order.id === v.orderId && lineMutationsInFlight() <= 1) applyServerCard(res.order)
    },
    onError: (err, v) => {
      toast.error(lineErrorText(err))
      // Not removed on the server: put the line back.
      const cur = orderRef.current
      if (cur && cur.id === v.orderId) {
        const lines = [...cur.lines]
        lines.splice(Math.min(v.index, lines.length), 0, v.line)
        setLocalOrder(withDiscountTotals(cur, lines))
      }
    },
  })

  const offerChangeMutation = useMutation({
    mutationKey: LINE_MUTATION_KEY,
    scope: { id: 'confirmation-lines' },
    mutationFn: (v: {
      orderId: string
      index: number
      units: number
      reason?: string
      prev: ConfirmationOrderCard
    }) =>
      patchConfirmationOrder(token!, v.orderId, {
        offerChange: {
          lineIndex: v.index,
          units: v.units,
          ...(v.reason ? { reason: v.reason } : {}),
        },
      }),
    onSuccess: (res, v) => {
      if (res.order && res.order.id === v.orderId && lineMutationsInFlight() <= 1) applyServerCard(res.order)
    },
    onError: (err, v) => {
      toast.error(lineErrorText(err))
      // Roll back the optimistic pack; never call /next on a 409 lock miss (that would reclaim and enable a rewrite).
      if (orderRef.current?.id === v.orderId) setLocalOrder(v.prev)
      if (err instanceof ApiError && err.status === 409) return
      void healOrder(v.orderId)
    },
  })

  const addressMutation = useMutation({
    mutationKey: LINE_MUTATION_KEY,
    scope: { id: 'confirmation-lines' },
    mutationFn: (v: { orderId: string; patch: AddressPatch }) => patchConfirmationOrder(token!, v.orderId, v.patch),
    onMutate: (v) => {
      const cur = orderRef.current
      if (!cur || cur.id !== v.orderId) return { prev: null }
      const prev: Partial<ConfirmationOrderCard> = {}
      const next: Partial<ConfirmationOrderCard> = {}
      for (const [k, val] of Object.entries(v.patch) as Array<[keyof AddressPatch, string]>) {
        Object.assign(prev, { [k]: cur[k] })
        Object.assign(next, { [k]: k === 'shippingGov' ? val || null : val })
      }
      setLocalOrder({ ...cur, ...next })
      return { prev }
    },
    onSuccess: (res, v) => {
      if (res.order && res.order.id === v.orderId && lineMutationsInFlight() <= 1) applyServerCard(res.order)
    },
    onError: (err, v, ctx) => {
      toast.error(lineErrorText(err))
      const cur = orderRef.current
      if (ctx?.prev && cur && cur.id === v.orderId) setLocalOrder({ ...cur, ...ctx.prev })
    },
  })

  function trackLineOp(p: Promise<unknown>) {
    const q = p.catch(() => undefined)
    lineOpsRef.current.add(q)
    void q.finally(() => lineOpsRef.current.delete(q))
    return q
  }

  /** Waits for every pending line change (before an outcome / any save that reads the card). */
  async function flushLineOps() {
    while (lineOpsRef.current.size) await Promise.all([...lineOpsRef.current])
  }

  /**
   * Delete: PATCH leave on the click (never from a toast timer / effect). « Annuler » is another click that
   * re-adds the line when it has a variantId.
   */
  function removeLine(index: number) {
    const cur = orderRef.current
    if (!token || !cur || orderTabForeign) return
    const line = cur.lines[index]
    if (!line) return
    const prevPreview = stockPreview
    const orderId = cur.id
    setLocalOrder(withDiscountTotals(cur, cur.lines.filter((_, i) => i !== index)))
    setStockPreview((sp) =>
      sp
        ? {
            ...sp,
            lines: sp.lines
              .filter((l) => l.index !== index)
              .map((l) => (l.index > index ? { ...l, index: l.index - 1 } : l)),
          }
        : sp,
    )
    void trackLineOp(removeLineMutation.mutateAsync({ orderId, index, line }))
    toast.success(t('confirmationQueue.line.removed'), {
      durationMs: LINE_UNDO_MS,
      action: {
        label: t('confirmationQueue.undo'),
        onClick: () => {
          const now = orderRef.current
          if (!now || now.id !== orderId) return
          if (!line.variantId) {
            setStockPreview(prevPreview)
            void healOrder(orderId)
            return
          }
          const restore: CartLineView = { ...line, pending: true }
          void trackLineOp(
            addLineMutation.mutateAsync({
              orderId,
              variantId: line.variantId,
              units: line.quantity,
              line: restore,
            }),
          )
        },
      },
    })
  }

  /** Offer chip of a line: only after a click/key (never on mount). Shopify unit lowers ask for a reason first. */
  function changeLineOffer(index: number, offer: ComputedOffer) {
    if (!token || !orderRef.current || orderTabForeign) return
    const cur = orderRef.current
    const old = cur?.lines[index]
    if (!cur || !old) return
    if (offer.units === old.quantity) return
    const shopifyLower =
      String(cur.source ?? '').toLowerCase() === 'shopify' && offer.units < old.quantity
    if (shopifyLower) {
      setPackLowerPrompt({ index, offer, from: old.quantity })
      setPackLowerReason('')
      return
    }
    applyLineOffer(index, offer)
  }

  function applyLineOffer(index: number, offer: ComputedOffer, reason?: string) {
    if (!token || !orderRef.current || orderTabForeign) return
    const cur = orderRef.current
    const old = cur?.lines[index]
    if (!cur || !old) return
    const prev = cur
    const others = cur.lines.filter((_, i) => i !== index)
    const tag = lineSourceTag(old.productId, offer.units, others, cur.originalUnits)
    const { source: _previousTag, ...rest } = old as CartLineView
    const line: CartLineView = {
      ...rest,
      quantity: offer.units,
      discountPct: offer.discountPct,
      ...(tag ? { source: tag } : {}),
      pending: true,
    }
    setLocalOrder(withDiscountTotals(cur, cur.lines.map((l, i) => (i === index ? line : l))))
    void trackLineOp(
      offerChangeMutation.mutateAsync({
        orderId: cur.id,
        index,
        units: offer.units,
        ...(reason ? { reason } : {}),
        prev,
      }),
    )
  }

  /** « + Ajouter »: one product with one of its offers, as a NEW line (3 units + 2 units = 5, one bag each). */
  function addProduct(pick: AddProductPick) {
    if (!token || !orderRef.current || orderTabForeign) return
    const cur = orderRef.current
    if (!cur) return
    const line: CartLineView = {
      title: pick.title,
      variantTitle: pick.variantTitle,
      quantity: pick.units,
      unitPrice: pick.unitPrice,
      imageUrl: pick.imageUrl,
      lineTotal: pick.units * pick.unitPrice,
      discountPct: pick.discountPct,
      variantId: pick.variantId,
      productId: pick.productId,
      mappingStatus: 'MAPPED',
      // Same rule as the server (product ordered: tag only when it holds more units than ordered).
      ...(() => {
        const tag = lineSourceTag(pick.productId, pick.units, cur.lines, cur.originalUnits)
        return tag ? { source: tag } : {}
      })(),
      // Marks the optimistic line (spinner) until the server card replaces it.
      pending: true,
    } as CartLineView
    void trackLineOp(addLineMutation.mutateAsync({ orderId: cur.id, variantId: pick.variantId, units: pick.units, line }))
    void recordUpsellOfferEvent(token, {
      orderId: cur.id,
      outcome: 'ACCEPTED',
      kind: pick.upsell ? 'BIGGER_PACK' : 'COMPLEMENT',
      resultVariantId: pick.variantId,
      priceAfter: pick.unitPrice,
    }).catch(() => undefined)
  }

  // Opening « + Ajouter » counts as the offer being proposed (upsell funnel), once per order.
  useEffect(() => {
    if (!addOpen || !token || !order?.id || upsellProposedFor.current === order.id) return
    upsellProposedFor.current = order.id
    void markUpsellOfferProposed(token, order.id).catch(() => undefined)
    void recordUpsellOfferEvent(token, { orderId: order.id, outcome: 'PROPOSED', kind: 'COMPLEMENT' }).catch(() => undefined)
  }, [addOpen, token, order?.id])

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
      // Previews already applied in onOutcome from prefetch bundle.
      justPromotedIdRef.current = null
      prefetchBundleRef.current = null
      return
    }
    let cancelled = false
    const id = window.setTimeout(() => {
      perfMark('upsell', 'start')
      void fetchUpsellPreview(token, order.id)
        .then((p) => {
          if (!cancelled) setUpsellPreview(p)
        })
        .catch(() => {
          if (!cancelled) setUpsellPreview(null)
        })
        .finally(() => {
          if (!cancelled) perfMark('upsell', 'end')
        })
    }, 200)
    return () => {
      cancelled = true
      window.clearTimeout(id)
    }
  }, [token, order?.id, linesKey])

  /** Inline address edit: the card changes at once, the page never dims; the server card wins when nothing else is queued. */
  function saveAddress(patch: AddressPatch): Promise<unknown> {
    const cur = orderRef.current
    if (!token || !cur) return Promise.resolve()
    const p = addressMutation.mutateAsync({ orderId: cur.id, patch })
    void trackLineOp(p)
    return p
  }

  /** The address of this card as the agent sees it: unsaved edits of the address card first. */
  function currentAddress(o: ConfirmationOrderCard): AddressValue {
    return draftAddressOf(orderRef.current?.id === o.id ? orderRef.current : o)
  }

  /** Saves what the address card still holds unsaved. False when the save failed (the error toast is already shown). */
  function flushAddressDraft(): Promise<boolean> {
    const cur = orderRef.current
    return cur ? flushDraftOf(cur, saveAddress) : Promise.resolve(true)
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // Échap ferme d’abord les chips / menus, même depuis un champ.
      if (e.key === 'Escape') {
        // First Esc closes Radix pops; then chip/status menus; drawer waits for a later Esc.
        if (hasOpenAlPop()) return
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
      // « Livrer plus tard » panel: its own keys (1–5, Entrée).
      if (chipPanel === 'schedule' && (/^[0-9]$/.test(e.key) || e.key === 'Enter')) return
      // « Rappel avant envoi »: only its three actions (on the card), Passer and the phone copy.
      if (order.recallTask) {
        const key = e.key.toLowerCase()
        if (key === 'p') {
          e.preventDefault()
          void onSkip()
        } else if (e.code === 'Space') {
          e.preventDefault()
          copyPhone()
        }
        return
      }

      // Menu ouvert (statut / rappel) ou motifs affichés : un chiffre choisit l’option.
      if (
        /^[0-9]$/.test(e.key) &&
        (chipPanel !== 'none' || recallMenuOpen || statusMenuOpen)
      ) {
        e.preventDefault()
        const n = Number(e.key)
        if (statusMenuOpen) {
          const opt = confirmStatusOptions(parcelModeNow)[n - 1]
          if (opt?.id === 'SCHEDULED') {
            requestSchedulePanel()
            onStatusMenuChange(false)
          } else if (opt) {
            void onOutcome('confirmed', { confirmStatus: opt.id })
          }
        } else if (recallMenuOpen) {
          const chip = RECALL_CHIPS[n - 1]
          if (chip && !recallChipView(chip, recallWorkHours).hidden) void fireRecallChip(chip)
        } else if (chipPanel === 'cancel') {
          const chip = CANCEL_CHIPS.find((c) => c.key === e.key)
          if (chip) void onOutcome(chip.outcome, { reason: chip.reason })
        }
        return
      }

      // Entrée ouvre le menu des statuts quand aucun champ n’a le focus
      // (menu ouvert : Entrée est laissé au menu pour valider l’item focalisé).
      if (e.key === 'Enter') {
        if (statusMenuOpen) return
        e.preventDefault()
        if (zoneMissing || outOfZoneCarrier || parcelBlock || parcelChecking) return
        setStatusMenuOpen(true)
        setRecallMenuOpen(false)
        setChipPanel('none')
        setRecallCustom(false)
        return
      }
      const k = e.key.toLowerCase()
      if (k === 'c') {
        e.preventDefault()
        // No gouvernorat / délégation yet: « Confirmer » is disabled, so the shortcut does nothing.
        if (zoneMissing || parcelBlock || parcelChecking) return
        // Out of the carrier's zone: say why (the reason under « Confirmer ») and open the carrier menu.
        if (outOfZoneCarrier) {
          openCarrierMenu()
          return
        }
        setStatusMenuOpen((v) => !v)
        setRecallMenuOpen(false)
        setChipPanel('none')
        setRecallCustom(false)
      } else if (k === 'd') {
        e.preventDefault()
        focusAddressSearch()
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
  }, [order, state?.state, busy, chipPanel, recallMenuOpen, statusMenuOpen, zoneMissing, outOfZoneCarrier, parcelBlock, parcelChecking, parcelModeNow])

  if (loading || !state) {
    if (error && !loading) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-3 p-4" style={dtFont}>
          <div className="max-w-lg rounded-lg border-0 bg-critical-soft px-3 py-2 text-body-md text-critical-strong">
            <p>{error}</p>
            <p className="mt-1 text-body-sm opacity-80">{t('confirmationQueue.reconnecting')}</p>
          </div>
          <Spinner className="text-content-secondary" />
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

  const progressPct = Math.min(1, stats.dailyGoal > 0 ? stats.processedInSession / stats.dailyGoal : 0)

  return (
    <div className="flex h-full min-h-0 flex-col bg-card" style={dtFont}>
      <header className="sticky top-0 z-10 flex h-[52px] shrink-0 items-center gap-2 overflow-x-auto border-b border-surface-border-subtle bg-card px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden max-md:px-3 dark:border-white/[0.06]">
        <div className="flex min-w-0 items-center gap-2 font-semibold text-foreground">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-[#2f6fde] text-delta font-semibold text-white">
            {agentInitials(state.agent.name)}
          </span>
          <span className="truncate">{state.agent.name}</span>
          {user?.membershipRole === 'AGENT' ? (
            <span className="text-badge font-normal text-muted-foreground">{t('confirmationQueue.agentBadge')}</span>
          ) : null}
        </div>

        <span className="ms-2 flex min-w-0 items-center gap-2 text-body-md text-muted-foreground">
          <span
            className="hidden h-[6px] w-[160px] overflow-hidden rounded-full bg-fill-active md:block"
            role="progressbar"
            aria-valuenow={stats.processedInSession}
            aria-valuemin={0}
            aria-valuemax={stats.dailyGoal || undefined}
            title={t('confirmationQueue.stat.todayTitle', {
              processed: stats.processedToday ?? 0,
              confirmed: stats.confirmedToday,
            })}
          >
            <span
              className="motion-progress-fill block h-full w-full rounded-full bg-foreground"
              style={{ transform: `scaleX(${progressPct})` }}
            />
          </span>
          <span className="truncate tabular-nums">
            {t('confirmationQueue.session.progress', {
              processed: stats.processedInSession,
              goal: stats.dailyGoal,
            })}
          </span>
        </span>

        <span className={cn(sessionStatChip, 'max-md:hidden')} title={t('confirmationQueue.stat.confirmedTitle')}>
          <Check className="size-3.5 text-muted-foreground" aria-hidden />
          <span className="font-semibold text-foreground tabular-nums">
            <TweenNumber value={stats.confirmedInSession} />
          </span>
          {t('confirmationQueue.stat.confirmed')}
        </span>
        <span className={cn(sessionStatChip, 'max-md:hidden')}>
          <span className="font-semibold text-foreground tabular-nums">
            <TweenNumber value={stats.waiting} />
          </span>
          {t('confirmationQueue.stat.remaining')}
        </span>

        <PendingSyncChip
          items={pendingOutcomes}
          open={syncListOpen}
          onOpenChange={setSyncListOpen}
          onRetry={retryOutcome}
          onAbandon={abandonOutcome}
        />

        <span className="min-w-2 flex-1" />

        <ResponsiveHeaderActions
          primary={
            state.state === 'NO_SESSION' || state.state === 'ENDED' ? (
              <Button
                type="button"
                size="sm"
                disabled={busy || state.callHoursOpen === false}
                title={state.callHoursOpen === false ? closedLabel : undefined}
                onClick={() => void onStart()}
                className="h-9"
              >
                <Play className="size-3.5" />
                {t('confirmationQueue.session.start')}
              </Button>
            ) : paused ? (
              <Button
                type="button"
                size="sm"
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
                  <Button type="button" size="sm" variant="outline" disabled={busy}>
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
            )
          }
          overflow={[
            {
              id: 'points',
              label: t('confirmationQueue.points.monthShort', {
                n: Math.round(upsellSummary?.monthValidated ?? 0),
              }),
              onSelect: () => navigate('/app/orders/mes-points'),
            },
            {
              id: 'sound',
              label: soundOn ? t('confirmationQueue.sound.on') : t('confirmationQueue.sound.off'),
              onSelect: () => {
                setSoundOn((v) => {
                  const next = !v
                  try {
                    storageSet('confirmationSound', next ? '1' : '0')
                  } catch {
                    /* ignore */
                  }
                  if (next) playNewOrderChime()
                  return next
                })
              },
            },
            {
              id: 'help',
              label: t('confirmationQueue.shortcutsButton'),
              onSelect: () => setHelpOpen(true),
            },
            ...(state.state !== 'NO_SESSION' && state.state !== 'ENDED'
              ? [
                  {
                    id: 'end',
                    label: t('confirmationQueue.session.end'),
                    disabled: busy,
                    onSelect: () => {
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
                    },
                  },
                ]
              : []),
          ]}
          desktop={
            <div className="flex flex-wrap items-center gap-2">
              {upsellSummary ? (
                <Link
                  to="/app/orders/mes-points"
                  className={sessionStatChip}
                  title={t('upsell.points.myPoints')}
                >
                  {t('confirmationQueue.points.monthShort', {
                    n: Math.round(upsellSummary.monthValidated),
                  })}
                </Link>
              ) : (
                <span className={sessionStatChip}>
                  {t('confirmationQueue.points.monthShort', { n: 0 })}
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  setSoundOn((v) => {
                    const next = !v
                    try {
                      storageSet('confirmationSound', next ? '1' : '0')
                    } catch {
                      /* ignore */
                    }
                    if (next) playNewOrderChime()
                    return next
                  })
                }}
                className="inline-flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-surface-hover"
                title={
                  soundOn ? t('confirmationQueue.sound.on') : t('confirmationQueue.sound.off')
                }
              >
                {soundOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
              </button>
              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                className="inline-flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-surface-hover"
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
                    variant="outline"
                    disabled={busy}
                    className="text-critical-strong dark:text-[#ff8a80]"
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
                    {t('confirmationQueue.session.end')}
                  </Button>
                </>
              )}
            </div>
          }
        />
      </header>

      {error ? (
        <div className="mx-4 mt-3 rounded-lg border-0 bg-critical-soft px-3 py-2 text-body-md text-critical-strong">
          <p>{error}</p>
          {claimLoadError === 'network' ? (
            <p className="mt-1 text-body-sm opacity-80">{t('confirmationQueue.reconnecting')}</p>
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
          <Pause className="mb-3 size-8 text-content-secondary" />
          <p className={cn('text-heading-lg', dt.primary)}>{t('confirmationQueue.paused.title')}</p>
          <p className={cn('mt-1 text-heading-md', dt.secondary)}>
            {t('confirmationQueue.paused.waiting', { count: stats.waiting })}
          </p>
        </div>
      ) : !order && claimingNext && !idle ? (
        <ConfirmationQueueSkeleton />
      ) : !order ? (
        <QueueIdlePanel
          idle={idle}
          waiting={stats.waiting}
          nextCallbackAt={stats.nextCallbackAt}
          nextCallbackRef={stats.nextCallbackRef}
          hasConnectedStore={stats.hasConnectedStore}
          closedLabel={closedLabel}
          busy={busy}
          claiming={claimingNext}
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
        <div className="grid min-h-0 flex-1 grid-cols-1 items-start gap-3 overflow-hidden px-4 pt-3 pb-[76px] lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[minmax(0,1fr)] lg:items-stretch lg:gap-x-[16px] lg:pb-4 min-[1280px]:lg:grid-cols-[minmax(0,1fr)_420px]">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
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
                // -m-[8px] + p-[8px]: the scroll box keeps 8px around the cards so their ring / glow is never clipped.
                '-m-[8px] flex min-h-0 flex-col gap-[12px] overflow-auto p-[8px] transition-shadow duration-500',
                arriveFlash && 'rounded-xl ring-2 ring-emerald-400/80 shadow-[0_0_0_4px_rgba(52,211,153,0.15)]',
              )}
            >
            {orderTabForeign ? (
              <div className="rounded-[20px] border-0 bg-info-soft px-3 py-2.5 text-body-md text-info-strong shadow-card">
                <p className="font-medium">{t('confirmationQueue.tabLock.title')}</p>
                <p className="mt-1 text-body-sm">{t('confirmationQueue.tabLock.hint')}</p>
                <Button type="button" size="sm" className="mt-2" onClick={takeOverOrderTab}>
                  {t('confirmationQueue.tabLock.resume')}
                </Button>
              </div>
            ) : null}
            {outcomeReject && outcomeReject.orderId === order.id ? (
              <div className="rounded-[20px] border-0 bg-warning-soft px-3 py-2.5 text-body-md text-warning-strong shadow-card">
                <p className="font-medium">{t('confirmationQueue.outcomeRejectedTitle')}</p>
                <p className="mt-1">{outcomeReject.message}</p>
                {outcomeReject.changes && outcomeReject.changes.length > 0 ? (
                  <ul className="mt-2 list-disc space-y-0.5 ps-4 text-body-sm">
                    {outcomeReject.changes.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                ) : null}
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
                        deliverySchedule: body.deliverySchedule,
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

            <div
              className={cn(
                'flex flex-col gap-[12px]',
                orderTabForeign && 'pointer-events-none select-none opacity-80',
              )}
            >
              {order.boutique?.confirmationScript ? (
                <details className={cn(confirmShellCard, 'text-body-md')}>
                  <summary className="cursor-pointer font-medium text-content-secondary">
                    {t('confirmationQueue.storeScript')}
                  </summary>
                  <p className="mt-1.5 whitespace-pre-wrap text-content" dir="auto">
                    {order.boutique.confirmationScript}
                  </p>
                </details>
              ) : null}
              <CustomerAddressBlock
                key={order.id}
                layout="confirmation"
                order={order}
                requireDelegation
                onSave={saveAddress}
                onDraftChange={onAddressDraftChange}
                carrierAccountId={carrierPreview?.carrierId ?? null}
                focusAddressSearch={addressSearchRequest}
                statusLabel={orderStatusLabel(order.status)}
                statusApi={order.status}
                createdAgo={timeAgo(order.createdAt)}
                attemptLine={`${order.attemptCount}/${order.maxAttempts ?? 5} ${t('confirmationQueue.meta.noAnswer')}`}
                parcelBadge={parcelBadge}
                onHistoryClick={() => {
                  const cards = [...document.querySelectorAll<HTMLElement>('[data-testid="call-history"]')]
                  cards.find((el) => el.offsetParent !== null)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
                }}
              />

              {(order.phoneOrdersIn48h?.count ?? 0) > 1 || order.probableDuplicate ? (
                <div
                  role="alert"
                  className="rounded-lg border-0 bg-warning-soft px-3 py-2 text-body-md text-warning-strong"
                >
                  <span className="font-medium">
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
                <div className="rounded-lg border-0 bg-warning-soft/80 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-md">
                    <span className="font-medium text-warning-strong">
                      {t('confirmationQueue.related.title')}
                    </span>
                    {order.relatedOrders!.map((r) => (
                      <span key={r.id} className="tabular-nums text-warning-strong">
                        {formatOrderRef(r.externalNumber, r.id)} · {r.total} {r.currency}
                      </span>
                    ))}
                    <label className="ms-auto inline-flex items-center gap-1.5 text-label">
                      <input
                        type="checkbox"
                        checked={includeRelated}
                        onChange={(e) => setIncludeRelated(e.target.checked)}
                        className="size-4 accent-inverse"
                      />
                      {t('confirmationQueue.related.applyAll', { count: (order.relatedCount ?? 0) + 1 })}
                    </label>
                  </div>
                </div>
              ) : null}

              {/* Panier */}
              {(() => {
                // Channel discount (EasySell / Shopify quantity offers): lines are at the pre-discount unit price, the total is net.
                const cod = resolveCodTotal({ total: order.total, shippingFee: order.shippingFee })
                const discount = resolveOrderDiscount({ linesSubtotal: order.subtotal, fee: cod.fee, codTotal: cod.total })
                const parcelMode =
                  (orderStockPreview?.reservationMode ?? invSettingsQ.data?.reservationMode) === 'PARCEL_ONLY'
                return (
                  <>
                  <span className={confirmShellCard}>
                  <OrderLinesEditor
                    key={order.id}
                    variant="confirmation"
                    lineBadgeAsBadge
                    token={token}
                    currency={order.currency}
                    lines={order.lines ?? []}
                    totals={{
                      subtotal: order.subtotal,
                      discount,
                      discountLabel: translateDiscountLabel(order.discountLabel, t),
                      fee: cod.fee,
                      total: cod.total,
                    }}
                    onChangeOffer={changeLineOffer}
                    importedFrom={channelLabel(order)}
                    canDefinePacks={canDefinePacks}
                    onRemove={removeLine}
                    onAdd={addProduct}
                    onFeeChange={(fee) => void patchCurrent({ shippingFee: fee })}
                    carrierFee={carrierFee}
                    addOpen={addOpen}
                    onAddOpenChange={setAddOpen}
                    busy={busy}
                    lineBadge={(_line, i) => {
                      const stock = orderStockPreview?.lines.find((sl) => sl.index === i)
                      if (!stock) return null
                      const unmapped = isUnmappedStockLine(stock)
                      const waiting = unmapped || stock.tone === 'red'
                      const label = unmapped
                        ? t('confirmationQueue.stock.unlinked')
                        : parcelMode
                          ? waiting
                            ? t('confirmationQueue.stock.parcelsWait')
                            : t('confirmationQueue.stock.parcels')
                          : waiting
                            ? t('confirmationQueue.stock.unavailable')
                            : stock.available != null
                              ? t('confirmationQueue.stock.available', { count: stock.available })
                              : t('confirmationQueue.stock.availableNoCount')
                      return (
                        <Badge
                          data-testid="line-bag-badge"
                          variant={waiting ? 'caution' : 'success'}
                          title={
                            parcelMode
                              ? undefined
                              : [
                                  `${unmapped ? t('confirmationQueue.stock.unlinked') : stock.label}${stock.available != null ? t('orderDrawer.available', { count: stock.available }) : ''}`,
                                  ...(stock.byWarehouse ?? []).map((w) => `${w.warehouseName}: ${w.available}`),
                                ].join(' · ')
                          }
                        >
                          {label}
                        </Badge>
                      )
                    }}
                    feeBadge={
                      order.source !== 'manual' || order.shippingFeeEdited ? (
                        <span className="inline-flex items-center rounded-md bg-fill px-1.5 py-0.5 text-body-xs text-content-secondary">
                          {order.shippingFeeEdited
                            ? t('confirmationQueue.delivery.badgeEdited')
                            : integrationLabel(order.source ?? '', t)}
                        </span>
                      ) : null
                    }
                    totalAside={
                      upsellPreview && upsellPreview.totalPoints > 0 ? (
                        <span
                          className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-body-xs text-success-strong"
                          title={t('confirmationQueue.points.pendingTitle')}
                        >
                          {t('confirmationQueue.points.pending', { count: Math.round(upsellPreview.totalPoints) })}
                        </span>
                      ) : null
                    }
                  />
                  </span>
                  </>
                )
              })()}

              <div className={cn(confirmShellCard, 'space-y-3')}>
                <div className="flex items-center gap-2">
                  <span className="text-call-title text-foreground">{t('confirmationQueue.totals.delivery')}</span>
                  <div className="ms-auto" data-testid="confirmation-carrier">
                    {carrierPreviewQ.data?.carrierId && carrierPreviewQ.data.carrierKey ? (
                      <LivreurPopover
                        open={carrierMenuOpen}
                        onOpenChange={setCarrierMenuOpen}
                        token={token ?? ''}
                        orderIds={[order.id]}
                        currentId={carrierPreviewQ.data.carrierId}
                        governorates={[order.shippingGov || order.shippingCity]}
                        ariaLabel={t('livreur.confirm.aria')}
                        onChanged={() => void carrierPreviewQ.refetch()}
                        triggerClassName="rounded-full"
                      >
                        <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-surface-border px-2.5 text-body-sm font-medium shadow-[inset_0_0_0_1px_var(--border)]">
                          <span
                            aria-hidden
                            className={cn(
                              'size-2 rounded-full',
                              livreurUncoveredFor(livreursQ.data?.items, carrierPreviewQ.data.carrierId, order.shippingGov ?? order.shippingCity)
                                ? 'bg-warning-strong'
                                : 'bg-success-strong',
                            )}
                          />
                          {livreurName({ carrierKey: carrierPreviewQ.data.carrierKey, name: carrierPreviewQ.data.carrierName }, t)}
                          <ChevronDown className="size-3 text-muted-foreground" aria-hidden />
                        </span>
                      </LivreurPopover>
                    ) : null}
                  </div>
                </div>

                <label className="grid gap-1">
                  <span className="flex flex-wrap items-center gap-1.5 text-body-sm text-content-secondary">
                    {t('confirmationQueue.delivery.note')}
                    <span className="inline-flex items-center gap-1 rounded-full bg-fill px-1.5 py-0.5 text-body-xs text-content-secondary">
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
                    className="min-h-[36px] w-full resize-none rounded-[10px] border border-surface-border bg-white px-[12px] py-2 text-field outline-none focus:border-surface-border-strong dark:border-white/10 dark:bg-[#1c1c1c]"
                  />
                </label>

                {internalNoteOpen || internalNote ? (
                  <label className="grid gap-1 rounded-lg border-0 bg-warning-soft/60 px-2.5 py-2">
                    <span className="flex items-center gap-1.5 text-body-sm text-warning-strong">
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
                      className="w-full resize-none rounded-lg border border-surface-border bg-surface-2 px-2.5 py-2 text-body-md outline-none focus:border-surface-border-strong"
                    />
                  </label>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-9 justify-start px-0 text-muted-foreground"
                    onClick={() => setInternalNoteOpen(true)}
                  >
                    <Plus className="size-4" />
                    {t('confirmationQueue.delivery.addInternalNote')}
                  </Button>
                )}
              </div>

              {/* Below lg the decision rail is hidden: the same history card closes the column there. */}
              <div className="lg:hidden">
                <CallHistoryCard order={order} />
              </div>
            </div>
            </motion.div>
          </AnimatePresence>

          {/* Panneau décision — colonne droite sticky (desktop) */}
          {/* 16px wider than the column with -m-[8px] / p-[8px]: the cards keep the column width, their ring is not clipped. */}
          <aside className="sticky top-0 -m-[8px] hidden min-h-0 flex-col gap-[12px] overflow-y-auto p-[8px] lg:flex lg:w-[376px] lg:shrink-0 min-[1280px]:lg:w-[436px]">
            <DecisionPanel
              okFlash={okFlash}
              order={order}
              busy={busy || orderTabForeign}
              active={active && !orderTabForeign}
              copied={copied}
              willAwaitStock={Boolean(orderStockPreview?.willAwaitStock)}
              emptyOrder={(order.lines ?? []).length === 0}
              zoneMissing={zoneMissing}
              outOfZone={outOfZoneCarrier}
              onChangeCarrier={openCarrierMenu}
              address={addressNow ?? toAddressValue(order)}
              parcelMode={parcelModeNow}
              parcelBlock={parcelBlock}
              parcelChecking={parcelChecking}
              parcelBlockFormats={parcel?.blocked ? parcel.formats : null}
              chipPanel={chipPanel}
              onChipPanelChange={setChipPanel}
              recallMenuOpen={recallMenuOpen && !mobileSheet}
              onRecallMenuChange={setRecallMenuOpen}
              workHours={recallWorkHours}
              statusMenuOpen={statusMenuOpen}
              onStatusMenuChange={onStatusMenuChange}
              onRequestSchedulePanel={requestSchedulePanel}
              recallCustom={recallCustom}
              onRecallCustomChange={setRecallCustom}
              customCallback={customCallback}
              onCustomCallbackChange={setCustomCallback}
              onOutcome={(outcome, extra) => void onOutcome(outcome, extra)}
              onRecallChip={fireRecallChip}
              onRecallOutcome={(outcome, date) => void onRecallOutcome(outcome, date)}
              onSkip={() => void onSkip()}
              onEdit={() => openEdit(false)}
              onCopyPhone={copyPhone}
              attemptCount={order.attemptCount}
              maxAttempts={order.maxAttempts ?? 5}
              onCompleteAddress={focusAddressSearch}
            />
          </aside>

          {/* Barre décision mobile / tablette : 4 issues + Plus */}
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-surface-border bg-white/95 px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-2 backdrop-blur dark:border-white/10 dark:bg-[#1c1c1c]/95 lg:hidden">
            {order.recallTask ? (
              <Button
                type="button"
                variant="ghost"
                disabled={busy || !active}
                onClick={() => {
                  setRecallMenuOpen(false)
                  setChipPanel('none')
                  setMobileSheet(true)
                }}
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-info-soft px-3 text-body-md font-medium text-info-strong disabled:opacity-50"
              >
                <CalendarClock className="size-4 shrink-0" />
                <span className="truncate">
                  {t('scheduledDelivery.recall.title', { date: shortDate(order.deliveryNotBefore ?? '') })}
                </span>
              </Button>
            ) : (
            <div className="grid grid-cols-[1.3fr_1.15fr_1.2fr_1.05fr_0.72fr] gap-1.5">
              <button
                type="button"
                disabled={
                  busy || !active || (order.lines ?? []).length === 0 || zoneMissing || Boolean(outOfZoneCarrier) || Boolean(parcelBlock) || parcelChecking
                }
                aria-busy={parcelChecking || undefined}
                title={parcelBlock ?? undefined}
                onClick={() => void onOutcome('confirmed')}
                className={cn(
                  'inline-flex h-12 min-w-0 items-center justify-center gap-1 rounded-lg px-1 text-body-md disabled:opacity-50',
                  parcelChecking && 'skeleton-pulse',
                  (order.lines ?? []).length === 0 || zoneMissing || outOfZoneCarrier || parcelBlock || parcelChecking
                    ? 'bg-fill text-content-secondary'
                    : orderStockPreview?.willAwaitStock
                      ? 'bg-warning-strong text-on-inverse'
                      : 'bg-success-strong text-on-inverse',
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
                className="inline-flex h-12 min-w-0 items-center justify-center gap-1 rounded-lg px-1 bg-warning-strong text-body-md text-on-inverse disabled:opacity-50"
              >
                <PhoneForwarded className="size-4 shrink-0 max-[479px]:hidden" />
                {t('confirmationQueue.outcome.recall')}
              </button>
              <button
                type="button"
                disabled={busy || !active}
                onClick={() => void onOutcome('no_answer')}
                className={cn(btnBase, btnSoft, 'h-12 min-w-0 gap-1 px-1 text-button')}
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
                className={cn(btnBase, 'h-12 min-w-0 gap-1 border-0 bg-transparent px-1 text-button text-critical-strong shadow-none dark:text-[#ff8a80]')}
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
                className={cn(btnBase, btnSoft, 'h-12 min-w-0 gap-1 px-1 text-button')}
              >
                <Plus className="size-4 shrink-0" />
                {t('confirmationQueue.more')}
              </button>
            </div>
            )}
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
              className="flex max-h-[88dvh] flex-col gap-0 overflow-hidden rounded-t-2xl bg-surface-2 p-0 lg:hidden dark:text-content"
            >
              <ModalHeader
                className="sr-only"
                title={t('confirmationQueue.sheetTitle')}
                description={`${formatOrderRef(order.externalNumber, order.id)} · ${order.customerName}`}
              />
              <DecisionPanel
                okFlash={okFlash}
                order={order}
                busy={busy || orderTabForeign}
                active={active && !orderTabForeign}
                copied={copied}
                willAwaitStock={Boolean(orderStockPreview?.willAwaitStock)}
                emptyOrder={(order.lines ?? []).length === 0}
                zoneMissing={zoneMissing}
                outOfZone={outOfZoneCarrier}
                onChangeCarrier={() => {
                  setMobileSheet(false)
                  openCarrierMenu()
                }}
                address={addressNow ?? toAddressValue(order)}
                parcelMode={parcelModeNow}
                parcelBlock={parcelBlock}
                parcelChecking={parcelChecking}
                parcelBlockFormats={parcel?.blocked ? parcel.formats : null}
                chipPanel={chipPanel}
                onChipPanelChange={setChipPanel}
                recallMenuOpen={recallMenuOpen && mobileSheet}
                onRecallMenuChange={setRecallMenuOpen}
                workHours={recallWorkHours}
                statusMenuOpen={statusMenuOpen}
                onStatusMenuChange={onStatusMenuChange}
                onRequestSchedulePanel={requestSchedulePanel}
                recallCustom={recallCustom}
                onRecallCustomChange={setRecallCustom}
                customCallback={customCallback}
                onCustomCallbackChange={setCustomCallback}
                onOutcome={(outcome, extra) => void onOutcome(outcome, extra)}
                onRecallChip={fireRecallChip}
                onRecallOutcome={(outcome, date) => void onRecallOutcome(outcome, date)}
                onSkip={() => void onSkip()}
                onEdit={() => openEdit(false)}
                onCopyPhone={copyPhone}
                attemptCount={order.attemptCount}
                maxAttempts={order.maxAttempts ?? 5}
                onCompleteAddress={focusAddressSearch}
              />
            </SheetContent>
          </Sheet>
        </div>
      )}

      <Modal
        open={packLowerPrompt != null}
        onOpenChange={(open) => {
          if (!open) {
            setPackLowerPrompt(null)
            setPackLowerReason('')
          }
        }}
      >
        <ModalContent size="sm">
          <ModalHeader
            title={t('offers.lowerReasonTitle')}
            description={
              packLowerPrompt
                ? t('offers.lowerReasonHint', { from: packLowerPrompt.from, to: packLowerPrompt.offer.units })
                : undefined
            }
            onClose={() => {
              setPackLowerPrompt(null)
              setPackLowerReason('')
            }}
          />
          <ModalBody>
            <Input
              value={packLowerReason}
              onChange={(e) => setPackLowerReason(e.target.value)}
              placeholder={t('offers.lowerReasonPlaceholder')}
              aria-label={t('offers.lowerReasonPlaceholder')}
              autoFocus
            />
          </ModalBody>
          <ModalFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setPackLowerPrompt(null)
                setPackLowerReason('')
              }}
            >
              {t('offers.lowerReasonCancel')}
            </Button>
            <Button
              type="button"
              disabled={!packLowerReason.trim() || !packLowerPrompt}
              onClick={() => {
                if (!packLowerPrompt || !packLowerReason.trim()) return
                const { index, offer } = packLowerPrompt
                setPackLowerPrompt(null)
                const reason = packLowerReason.trim()
                setPackLowerReason('')
                applyLineOffer(index, offer, reason)
              }}
            >
              {t('offers.lowerReasonConfirm')}
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>

      <Modal open={helpOpen} onOpenChange={setHelpOpen}>
        <ModalContent size="md">
          <ModalHeader
            title={t('confirmationQueue.help.title')}
            description={t('confirmationQueue.help.desc')}
            onClose={() => setHelpOpen(false)}
          />
          <ModalBody className={cn(dt.surface, dt.secondary)}>
            <ul className="space-y-1.5 text-body-md">
              <li>
                <kbd className="font-mono">C</kbd> {t('confirmationQueue.help.or')}{' '}
                <kbd className="font-mono">{t('confirmationQueue.help.enterKey')}</kbd> — {t('confirmationQueue.help.confirm')}
              </li>
              <li><kbd className="font-mono">D</kbd> — {t('confirmationQueue.help.addressSearch')}</li>
              <li>
                <kbd className="font-mono">{t('confirmationQueue.help.tabKey')}</kbd> — {t('confirmationQueue.help.addressStreet')}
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
          </ModalBody>
          <ModalFooter
            confirmLabel={t('common.close')}
            onConfirm={() => setHelpOpen(false)}
          />
        </ModalContent>
      </Modal>

      <Sheet
        open={editOpen}
        onOpenChange={(open) => {
          setEditOpen(open)
          if (!open) setConfirmThenSave(false)
        }}
      >
        <SheetContent
          side="right"
          showCloseButton={false}
          className="flex w-full flex-col gap-0 overflow-hidden bg-surface-2 p-0 data-[side=right]:sm:max-w-[560px] dark:text-content"
        >
          <ModalHeader
            title={t('confirmationQueue.edit.title')}
            description={
              order
                ? `${formatOrderRef(order.externalNumber, order.id)} · ${order.customerName}`
                : t('confirmationQueue.edit.desc')
            }
            onClose={() => {
              setEditOpen(false)
              setConfirmThenSave(false)
            }}
          />
          <form
            id="confirmation-edit-form"
            className="contents"
            onSubmit={(e) => {
              e.preventDefault()
              void onSaveCustomer(confirmThenSave)
            }}
          >
            <ModalBody className="min-h-0 flex-1 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(
                [
                  ['customerName', 'confirmationQueue.edit.name', 'sm:col-span-2'],
                  ['customerPhone', 'confirmationQueue.edit.phone', ''],
                  ['customerPhone2', 'confirmationQueue.edit.phone2', ''],
                ] as const
              ).map(([key, label, span]) => (
                <label key={key} className={cn('grid gap-1', span)}>
                  <span className={addressLabelCls}>{t(label)}</span>
                  <Input
                    value={editForm[key]}
                    inputMode={key === 'customerName' ? undefined : 'tel'}
                    dir={key === 'customerName' ? 'auto' : 'ltr'}
                    onChange={(e) => setEditForm((f) => ({ ...f, [key]: e.target.value }))}
                  />
                </label>
              ))}
            </div>
            <AddressFields
              value={editForm}
              onChange={(next) => setEditForm((f) => ({ ...f, ...next }))}
              requireDelegation
            />
            {order ? (
              <OrderLinesEditor
                key={order.id}
                token={token}
                currency={order.currency}
                lines={order.lines ?? []}
                totals={(() => {
                  const cod = resolveCodTotal({ total: order.total, shippingFee: order.shippingFee })
                  return {
                    subtotal: order.subtotal,
                    discount: resolveOrderDiscount({ linesSubtotal: order.subtotal, fee: cod.fee, codTotal: cod.total }),
                    discountLabel: translateDiscountLabel(order.discountLabel, t),
                    fee: cod.fee,
                    total: cod.total,
                  }
                })()}
                onChangeOffer={changeLineOffer}
                importedFrom={channelLabel(order)}
                canDefinePacks={canDefinePacks}
                onRemove={removeLine}
                onAdd={addProduct}
                onFeeChange={(fee) => void patchCurrent({ shippingFee: fee })}
                busy={busy}
              />
            ) : null}
            </ModalBody>
            <ModalFooter>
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
                type="submit"
                disabled={
                  busy ||
                  !order ||
                  zoneEditInvalid(toAddressValue(order), editForm) ||
                  zipInvalid(editForm.shippingZip)
                }
              >
                {confirmThenSave ? t('confirmationQueue.edit.saveConfirm') : t('common.save')}
              </Button>
            </ModalFooter>
          </form>
        </SheetContent>
      </Sheet>

      <Modal open={!!endSummary} onOpenChange={(open) => { if (!open) setEndSummary(null) }}>
        <ModalContent size="md" className="gap-0 p-0">
          {endSummary ? (
            <>
              <ModalHeader
                className="gap-2 border-b border-surface-border-subtle px-6 py-5 dark:border-white/10"
                icon={
                  <Check className="size-5 text-success-strong" strokeWidth={2.5} />
                }
                title={t('confirmationQueue.endSummary.title')}
                description={t('confirmationQueue.endSummary.desc', { name: endSummary.agentName })}
                onClose={() => setEndSummary(null)}
              />

              <ModalBody className="py-5">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl border-0 bg-surface-secondary px-4 py-3 shadow-none">
                    <div className="flex items-center gap-1.5 text-body-sm text-content-secondary">
                      <Phone className="size-3.5" />
                      {t('confirmationQueue.endSummary.processed')}
                    </div>
                    <p className={cn('mt-1 text-display-sm tracking-tight', dt.primary, dt.nums)}>
                      {endSummary.processed}
                    </p>
                  </div>
                  <div className="rounded-xl border-0 bg-surface-secondary px-4 py-3 shadow-none">
                    <div className="flex items-center gap-1.5 text-body-sm text-content-secondary">
                      <CheckCircle2 className="size-3.5 text-success-strong" />
                      {t('confirmationQueue.endSummary.confirmed')}
                    </div>
                    <p className={cn('mt-1 text-display-sm tracking-tight text-success-strong', dt.nums)}>
                      {endSummary.confirmed}
                    </p>
                  </div>
                  <div className="col-span-2 rounded-xl border-0 bg-surface-secondary px-4 py-3 shadow-none">
                    <div className="text-body-sm text-content-secondary">{t('confirmationQueue.endSummary.duration')}</div>
                    <p className={cn('mt-1 text-display-sm tracking-tight', dt.primary, dt.nums)}>
                      {formatSessionDuration(endSummary.durationMs)}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2 pt-3 text-body-md text-content-secondary">
                  <ListOrdered className="mt-0.5 size-4 shrink-0" />
                  <p className={dt.nums}>
                    {t('confirmationQueue.endSummary.remaining', { count: endSummary.waiting })}
                  </p>
                </div>
              </ModalBody>

              <ModalFooter confirmLabel={t('common.close')} onConfirm={() => setEndSummary(null)} />
            </>
          ) : null}
        </ModalContent>
      </Modal>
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
        <Clock className="mb-4 size-10 text-content-secondary" />
      ) : (
        <Phone className="mb-4 size-10 text-content-secondary" />
      )}
      <p className={cn('text-heading-lg', dt.primary)}>
        {closedLabel ?? t('confirmationQueue.session.none')}
      </p>
      <p className={cn('mt-1 text-body-md', dt.secondary, dt.nums)}>
        {t('confirmationQueue.session.waiting', { count: waiting })}
      </p>
      {closedLabel ? null : (
        <Button type="button" className="mt-6 h-11 px-8 text-heading-lg" loading={busy} onClick={onStart}>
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
  nextCallbackRef,
  hasConnectedStore,
  closedLabel,
  busy,
  claiming,
  claimLoadError,
  onRetry,
}: {
  idle: QueueIdle | null
  waiting: number
  nextCallbackAt: string | null | undefined
  nextCallbackRef?: string | null
  hasConnectedStore: boolean | undefined
  closedLabel: string
  busy: boolean
  claiming?: boolean
  claimLoadError: ClaimLoadErrorKind | null
  onRetry: () => void
}) {
  const { t } = useI18n()
  const shell = cn('flex flex-1 flex-col items-center justify-center rounded-xl border px-6', dt.headerLine, dt.surface)
  const desc = cn('mt-1 max-w-md text-center text-button', dt.secondary)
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
        <Spinner className="mb-3 size-8 text-content-secondary" />
        <p className={cn('text-heading-lg', dt.primary)}>
          {claiming ? t('confirmationQueue.claiming.title') : t('confirmationQueue.searching.title')}
        </p>
        {claimLoadError ? retryButton : null}
      </div>
    )
  }
  const reason = idle.reason

  if (reason === 'outside_hours') {
    return (
      <div className={shell}>
        <Clock className="mb-3 size-8 text-content-secondary" />
        <p className={cn('text-heading-lg', dt.primary)}>{closedLabel}</p>
      </div>
    )
  }
  if (reason === 'max_per_hour') {
    const at = formatOpeningTime(idle?.retryAt)
    return (
      <div className={shell}>
        <Clock className="mb-3 size-8 text-warning-strong" />
        <p className={cn('text-heading-lg', dt.primary)}>{t('confirmationQueue.maxPerHour.title')}</p>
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
        <Users className="mb-3 size-8 text-warning-strong" />
        <p className={cn('text-heading-lg', dt.primary)}>{t('confirmationQueue.held.title')}</p>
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
  const ref = nextCallbackRef?.trim() || null
  return (
    <div className={shell}>
      <Check className="mb-3 size-8 text-success-strong" />
      <p className={cn('text-heading-lg', dt.primary)}>{t('confirmationQueue.empty.title')}</p>
      {hasConnectedStore === false ? (
        <p className={desc}>
          {t('confirmationQueue.noStore.desc')}{' '}
          <Link to="/app/settings/canaux" className="underline">
            {t('confirmationQueue.noStore.action')}
          </Link>
        </p>
      ) : (
        <p className={cn(desc, dt.nums)}>
          {callbackAt && ref
            ? t('confirmationQueue.empty.nextCallbackWithRef', { time: callbackAt, ref })
            : callbackAt
              ? t('confirmationQueue.empty.nextCallback', { time: callbackAt })
              : t('confirmationQueue.empty.desc')}
        </p>
      )}
    </div>
  )
}

