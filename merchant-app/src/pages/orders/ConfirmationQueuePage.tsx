import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CalendarClock,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  ClipboardCopy,
  HelpCircle,
  ListOrdered,
  Package,
  Pause,
  Phone,
  PhoneForwarded,
  PhoneMissed,
  Play,
  Plus,
  RefreshCw,
  Pencil,
  Square,
  Users,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'

import {
  OutcomeGroupedPicker,
  outcomeEffectHint,
  outcomeShortcutMap,
} from '@/pages/orders/OutcomeGroupedPicker'
import { isCallOutcomeEnabled, outcomeEffectTone } from '@/lib/call-outcome-groups'

import {
  hasOpenAlPop,
  SkeletonBar,
  Spinner,
  TweenNumber,
  toast,
  useMotionEnabled,
} from '@afterlead/ui'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'

import { hasUiPermission } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { claimHelpKey } from '@/lib/keyboard-shortcuts'
import { queryKeys } from '@/lib/query-keys'
import { fetchOrderCarrierPreview } from '@/lib/shipping-api'
import { coverageOfPlace, fetchGeoCarrierCoverage } from '@/lib/geo-api'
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
import { currentAppDateLocale, TUNIS_TIME_ZONE } from '@/lib/date-format'
import { withOfflineFlushLock } from '@/lib/offline-queues'
import {
  beaconReleaseLocks,
  confirmationPulse,
  endConfirmationSession,
  fetchConfirmationBoot,
  fetchConfirmationNext,
  fetchConfirmationSearchCard,
  confirmationCardFromSearchHit,
  openConfirmationSearchOrder,
  returnFromConfirmationSearch,
  type ConfirmationSearchHit,
  fetchConfirmationPrefetch,
  fetchConfirmationSession,
  releaseConfirmationLocks,
  newOutcomeMutationId,
  OUTCOME_LABEL_KEYS,
  pauseConfirmationSession,
  patchConfirmationOrder,
  markUpsellOfferProposed,
  readPendingOutcomes,
  resumeConfirmationSession,
  submitRecallOutcome,
  startConfirmationSession,
  startConfirmationTabPresence,
  submitConfirmationOutcome,
  cancelSiblingDuplicate,
  undoConfirmationAttempt,
  whatsappUrl,
  writePendingOutcomes,
  type CallOutcome,
  type CallOutcomeRule,
  type ConfirmStatusTarget,
  type DeliverySchedule,
  type RecallPreset,
  type RecallOutcome,
  type ConfirmationOrderCard,
  type ConfirmationNextResponse,
  type ConfirmationSessionState,
  type PendingOutcomeItem,
  type TenantConfirmationSettings,
} from '@/lib/confirmation-api'
import {
  currentStepAction,
  defaultRelancePlan,
  normalizeRelancePlan,
} from '@/lib/relance-plan'
import {
  useConfirmationSessionQuery,
  useConfirmationSse,
  useSetConfirmationSession,
} from '@/lib/confirmation-queries'
import {
  backgroundRefreshKeepsOpenOrder,
  isStaleSearchResponse,
  pinnedLockFromSearchOpen,
  type PinnedLockState,
} from '@/pages/orders/confirmation-open-order'
import { useQueryScope } from '@/lib/use-query-scope'
import { lineSourceTag } from '@/lib/line-source'
import { type AddProductPick } from '@/pages/orders/AddProductPopover'
import { dateFormatter, isCountedAgentConfirmation, type ComputedOffer } from '@afterlead/shared'
import { OrderLinesEditor } from '@/pages/orders/OrderLinesEditor'
import { ShippingFeeWaiveChips } from '@/pages/orders/ShippingFeeWaiveChips'
import { OrderNotesPair } from '@/pages/orders/OrderNotesPair'
import { integrationLabel } from '@/lib/sales-channels-api'
import { lineDiscountAmount, resolveCodTotal, resolveOrderDiscount } from '@/lib/money'
import { formatOrderNumber, formatOrderRef } from '@/lib/format-order-ref'
import { RelatedOrdersCard } from '@/pages/orders/RelatedOrdersCard'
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
import { heldAddressReason, useConfirmationAddress, zoneBlocks } from '@/pages/orders/confirmation-address'
import {
  abandonPendingOutcome,
  classifyOutcomeError,
  nextPendingOutcome,
  recordOutcomeAttemptError,
  retryPendingOutcome,
} from '@/pages/orders/pending-outcomes'
import { shouldIgnoreSchedulePopoverOutsideClick } from '@/pages/orders/confirmation-decision-schedule'
import { describeConfirmationOrderChanges } from '@/pages/orders/confirmation-order-changes'
import {
  isLockConflictError,
  isPinnedLockRejectError,
  isOrderChangedByOtherError,
  lockTakenNameFromError,
  missingPermissionFromError,
} from '@/pages/orders/confirmation-outcome-errors'
import { useConfirmationOrderTabLock } from '@/lib/confirmation-tab-lock'
import { PendingSyncChip } from '@/pages/orders/PendingSyncChip'
import { ResponsiveHeaderActions } from '@/components/layout/responsive-header-actions'
import { AddressFields, addressLabelCls } from '@/components/address/AddressFields'
import { ConfirmationSearch } from '@/pages/orders/ConfirmationSearch'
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
import {
  ConfirmationPickerSkeleton,
  ConfirmationProductsCardSkeleton,
  ConfirmationQueueSkeleton,
} from '@/components/skeletons/page-skeletons'
import { dt, dtFont } from '@/components/data-table'

function tr(key: MessageKey, vars?: Record<string, string | number>): string {
  return translate(getAppLocale(), key, vars)
}

function cardPhoneKey(card: Pick<ConfirmationOrderCard, 'phone' | 'phoneE164'> | null | undefined): string {
  const raw = card?.phoneE164 || card?.phone || ''
  return raw.replace(/\D/g, '').slice(-8)
}

function sameCardPhone(
  a: Pick<ConfirmationOrderCard, 'phone' | 'phoneE164'> | null | undefined,
  b: Pick<ConfirmationOrderCard, 'phone' | 'phoneE164'> | null | undefined,
): boolean {
  const left = cardPhoneKey(a)
  const right = cardPhoneKey(b)
  return left.length === 8 && left === right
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

export type ConfirmMenuOption = {
  id: ConfirmMenuId
  /** Status sent on confirm. SCHEDULED opens the date panel and later sends CONFIRMED. */
  confirmStatus: ConfirmStatusTarget
  label: MessageKey
  hint: MessageKey
  Icon: typeof CheckCircle2
}

const CONFIRM_MENU = {
  confirm: {
    id: 'CONFIRMED',
    confirmStatus: 'CONFIRMED',
    label: 'confirmationQueue.status.confirm',
    hint: 'confirmationQueue.status.confirmHint',
    Icon: CheckCircle2,
  },
  confirmAwait: {
    id: 'AWAITING_STOCK',
    confirmStatus: 'AWAITING_STOCK',
    label: 'confirmationQueue.status.confirmAwait',
    hint: 'confirmationQueue.status.confirmAwaitHint',
    Icon: Package,
  },
  holdStock: {
    id: 'AWAITING_STOCK',
    confirmStatus: 'AWAITING_STOCK',
    label: 'confirmationQueue.status.holdStock',
    hint: 'confirmationQueue.status.holdStockHint',
    Icon: Package,
  },
  scheduled: {
    id: 'SCHEDULED',
    confirmStatus: 'CONFIRMED',
    label: 'scheduledDelivery.option',
    hint: 'scheduledDelivery.optionHint',
    Icon: CalendarDays,
  },
  postponed: {
    id: 'POSTPONED',
    confirmStatus: 'POSTPONED',
    label: 'confirmationQueue.status.postponed',
    hint: 'confirmationQueue.status.postponedHint',
    Icon: CalendarClock,
  },
} as const satisfies Record<string, ConfirmMenuOption>

/**
 * « Confirmer » split menu from the stock state, in key order (1…N).
 * Parcel-only never offers Attente stock. When confirm would already await stock,
 * a separate « Confirmer » line is omitted: it would land in Attente stock anyway.
 * « Mettre en attente de stock » is offered only when Confirmer would succeed without stock.
 */
export function confirmStatusOptions(opts: {
  parcelMode: boolean
  /** Shelf confirm lands in Attente stock. */
  confirmAwaitsStock: boolean
  /** Shelf stock is short, including when vente sans stock still lets Confirmer succeed. */
  stockShort: boolean
}): ConfirmMenuOption[] {
  if (opts.parcelMode) return [CONFIRM_MENU.confirm, CONFIRM_MENU.scheduled, CONFIRM_MENU.postponed]
  if (opts.confirmAwaitsStock) return [CONFIRM_MENU.confirmAwait, CONFIRM_MENU.scheduled, CONFIRM_MENU.postponed]
  if (opts.stockShort) {
    return [CONFIRM_MENU.confirm, CONFIRM_MENU.holdStock, CONFIRM_MENU.scheduled, CONFIRM_MENU.postponed]
  }
  return [CONFIRM_MENU.confirm, CONFIRM_MENU.scheduled, CONFIRM_MENU.postponed]
}

/** Shelf confirm result. Missing `confirmAwaitsStock` (older preview) follows the shortage flag. */
export function shelfConfirmAwaitsStock(
  preview: { willAwaitStock?: boolean; confirmAwaitsStock?: boolean } | null | undefined,
  parcelMode: boolean,
): boolean {
  if (parcelMode || !preview) return false
  return preview.confirmAwaitsStock ?? Boolean(preview.willAwaitStock)
}

const STATUS_TONE: Record<ConfirmMenuId, string> = {
  CONFIRMED: 'bg-success-soft text-success-strong',
  AWAITING_STOCK: 'bg-warning-soft text-warning-strong',
  SCHEDULED: 'bg-ai-soft text-ai-strong',
  POSTPONED: 'bg-info-soft text-info-strong',
}

/** Auto height (never a fixed one): the description may wrap to 2 lines. */
const STATUS_ROW_CLASS = cn(
  'grid h-auto min-h-[48px] cursor-pointer grid-cols-[20px_28px_minmax(0,1fr)] items-center gap-x-[10px] rounded-[10px] px-[10px] py-[8px] text-popover-foreground',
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

const btnBase =
  'inline-flex h-10 items-center justify-center rounded-md text-button transition-colors disabled:opacity-50'
const btnSoft =
  'border border-surface-border bg-surface-2 text-content hover:bg-surface-hover'
const confirmShellCard = 'rounded-[12px] border-0 bg-card px-[14px] py-[12px] shadow-card'
/** Right column cards: 12px 14px padding. */
const callPanelCard = 'rounded-[12px] border-0 bg-card px-[14px] py-[12px] shadow-card'
/** Left column: independent vertical scroll under the session header. */
const confirmLeftScroll = 'min-h-0 overflow-y-auto'
/** Right column stays put and scrolls itself only when the screen is too short. */
const confirmRightScroll = 'min-h-0 overflow-y-auto'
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
  waiting?: number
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
    return dateFormatter(currentAppDateLocale(), {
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
    const dayKey = (d: Date) => dateFormatter('en-CA', { timeZone: tz }).format(d)
    const sameDay = dayKey(at) === dayKey(new Date())
    return dateFormatter(currentAppDateLocale(), {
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

type QueueIdle = Pick<ConfirmationNextResponse, 'reason' | 'nextOpenAt' | 'retryAt' | 'heldBy'> & {
  waiting?: number
}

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

function orderStatusLabel(status: string): string {
  return (tr(`workflow.status.${status}` as MessageKey) as string | undefined) ?? status
}

type ChipPanel = 'none' | 'cancel' | 'schedule'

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
  /** SHELF: Confirmer lands in Attente stock. Parcel mode ignores this. */
  confirmAwaitsStock?: boolean
  /** No product line: « Confirmer » is disabled (the server rejects it too). */
  emptyOrder: boolean
  /** Pack still « À définir »: confirm is blocked until the composition is saved. */
  undefinedKit?: boolean
  /** The order's carrier needs a délégation and it is empty: « Confirmer » is disabled. */
  zoneMissing: boolean
  /** Address card still in edit mode: « Confirmer » is disabled until Enregistrer. */
  addressUnsaved?: boolean
  /** Name of the order's carrier when it does not deliver the chosen place: « Confirmer » is disabled with the reason. */
  outOfZone: string | null
  /** « Changer de livreur »: opens the carrier menu of the Livraison card (absent: the member cannot change it). */
  onChangeCarrier?: () => void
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
  onEdit: () => void
  onCopyPhone: () => void
  attemptCount: number
  maxAttempts: number
  onCompleteAddress: () => void
  /** Tenant call-outcome rules (hints + delays); falls back to empty → picker uses static hints. */
  outcomeRules?: CallOutcomeRule[]
  /** Outcome currently submitting — FLAT tile shows a spinner instead of the icon. */
  pendingOutcome?: string | null
}) {
  const {
    order,
    busy,
    active,
    copied,
    willAwaitStock,
    emptyOrder,
    undefinedKit,
    zoneMissing,
    addressUnsaved,
    outOfZone,
    parcelMode,
    parcelBlock,
    chipPanel,
    onChipPanelChange,
    onOutcome,
  } = props
  const { t } = useI18n()
  const disabled = busy || !active
  const callOff = !active
  const confirmBlocked =
    emptyOrder || Boolean(undefinedKit) || zoneMissing || Boolean(addressUnsaved) || Boolean(outOfZone) || Boolean(parcelBlock)
  const checking = Boolean(props.parcelChecking) && !confirmBlocked
  const confirmOff = confirmBlocked || checking
  const confirmAwaitsStock = !parcelMode && Boolean(props.confirmAwaitsStock ?? willAwaitStock)
  const stockShort = !parcelMode && willAwaitStock
  const statusOptions = confirmStatusOptions({ parcelMode, confirmAwaitsStock, stockShort })
  const mainConfirmStatus: ConfirmStatusTarget = confirmAwaitsStock ? 'AWAITING_STOCK' : 'CONFIRMED'
  const [reasonSlotState, setReasonSlotState] = useState<ConfirmReasonSlotState | null>(null)
  const reasonSlot = resolveConfirmReasonSlot(reasonSlotState, {
    orderId: order.id,
    emptyOrder,
    address: props.address,
    parcelFormats: parcelBlock ? (props.parcelBlockFormats ?? '') : null,
    parcelChecking: Boolean(props.parcelChecking),
    outOfZone,
    addressUnsaved: Boolean(addressUnsaved),
  })
  if (reasonSlot.nextState !== reasonSlotState) setReasonSlotState(reasonSlot.nextState)
  const relancePlan = normalizeRelancePlan(order.relancePlan ?? defaultRelancePlan())
  const suggestWa =
    currentStepAction(relancePlan, props.attemptCount) === 'whatsapp_suggest'

  return (
    <div className="flex h-full min-h-0 flex-col justify-start gap-[10px]">
      <section className={cn(callPanelCard, 'shrink-0')}>
        <div className="mb-2 flex items-center gap-2">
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
            aria-disabled={callOff || undefined}
            tabIndex={callOff ? -1 : undefined}
            className={cn(
              '-my-[5px] min-w-0 py-[5px] text-call-phone leading-7 text-foreground',
              callOff && 'pointer-events-none opacity-50',
            )}
            dir="ltr"
            onClick={(e) => {
              if (callOff) e.preventDefault()
            }}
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
        <div className="mt-2 grid grid-cols-2 gap-2">
          <a
            href={`tel:${order.phoneE164}`}
            aria-disabled={callOff || undefined}
            tabIndex={callOff ? -1 : undefined}
            data-testid="confirmation-call"
            className={cn(
              'inline-flex h-9 items-center justify-center gap-2 rounded-full bg-foreground text-call-action text-background transition-opacity hover:opacity-90',
              callOff && 'pointer-events-none opacity-50',
            )}
            onClick={(e) => {
              if (callOff) e.preventDefault()
            }}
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
            aria-disabled={callOff || undefined}
            tabIndex={callOff ? -1 : undefined}
            className={cn(
              'inline-flex h-9 items-center justify-center gap-2 rounded-full border text-call-action shadow-[0_0_0_1px_rgba(0,0,0,0.07)]',
              callOff && 'pointer-events-none opacity-50',
              suggestWa
                ? 'border-[#25D366] bg-[#25D366]/15 text-foreground ring-2 ring-[#25D366]/40'
                : 'border-surface-border bg-card text-foreground hover:bg-surface-hover',
            )}
            onClick={(e) => {
              if (callOff) e.preventDefault()
            }}
          >
            <span className="size-[18px] shrink-0 rounded-full bg-[#25D366]" aria-hidden />
            {t('confirmationQueue.whatsapp')}
          </a>
        </div>
      </section>

      <section className={cn(callPanelCard, 'shrink-0')}>
        <h3 className="mb-2 shrink-0 text-call-title text-foreground">{t('confirmationQueue.callResult')}</h3>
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
              // typography-ignore — Confirmer label 14.5
              'inline-flex h-12 min-w-0 flex-1 items-center justify-start gap-2.5 rounded-s-full px-4 text-[14.5px] font-semibold transition-colors',
              checking && 'skeleton-pulse',
              confirmOff
                ? 'cursor-not-allowed bg-black/[0.08] text-[#8a8a8a] dark:bg-white/[0.10] dark:text-[#8a8a8a]'
                : 'bg-[#29845a] text-white shadow-[0_1px_2px_rgba(0,0,0,0.2),inset_0_1px_0_rgba(255,255,255,0.2)] hover:bg-[#1f6b48] disabled:opacity-50',
            )}
            title={
              emptyOrder
                ? t('confirmationQueue.emptyOrderHint')
                : undefinedKit
                  ? t('confirmationQueue.undefinedKit')
                : zoneMissing
                  ? t('confirmationQueue.zoneRequired')
                  : addressUnsaved
                    ? t('address.unsavedConfirm')
                  : outOfZone
                    ? t('confirmationQueue.block.outOfZone', { carrier: outOfZone })
                  : parcelBlock
                    ? parcelBlock
                  : parcelMode && willAwaitStock
                    ? t('confirmationQueue.insufficientToAwaitParcel')
                    : confirmAwaitsStock
                      ? t('confirmationQueue.status.confirmAwaitHint')
                      : t('confirmationQueue.confirmHint')
            }
            onClick={() =>
              onOutcome('confirmed', {
                confirmStatus: mainConfirmStatus,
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
                <Check className="icon-on-solid size-[20px]" />
              </motion.span>
            ) : (
              <CheckCircle2 className="icon-on-solid size-[20px] shrink-0" />
            )}
            <span className="truncate">
              {props.okFlash
                ? t('confirmationQueue.saved')
                : `${t('confirmationQueue.confirm')}${
                    !confirmOff && parcelMode && willAwaitStock
                      ? t('confirmationQueue.confirmAwaitParcelSuffix')
                      : !confirmOff && confirmAwaitsStock
                        ? t('confirmationQueue.confirmAwaitSuffix')
                        : ''
                  }`}
            </span>
            <OutcomeHint dark>C</OutcomeHint>
          </button>
          <DropdownMenu
            open={props.statusMenuOpen}
            onOpenChange={(open) => {
              if (open && (zoneMissing || addressUnsaved || outOfZone || parcelBlock || checking)) return
              props.onStatusMenuChange(open)
            }}
          >
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                disabled={disabled || confirmOff}
                aria-label={t('confirmationQueue.confirmTo')}
                className={cn(
                  'inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-e-full border-s transition-colors',
                  checking && 'skeleton-pulse',
                  confirmOff
                    ? 'cursor-not-allowed border-transparent bg-black/[0.08] text-[#8a8a8a] dark:bg-white/[0.10] dark:text-[#8a8a8a]'
                    : 'border-white/25 bg-[#29845a] text-white shadow-[0_1px_2px_rgba(0,0,0,0.2),inset_0_1px_0_rgba(255,255,255,0.2)] hover:bg-[#1f6b48]',
                )}
              >
                <ChevronDown className="icon-on-solid size-[20px]" />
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
              const hint =
                opt.id === 'CONFIRMED' && parcelMode && willAwaitStock
                  ? t('confirmationQueue.insufficientToAwaitParcel')
                  : t(opt.hint)
              return (
                <DropdownMenuItem
                  key={opt.id}
                  data-testid={`confirm-status-${opt.id}`}
                  data-confirm-status={opt.confirmStatus}
                  className={STATUS_ROW_CLASS}
                  onSelect={(e) => {
                    if (opt.id === 'SCHEDULED') {
                      e.preventDefault()
                      props.onRequestSchedulePanel()
                      props.onStatusMenuChange(false)
                      return
                    }
                    onOutcome('confirmed', { confirmStatus: opt.confirmStatus })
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
                  ) : r.fix === 'carrier' && props.onChangeCarrier ? (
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

        <DropdownMenu open={props.recallMenuOpen} onOpenChange={props.onRecallMenuChange}>
          <DropdownMenuTrigger asChild>
            <span className="sr-only">
              <button type="button" aria-label={t('confirmationQueue.recallAria')} />
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            sideOffset={6}
            className="w-72 rounded-xl p-2"
            onCloseAutoFocus={(e) => e.preventDefault()}
          >
            <DropdownMenuLabel className="px-2 py-1.5 text-body-xs uppercase tracking-[0.04em] text-content-secondary">
              {t('confirmationQueue.recallWhen')}{' '}
              <span className="font-normal normal-case opacity-70">
                {t('confirmationQueue.keysHint', { range: '1–7' })}
              </span>
            </DropdownMenuLabel>
            {RECALL_CHIPS.map((chip, chipIndex) => ({
              chip,
              chipIndex,
              view: recallChipView(chip, props.workHours),
            }))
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

        <OutcomeGroupedPicker
          className="mt-1"
          rules={props.outcomeRules ?? []}
          disabled={busy}
          readOnly={!active}
          pendingOutcome={props.pendingOutcome}
          onRecallOpen={() => {
            props.onRecallMenuChange(true)
            onChipPanelChange('none')
            props.onRecallCustomChange(false)
          }}
          onPick={(outcome, opts) =>
            onOutcome(outcome, {
              reason: opts?.reason,
              recallPreset: opts?.recallPreset as RecallPreset | undefined,
              callbackAt: opts?.callbackAt,
            })
          }
        />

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

        </>
        )}

        <div className="my-1 h-px shrink-0 bg-surface-border-subtle dark:bg-white/[0.06]" />
        <button
          type="button"
          data-testid="confirmation-edit"
          disabled={disabled}
          onClick={props.onEdit}
          // typography-ignore — Modifier label 14
          className="inline-flex h-[44px] w-full items-center justify-start gap-2.5 rounded-full border border-surface-border bg-card px-4 text-[14px] font-medium text-content-secondary hover:bg-surface-hover disabled:opacity-50"
        >
          <Pencil className="size-[18px] shrink-0" />
          {t('common.edit')}
          <OutcomeHint>M</OutcomeHint>
        </button>
      </section>
    </div>
  )
}

export function ConfirmationQueuePage() {
  const { token } = useAuth()
  const canDefinePacks = hasUiPermission('products.kits')
  const carrierEditable = hasUiPermission('orders.change_carrier')
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const wantedOrderId = searchParams.get('order')
  const queryScope = useQueryScope()
  const sessionQ = useConfirmationSessionQuery(token, queryScope)
  const setSessionCache = useSetConfirmationSession()
  const sourcesQ = useOrderSourcesQuery(token, queryScope)
  const confSettingsQ = useConfirmationSettingsQuery(token, queryScope)
  const invSettingsQ = useInventorySettingsQuery(token, queryScope)
  const [state, setState] = useState<ConfirmationSessionState | null>(null)
  const [order, setOrder] = useState<ConfirmationOrderCard | null>(null)
  /** Inbound call opened from search. The queued order stays parked until « Retour à la file ». */
  const [inbound, setInbound] = useState<{
    readOnly: boolean
    heldBy: string | null
    parked: boolean
    parkedCard: ConfirmationOrderCard | null
    locking?: boolean
  } | null>(null)
  /** Search open: address / products / picker stay on the call-screen skeleton until the card arrives. */
  const [searchCardPending, setSearchCardPending] = useState(false)
  const searchOpenSeq = useRef(0)
  /** Searched order stays pinned until the agent returns to the queue or records an outcome. */
  const searchPinnedIdRef = useRef<string | null>(null)
  const [orderUpdatedNotice, setOrderUpdatedNotice] = useState(false)
  const inboundRef = useRef(inbound)
  inboundRef.current = inbound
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
  const [lockTaken, setLockTaken] = useState<{ message: string } | null>(null)
  const lockTakenRef = useRef(lockTaken)
  lockTakenRef.current = lockTaken
  const [pinLock, setPinLock] = useState<PinnedLockState | null>(null)
  const pinLockRef = useRef(pinLock)
  pinLockRef.current = pinLock
  const pinReacquireTried = useRef<string | null>(null)
  const [pendingOutcome, setPendingOutcome] = useState<string | null>(null)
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
  /** « + Ajouter » popover. Lifted here only to pause background refreshes while it is open. */
  const [addOpen, setAddOpen] = useState(false)
  const [feeWaiveOpen, setFeeWaiveOpen] = useState(false)
  const addOpenRef = useRef(false)
  useEffect(() => {
    addOpenRef.current = addOpen
  }, [addOpen])
  useEffect(() => {
    setFeeWaiveOpen(false)
  }, [order?.id])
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
    addressUnsaved,
    onDraftChange: onAddressDraftChange,
    onUnsavedChange: onAddressUnsavedChange,
    onAgentEditChange: onAddressAgentEditChange,
    currentAddress: draftAddressOf,
    flushAddressDraft: flushDraftOf,
    flushAddressDraftDetailed: flushDraftDetailedOf,
    agentEditedRef: addressAgentEditedRef,
  } = useConfirmationAddress(order)
  const [addressNote, setAddressNote] = useState<string | null>(null)
  /** Bumped by D / « Compléter l'adresse »: the address card opens on the délégation combobox. */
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
      ? queryKeys.confirmation.geoCoverage(queryScope, carrierPreview?.carrierId ?? '')
      : ['confirmation', 'geoCoverage', 'off'],
    queryFn: ({ signal }) => fetchGeoCarrierCoverage(token!, carrierPreview!.carrierId!, signal),
    enabled: Boolean(token && queryScope && carrierPreview?.carrierId && carrierEditable),
    staleTime: 5 * 60_000,
  })
  const carrierFee =
    carrierEditable && feeGov && feeDelegation
      ? (coverageOfPlace(carrierFeeQ.data, { governorate: feeGov, delegation: feeDelegation })?.fee ?? null)
      : null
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
  const confirmAwaitsStockNow = shelfConfirmAwaitsStock(orderStockPreview, parcelModeNow)
  const stockShortNow = !parcelModeNow && Boolean(orderStockPreview?.willAwaitStock)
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
  const [internalNote, setInternalNote] = useState('')
  const [deliveryNote, setDeliveryNote] = useState('')
  const [courierNoteSync, setCourierNoteSync] = useState<'sent' | 'not_sent' | null>(null)

  useEffect(() => {
    orderRef.current = order
  }, [order])

  useEffect(() => {
    prefetchRef.current = prefetch
  }, [prefetch])

  useEffect(() => {
    if (!order) {
      setInternalNote('')
      setDeliveryNote('')
      setCourierNoteSync(null)
      return
    }
    setInternalNote(order.internalNote?.trim() || '')
    setDeliveryNote(order.deliveryNote?.trim() || order.shippingNotes?.trim() || '')
    setCourierNoteSync(null)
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
    (res: ConfirmationNextResponse, opts?: { announce?: boolean; keepOrderIfMissing?: boolean; agentAction?: boolean }) => {
      setIdle(idleFrom(res))
      const blocked = rejectBlockRef.current
      // /next no longer carries the N+1 card (it is fetched on its own): keep the one we hold, unless it is now current.
      const served = !res.empty ? res.order?.id : null
      setPrefetch((held) => {
        const fromServer = res.prefetch && !res.empty && !blocked.has(res.prefetch.id) && res.prefetch.lines ? res.prefetch : null
        const keep = fromServer ?? held
        return keep && keep.id !== served && !blocked.has(keep.id) ? keep : null
      })
      const open = orderRef.current
      const pinned = Boolean(searchPinnedIdRef.current || inboundRef.current)
      if (!opts?.agentAction && open && pinned) {
        if (!res.empty && res.order?.id === open.id) {
          const st = res.order.status
          if (st !== 'PENDING' && st !== 'POSTPONED' && !res.order.recallTask) {
            setOrderUpdatedNotice(true)
            return
          }
          setOrder(res.order)
          setLockTaken(null)
          setOrderUpdatedNotice(false)
          return
        }
        if (backgroundRefreshKeepsOpenOrder(open.id, res.empty ? null : res.order?.id)) {
          setOrderUpdatedNotice(true)
        }
        return
      }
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
        setLockTaken(null)
        setOrderUpdatedNotice(false)
      } else if (!opts?.keepOrderIfMissing) {
        setOrder(null)
        setLockTaken(null)
      }
    },
    [announceArrival],
  )

  const loadNext = useCallback(
    async (opts?: { announce?: boolean; refreshSession?: boolean; agentAction?: boolean }) => {
      if (!token) return
      // Search pin: /next claims another order. Only an agent action may leave the searched card.
      if (!opts?.agentAction && (searchPinnedIdRef.current || inboundRef.current)) return
      setClaimingNext(true)
      perfMark('next', 'start')
      try {
        const res = await fetchConfirmationNext(token)
        applyNextPayload(res, { announce: opts?.announce, agentAction: opts?.agentAction })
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
    if (!token || inboundRef.current) return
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
    if (!order?.id || !token || state?.state !== 'ACTIVE' || inbound) return
    if (prefetchRef.current && prefetchRef.current.id !== order.id) return
    if (prefetchAskedFor.current === order.id) return
    prefetchAskedFor.current = order.id
    void refillPrefetch()
  }, [order?.id, token, state?.state, refillPrefetch, inbound])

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
    void fetchConfirmationBoot(token, wantedOrderId)
      .then(async (boot) => {
        if (cancelled) return
        const s = boot.session
        applySession(s)
        setError(null)
        setClaimLoadError(null)
        console.info(
          `[confirmation] boot:end +${Math.round(performance.now() - confirmationPerfOrigin.t0)}ms state=${s?.state ?? 'null'} server=${boot.elapsedMs}ms`,
        )
        if (s?.state === 'ACTIVE') {
          try {
            if (!cancelled) setClaimingNext(true)
            perfMark('next', 'start')
            const res = boot.next ?? (await fetchConfirmationNext(token, wantedOrderId))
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
      // StrictMode re-runs this effect; a cancelled boot must not block the next one.
      if (bootTokenRef.current === token) bootTokenRef.current = null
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

  const showLockTaken = useCallback(
    (name: string, at?: string) => {
      const when = at && !Number.isNaN(new Date(at).getTime()) ? new Date(at) : new Date()
      const time = when.toLocaleTimeString(locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en-GB' : 'fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: TUNIS_TIME_ZONE,
      })
      setLockTaken({
        message: t('confirmationQueue.lockTaken.banner', {
          name: name.trim() || t('confirmationQueue.lockTaken.unknown'),
          time,
        }),
      })
      setBusy(true)
    },
    [locale, t],
  )

  const showLockConflict = useCallback((message: string) => {
    setLockTaken({ message: message.trim() || t('confirmationQueue.lockTaken.unknown') })
    setBusy(true)
  }, [t])

  const applyPinnedLock = useCallback((next: PinnedLockState | null) => {
    pinLockRef.current = next
    setPinLock(next)
    if (next) setBusy(false)
  }, [])

  const reacquirePinnedLock = useCallback(
    async (orderId: string, opts?: { force?: boolean }) => {
      if (!token || !orderId) return false
      if (!opts?.force && pinReacquireTried.current === orderId) {
        if (!pinLockRef.current) applyPinnedLock({ kind: 'unreserved' })
        return false
      }
      pinReacquireTried.current = orderId
      try {
        const opened = await openConfirmationSearchOrder(
          token,
          orderId,
          inboundRef.current?.parkedCard?.id,
        )
        if (searchPinnedIdRef.current && searchPinnedIdRef.current !== orderId) return false
        const classified = pinnedLockFromSearchOpen(opened)
        if (classified.kind === 'acquired') {
          pinReacquireTried.current = null
          applyPinnedLock(null)
          setInbound((prev) =>
            prev
              ? { ...prev, readOnly: opened.readOnly, heldBy: opened.heldBy, parked: opened.parked, locking: false }
              : prev,
          )
          setOrder(opened.order)
          return true
        }
        applyPinnedLock(classified)
        setInbound((prev) =>
          prev
            ? {
                ...prev,
                readOnly: true,
                heldBy: classified.kind === 'held' ? classified.agent : prev.heldBy,
                locking: false,
              }
            : prev,
        )
        return false
      } catch (err) {
        const name = lockTakenNameFromError(err)
        applyPinnedLock(name ? { kind: 'held', agent: name } : { kind: 'unreserved' })
        return false
      }
    },
    [token, applyPinnedLock],
  )

  const showPinnedLockReject = useCallback(
    (err: unknown) => {
      const name = lockTakenNameFromError(err)
      applyPinnedLock(name ? { kind: 'held', agent: name } : { kind: 'unreserved' })
    },
    [applyPinnedLock],
  )

  const outcomeFailureText = useCallback(
    (err: unknown) => {
      const missing = missingPermissionFromError(err)
      if (missing) return t('confirmationQueue.missingAccess', { key: missing })
      if (err instanceof ApiError && err.status >= 500) return t('confirmationQueue.outcomeRetry')
      return apiMessageText(
        err instanceof ApiError ? (err.body as ApiMessageSource | null) : null,
        getAppLocale(),
        t,
        err instanceof Error ? err.message : t('confirmationQueue.outcomeRetry'),
      )
    },
    [locale, t],
  )

  useEffect(() => {
    if (!token || state?.state !== 'ACTIVE' || !order) return
    let stopped = false
    let timer = 0
    let backoffMs = 1_000
    const beat = () => {
      if (stopped || lockTakenRef.current || pinLockRef.current) return
      void confirmationPulse(token, order.id)
        .then((res) => {
          if (stopped) return
          backoffMs = 1_000
          const current = res.current
          if (res.dropped || current?.status === 'lost' || current?.status === 'taken') {
            // Pulse can lose a searched order before search/open locks it, or while it is read-only.
            // Keep the card on screen; only an agent action may open another order.
            if (searchPinnedIdRef.current || inboundRef.current) {
              if (current?.status === 'taken') {
                applyPinnedLock({
                  kind: 'held',
                  agent: current.takenByName?.trim() || t('confirmationQueue.lockTaken.unknown'),
                })
                return
              }
              void reacquirePinnedLock(order.id).then((ok) => {
                if (stopped || !ok) return
                timer = window.setTimeout(beat, 20_000)
              })
              return
            }
            showLockTaken(current?.takenByName || t('confirmationQueue.lockTaken.unknown'), current?.takenAt)
            void loadNext()
            return
          }
          if (res.stats) {
            setState((prev) => {
              if (!prev) return prev
              const next = { ...prev, stats: res.stats }
              if (queryScope) setSessionCache(queryScope, next)
              return next
            })
          }
          timer = window.setTimeout(beat, 20_000)
        })
        .catch(() => {
          if (stopped) return
          timer = window.setTimeout(beat, backoffMs)
          backoffMs = Math.min(backoffMs * 2, 20_000)
        })
    }
    const kick = () => {
      window.clearTimeout(timer)
      beat()
    }
    beat()
    const onVis = () => {
      if (document.visibilityState === 'visible') kick()
    }
    window.addEventListener('focus', kick)
    window.addEventListener('online', kick)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      stopped = true
      window.clearTimeout(timer)
      window.removeEventListener('focus', kick)
      window.removeEventListener('online', kick)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [token, state?.state, order?.id, recallCustom, loadNext, showLockTaken, reacquirePinnedLock, applyPinnedLock, pinLock, t])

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
      let msg = outcomeFailureText(err)
      // Jamais d’enums bruts (POSTPONED → UNREACHABLE, etc.)
      if (/Transition invalide|→\s*[A-Z_]+|[A-Z_]{3,}\s*→|OrderStatus/i.test(msg)) {
        msg = t('confirmationQueue.saveOutcomeFailed')
      }
      // Commande sortie de file / reprise par un autre agent → suivante
      // Échec outcome : on garde la carte (lock intact pour réessayer).
      if (isLockConflictError(err) || (searchPinnedIdRef.current && isPinnedLockRejectError(err))) {
        if (searchPinnedIdRef.current) {
          showPinnedLockReject(err)
        } else {
          setError(msg)
          toast.error(msg)
          showLockConflict(msg)
          void loadNext()
        }
      } else {
        setError(msg)
        toast.error(msg)
        if (/sortie de file|plus confirmable|déjà en /i.test(msg)) {
          setOrder(null)
          void loadNext()
        }
      }
    } finally {
      setBusy(false)
    }
  }

  function outcomeRulesNow(): CallOutcomeRule[] {
    return confSettingsQ.data?.callOutcomeRules ?? confSettingsQ.data?.callOutcomeDefaults ?? []
  }

  function outcomeSaveHint(outcome: string): string {
    if (outcome === 'confirmed') return ''
    const rules = outcomeRulesNow()
    const rule = rules.find((row) => row.outcome === outcome)
    return outcomeEffectHint(rule, outcome, outcomeEffectTone(outcome, rule), t)
  }

  function scheduleUndo(attemptId: string, label: string, expiresAtIso: string, hint = '') {
    if (undoToastId.current) toast.dismiss(undoToastId.current)
    undoToastId.current = null
    const remainingMs = new Date(expiresAtIso).getTime() - Date.now()
    if (remainingMs <= 0) return
    undoToastId.current = toast.success(
      hint
        ? t('confirmationQueue.savedToastHint', { label, hint })
        : t('confirmationQueue.savedToast', { label }),
      {
        durationMs: remainingMs,
        action: { label: t('confirmationQueue.undo'), onClick: () => void onUndo(attemptId) },
      },
    )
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
            scheduleUndo(
              res.undo.attemptId,
              t('confirmationQueue.saved'),
              res.undo.expiresAt,
              outcomeSaveHint(sent.body.outcome),
            )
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
    const displayed = orderRef.current
    if (!token || !displayed) {
      toast.error(t('confirmationQueue.outcomeBlocked', { reason: t('confirmationQueue.claimError') }))
      return
    }
    if (orderTabForeign) {
      toast.error(t('confirmationQueue.outcomeBlocked', { reason: t('confirmationQueue.tabLock.bar') }))
      return
    }
    if (inboundRef.current?.readOnly || lockTakenRef.current || pinLockRef.current) {
      toast.error(
        t('confirmationQueue.outcomeBlocked', {
          reason: pinLock?.kind === 'held'
            ? t('confirmationQueue.search.heldByAgent', { agent: pinLock.agent })
            : pinLock?.kind === 'unreserved'
              ? t('confirmationQueue.search.unreserved')
              : t('confirmationQueue.search.readOnly'),
        }),
      )
      return
    }
    const order = displayed
    if (order.recallTask) {
      toast.error(t('confirmationQueue.outcomeBlocked', { reason: t('confirmationQueue.recallTaskOutcome') }))
      return
    }
    if (outcomeInflightRef.current.has(order.id)) {
      toast.error(t('confirmationQueue.outcomeInFlight'))
      return
    }
    // Never confirm without gouvernorat + délégation + exact address (the card is already open on the missing field).
    // The card as the agent sees it counts: a délégation picked but not saved yet is saved just below.
    if (outcome === 'confirmed' && zoneBlocks(currentAddress(order))) {
      toast.error(t('confirmationQueue.zoneRequired'))
      return
    }
    if (outcome === 'confirmed' && addressUnsaved) {
      toast.error(t('address.unsavedConfirm'))
      focusAddressSearch()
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
    if (outcome === 'confirmed' && parcelChecking) {
      toast.error(t('confirmationQueue.parcel.checking'))
      return
    }
    // Never confirm an empty order (the server rejects it too).
    if (outcome === 'confirmed' && orderRef.current && orderRef.current.lines.length === 0) {
      toast.error(t('confirmationQueue.emptyOrderHint'))
      return
    }
    outcomeInflightRef.current.add(order.id)
    setPendingOutcome(outcome)
    setAddressNote(null)
    // Confirmé saves the address first and stays on the card if that save fails.
    // Every other outcome never waits: no agent edit → save nothing; an edit → save only valid fields.
    if (outcome === 'confirmed') {
      if (!(await flushAddressDraft())) {
        outcomeInflightRef.current.delete(order.id)
        setPendingOutcome(null)
        toast.error(t('address.saveError'))
        return
      }
    } else if (addressAgentEditedRef.current) {
      const cur = orderRef.current ?? order
      const draft = currentAddress(cur)
      const saved = await flushDraftDetailedOf(cur, (patch) => saveAddress(patch, { quiet: true }))
      if (!saved.ok || saved.held) {
        const hold = heldAddressReason(toAddressValue(cur), draft, 'address.saveError')
        const reason = !saved.ok
          ? lineErrorText(saved.error)
          : hold === 'address.pickFromList' || hold === 'address.zipInvalid'
            ? t(hold)
            : t('address.saveError')
        showAddressNotSaved(reason)
      }
    }
    // Pending line changes first: the card (and its updatedAt) must be current for the outcome.
    if (lineOpsRef.current.size > 0) {
      await flushLineOps()
      if (outcome === 'confirmed' && (orderRef.current?.lines.length ?? 0) === 0) {
        outcomeInflightRef.current.delete(order.id)
        setPendingOutcome(null)
        toast.error(t('confirmationQueue.emptyOrderHint'))
        return
      }
    }
    const current = orderRef.current?.id === order.id ? orderRef.current : order

    const nextCard = prefetchRef.current
    const bundled = prefetchBundleRef.current
    const appliedRelated = includeRelated
    const relatedSnapshot = current.relatedOrders ?? []
    const orderIds = appliedRelated
      ? [current.id, ...relatedSnapshot.map((r) => r.id)]
      : [current.id]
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
      // Inbound call: the parked queue order comes back from the server, not from the N+1 slot.
      if (inboundRef.current?.parked) return
      // Same phone as the card just handled: do not flash that number again.
      if (nextCard && sameCardPhone(nextCard, current)) {
        setPrefetch(null)
        setOrder(null)
        return
      }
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
    setPendingOutcome(null)

    const confirmedBump = isCountedAgentConfirmation({
      outcome,
      confirmStatus: extra?.confirmStatus,
    })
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
            ...(prev.stats.waiting == null
              ? {}
              : { waiting: Math.max(0, prev.stats.waiting - dir) }),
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
          const confirmKey: MessageKey | undefined =
            extra?.confirmStatus === 'AWAITING_STOCK'
              ? confirmAwaitsStockNow
                ? 'confirmationQueue.status.confirmAwait'
                : 'confirmationQueue.status.holdStock'
              : extra?.confirmStatus === 'POSTPONED'
                ? 'confirmationQueue.status.postponed'
                : extra?.confirmStatus === 'CONFIRMED'
                  ? 'confirmationQueue.status.confirm'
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
            appliedRelated
              ? t('confirmationQueue.related.updated', {
                  orders: [current, ...relatedSnapshot]
                    .map((o) => formatOrderNumber(o.externalNumber))
                    .join(', '),
                })
              : extra?.deliverySchedule || outcome === 'confirmed'
                ? ''
                : outcomeSaveHint(outcome),
          )
        }
        searchPinnedIdRef.current = null
        pinReacquireTried.current = null
        applyPinnedLock(null)
        setOrderUpdatedNotice(false)
        if (inboundRef.current?.parked) {
          // Outcome on an inbound call counts like a normal call, then the parked queue order comes back.
          const back = await returnFromConfirmationSearch(token)
          setInbound(null)
          applyNextPayload(back, { agentAction: true })
          void refillPrefetch()
        } else if (res.order) {
          if (rejectBlockRef.current.has(res.order.id)) {
            // Never re-serve a rejected order via prefetch/next until resolved.
            setOrder(current)
            setPrefetch(null)
          } else if (sameCardPhone(res.order, current)) {
            setOrder(null)
            setPrefetch(null)
            await releaseConfirmationLocks(token)
            await loadNext({ refreshSession: false, agentAction: true })
          } else {
            applyNextPayload(res, { agentAction: true })
            void refillPrefetch()
          }
        } else if (!nextCard || sameCardPhone(nextCard, current)) {
          await loadNext({ refreshSession: false, agentAction: true })
          if (sameCardPhone(orderRef.current, current)) {
            await releaseConfirmationLocks(token)
            await loadNext({ refreshSession: false, agentAction: true })
          }
        } else {
          if (sameCardPhone(orderRef.current, current)) {
            setOrder(null)
            setPrefetch(null)
            await releaseConfirmationLocks(token)
            await loadNext({ refreshSession: false, agentAction: true })
          } else {
            void refillPrefetch()
          }
        }
      } catch (err) {
        bumpStats(-1)
        justPromotedIdRef.current = null
        const lockLost = isLockConflictError(err)
        if (!lockLost) {
          setOrder(current)
          setPrefetch(nextCard && !rejectBlockRef.current.has(nextCard.id) ? nextCard : null)
          if (bundled?.orderId === current.id) {
            applyStockPreview(stockPreviewKey(current), bundled.stock)
            setUpsellPreview(bundled.upsell)
          }
        }

        const network = classifyOutcomeError(err) === 'network'

        if (network) {
          setOrder(current)
          setPrefetch(nextCard && !rejectBlockRef.current.has(nextCard.id) ? nextCard : null)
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
        } else if (lockLost || (searchPinnedIdRef.current && isPinnedLockRejectError(err))) {
          commitOutcomeQueue(
            outcomeRetryRef.current.filter((p) => p.orderId !== current.id && p.clientMutationId !== clientMutationId),
          )
          if (searchPinnedIdRef.current) {
            showPinnedLockReject(err)
            return
          }
          const msg = outcomeFailureText(err)
          showLockConflict(msg)
          toast.error(
            outcome === 'cancelled'
              ? t('confirmationQueue.cancelRejected', { reason: msg })
              : t('confirmationQueue.outcomeRejected', { reason: msg }),
          )
          searchPinnedIdRef.current = null
          setOrderUpdatedNotice(false)
          setOrder(null)
          void loadNext({ agentAction: true })
        } else {
          const msg = outcomeFailureText(err)
          commitOutcomeQueue(
            outcomeRetryRef.current.filter((p) => p.orderId !== current.id && p.clientMutationId !== clientMutationId),
          )
          toast.error(
            outcome === 'cancelled'
              ? t('confirmationQueue.cancelRejected', { reason: msg })
              : t('confirmationQueue.outcomeRejected', { reason: msg }),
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

  /** « Rappel avant envoi »: OK, envoyer / Décaler la date / Annuler, then the next card. */
  async function onRecallOutcome(outcome: RecallOutcome, date?: string) {
    if (!token || !order) return
    const day = date ?? order.deliveryNotBefore ?? ''
    await run(async () => {
      const res = await submitRecallOutcome(token, { outcome, orderId: order.id, ...(date ? { date } : {}) })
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
    if (!token || !order || orderTabForeign || inboundRef.current?.readOnly || (lockTakenRef.current || pinLockRef.current)) return
    await run(async () => {
      const res = await patchConfirmationOrder(token, order.id, patch)
      if (res.order) setOrder(res.order)
    })
  }

  async function saveCallNote(patch: { deliveryNote?: string | null; internalNote?: string | null }) {
    if (!token || !order || orderTabForeign || inboundRef.current?.readOnly || (lockTakenRef.current || pinLockRef.current)) {
      throw new Error('locked')
    }
    const prevDelivery = order.deliveryNote?.trim() || order.shippingNotes?.trim() || ''
    const prevInternal = order.internalNote?.trim() || ''
    try {
      const res = await patchConfirmationOrder(token, order.id, patch)
      if (res.order) setOrder(res.order)
      if (patch.deliveryNote !== undefined) setCourierNoteSync(res.courierNoteSync ?? null)
    } catch (err) {
      if (patch.deliveryNote !== undefined) setDeliveryNote(prevDelivery)
      if (patch.internalNote !== undefined) setInternalNote(prevInternal)
      if (searchPinnedIdRef.current && isPinnedLockRejectError(err)) {
        showPinnedLockReject(err)
        throw err
      }
      toast.error(
        apiMessageText(
          err instanceof ApiError ? (err.body as ApiMessageSource | null) : null,
          getAppLocale(),
          t,
          err instanceof Error ? err.message : t('orderDrawer.notesSaveError'),
        ),
      )
      throw err
    }
  }

  async function changeFee(next: number) {
    if (!order) return
    const prev = order.shippingFee
    await patchCurrent({ shippingFee: next })
    setFeeWaiveOpen(next + 0.0005 < prev)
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
      // Pinned search: /next would claim another queue order. Reload this card only.
      if (searchPinnedIdRef.current === orderId) {
        const card = await fetchConfirmationSearchCard(token, orderId)
        if (card.order?.id === orderId) {
          applyServerCard(card.order)
          return card.order
        }
        return orderRef.current?.id === orderId ? orderRef.current : null
      }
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
    return apiMessageText(
      err instanceof ApiError ? (err.body as ApiMessageSource | null) : null,
      getAppLocale(),
      t,
      err instanceof Error && err.message ? err.message : t('common.error'),
    )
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
      if (searchPinnedIdRef.current && isPinnedLockRejectError(err)) showPinnedLockReject(err)
      else toast.error(lineErrorText(err))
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
      if (searchPinnedIdRef.current && isPinnedLockRejectError(err)) showPinnedLockReject(err)
      else toast.error(lineErrorText(err))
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
      if (searchPinnedIdRef.current && isPinnedLockRejectError(err)) showPinnedLockReject(err)
      else toast.error(lineErrorText(err))
      // Roll back the optimistic pack; never call /next on a 409 lock miss (that would reclaim and enable a rewrite).
      if (orderRef.current?.id === v.orderId) setLocalOrder(v.prev)
      if (err instanceof ApiError && err.status === 409) {
        if (isLockConflictError(err) || (searchPinnedIdRef.current && isPinnedLockRejectError(err))) {
          if (searchPinnedIdRef.current) showPinnedLockReject(err)
          else {
            showLockConflict(lineErrorText(err))
            void loadNext()
          }
        }
        return
      }
      void healOrder(v.orderId)
    },
  })

  const addressMutation = useMutation({
    mutationKey: LINE_MUTATION_KEY,
    scope: { id: 'confirmation-lines' },
    mutationFn: (v: { orderId: string; patch: AddressPatch; quiet?: boolean }) =>
      patchConfirmationOrder(token!, v.orderId, v.patch),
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
      if (searchPinnedIdRef.current && isPinnedLockRejectError(err)) showPinnedLockReject(err)
      else if (!v.quiet) toast.error(lineErrorText(err))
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
    if (!token || !cur || orderTabForeign || inboundRef.current?.readOnly || (lockTakenRef.current || pinLockRef.current)) return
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
    if (!token || !orderRef.current || orderTabForeign || inboundRef.current?.readOnly || (lockTakenRef.current || pinLockRef.current)) return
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
    if (!token || !orderRef.current || orderTabForeign || inboundRef.current?.readOnly || (lockTakenRef.current || pinLockRef.current)) return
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
    if (!token || !orderRef.current || orderTabForeign || inboundRef.current?.readOnly || (lockTakenRef.current || pinLockRef.current)) return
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
  function saveAddress(patch: AddressPatch, opts?: { quiet?: boolean }): Promise<unknown> {
    const cur = orderRef.current
    if (!token || !cur) return Promise.resolve()
    const p = addressMutation.mutateAsync({ orderId: cur.id, patch, quiet: opts?.quiet })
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

  function showAddressNotSaved(reason: string) {
    const note = t('confirmationQueue.addressNotSaved', { reason })
    setAddressNote(note)
    toast.warning(note)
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
      if (inField || !order || state?.state !== 'ACTIVE' || busy || searchCardPending || inboundRef.current?.locking || (lockTakenRef.current || pinLockRef.current)) return
      // « Livrer plus tard » panel: its own keys (1–5, Entrée).
      if (chipPanel === 'schedule' && (/^[0-9]$/.test(e.key) || e.key === 'Enter')) return
      // « Rappel avant envoi »: only its three actions (on the card) and the phone copy.
      if (order.recallTask) {
        if (e.code === 'Space') {
          e.preventDefault()
          copyPhone()
        }
        return
      }

      // Menu ouvert (statut / rappel) ou picker : un chiffre choisit l’option.
      if (/^[1-9]$/.test(e.key)) {
        e.preventDefault()
        const n = Number(e.key)
        if (statusMenuOpen) {
          const opt = confirmStatusOptions({
            parcelMode: parcelModeNow,
            confirmAwaitsStock: confirmAwaitsStockNow,
            stockShort: stockShortNow,
          })[n - 1]
          if (opt?.id === 'SCHEDULED') {
            requestSchedulePanel()
            onStatusMenuChange(false)
          } else if (opt) {
            void onOutcome('confirmed', { confirmStatus: opt.confirmStatus })
          }
        } else if (recallMenuOpen) {
          const chip = RECALL_CHIPS[n - 1]
          if (chip && !recallChipView(chip, recallWorkHours).hidden) void fireRecallChip(chip)
        } else {
          const rules =
            confSettingsQ.data?.callOutcomeRules ?? confSettingsQ.data?.callOutcomeDefaults ?? []
          const outcome = outcomeShortcutMap(rules, t).get(e.key)
          if (outcome === 'recall') {
            setRecallMenuOpen(true)
            setChipPanel('none')
          } else if (outcome && isCallOutcomeEnabled(outcome, rules)) {
            void onOutcome(outcome as CallOutcome)
          }
        }
        return
      }

      // Entrée ouvre le menu des statuts quand aucun champ n’a le focus
      // (menu ouvert : Entrée est laissé au menu pour valider l’item focalisé).
      if (e.key === 'Enter') {
        if (statusMenuOpen) return
        e.preventDefault()
        if (zoneMissing || addressUnsaved || outOfZoneCarrier || parcelBlock || parcelChecking) return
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
        if (zoneMissing || addressUnsaved || parcelBlock || parcelChecking) return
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
        const rules =
          confSettingsQ.data?.callOutcomeRules ?? confSettingsQ.data?.callOutcomeDefaults ?? []
        if (isCallOutcomeEnabled('hesitant', rules)) void onOutcome('hesitant')
      } else if (k === 'n') {
        e.preventDefault()
        const rules =
          confSettingsQ.data?.callOutcomeRules ?? confSettingsQ.data?.callOutcomeDefaults ?? []
        if (isCallOutcomeEnabled('no_answer', rules)) void onOutcome('no_answer')
      } else if (k === 'o') {
        e.preventDefault()
        const rules =
          confSettingsQ.data?.callOutcomeRules ?? confSettingsQ.data?.callOutcomeDefaults ?? []
        if (isCallOutcomeEnabled('busy', rules)) void onOutcome('busy')
      } else if (k === 'e') {
        e.preventDefault()
        const rules =
          confSettingsQ.data?.callOutcomeRules ?? confSettingsQ.data?.callOutcomeDefaults ?? []
        if (isCallOutcomeEnabled('phone_off', rules)) void onOutcome('phone_off')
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
  }, [order, state?.state, busy, chipPanel, recallMenuOpen, statusMenuOpen, zoneMissing, addressUnsaved, outOfZoneCarrier, parcelBlock, parcelChecking, parcelModeNow, confirmAwaitsStockNow, stockShortNow, searchCardPending])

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
      <div className="h-full min-h-0" style={dtFont}>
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

  const hideQueueSize = !hasUiPermission('confirmation.view')
  const waitingCount = hideQueueSize ? undefined : stats.waiting

  return (
    <div className="flex h-full min-h-0 flex-col bg-card" style={dtFont}>
      <header className="sticky top-0 z-10 flex h-11 shrink-0 items-center gap-2 overflow-x-auto border-b border-surface-border-subtle bg-card px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden max-md:px-3 dark:border-white/[0.06]">
        <div className="flex min-w-0 items-center gap-2 font-semibold text-foreground">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-[#2f6fde] text-delta font-semibold text-white">
            {agentInitials(state.agent.name)}
          </span>
          <span className="truncate">{state.agent.name}</span>
          {!hasUiPermission('confirmation.supervise') ? (
            <span className="text-badge font-normal text-muted-foreground">{t('confirmationQueue.agentBadge')}</span>
          ) : null}
        </div>

        <span
          className={cn(sessionStatChip, 'max-md:hidden')}
          title={t('confirmationQueue.stat.todayTitle', {
            processed: stats.processedToday ?? 0,
            confirmed: stats.confirmedToday,
          })}
        >
          <span className="font-semibold text-foreground tabular-nums">
            <TweenNumber value={stats.processedInSession} />
          </span>
          {t('confirmationQueue.stat.processed')}
        </span>

        <span className={cn(sessionStatChip, 'max-md:hidden')} title={t('confirmationQueue.stat.confirmedTitle')}>
          <Check className="size-3.5 text-muted-foreground" aria-hidden />
          <span className="font-semibold text-foreground tabular-nums">
            <TweenNumber value={stats.confirmedInSession} />
          </span>
          {t('confirmationQueue.stat.confirmed')}
        </span>

        <PendingSyncChip
          items={pendingOutcomes}
          open={syncListOpen}
          onOpenChange={setSyncListOpen}
          onRetry={retryOutcome}
          onAbandon={abandonOutcome}
        />

        {token && state.state === 'ACTIVE' ? (
          <ConfirmationSearch
            token={token}
            onPick={(hit: ConfirmationSearchHit) => {
              const seq = ++searchOpenSeq.current
              const started = performance.now()
              const previous = inboundRef.current
              const parkedCard = previous ? previous.parkedCard : orderRef.current
              searchPinnedIdRef.current = hit.id
              pinReacquireTried.current = null
              applyPinnedLock(null)
              setOrderUpdatedNotice(false)
              const cached = queryScope
                ? queryClient.getQueryData<{ order: ConfirmationOrderCard }>(
                    queryKeys.confirmation.searchCard(queryScope, hit.id),
                  )
                : undefined
              setPrefetch(null)
              setSearchCardPending(!cached?.order)
              setInbound({
                readOnly: false,
                heldBy: null,
                parked: Boolean(previous?.parked || parkedCard),
                parkedCard,
                locking: true,
              })
              setOrder(cached?.order ?? confirmationCardFromSearchHit(hit))
              setError(null)
              const logOpen = () => {
                const ms = Math.round(performance.now() - started)
                const line = `confirmation.search-open ui total=${ms}ms budget=300ms`
                if (ms >= 300) console.warn(`SLOW ${line}`)
                else console.info(line)
              }
              if (cached?.order) logOpen()
              const cardP = cached?.order
                ? Promise.resolve(cached)
                : queryScope
                  ? queryClient.fetchQuery({
                      queryKey: queryKeys.confirmation.searchCard(queryScope, hit.id),
                      queryFn: () => fetchConfirmationSearchCard(token, hit.id),
                      staleTime: 15_000,
                    })
                  : fetchConfirmationSearchCard(token, hit.id)
              void cardP
                .then((card) => {
                  if (isStaleSearchResponse(seq, searchOpenSeq.current)) return
                  setOrder(card.order)
                  setSearchCardPending(false)
                  if (!cached?.order) logOpen()
                })
                .catch(() => undefined)
              void openConfirmationSearchOrder(token, hit.id, parkedCard?.id)
                .then((opened) => {
                  if (isStaleSearchResponse(seq, searchOpenSeq.current)) return
                  if (!opened.readOnly && !opened.parked) {
                    setInbound(null)
                    setOrder(opened.order)
                    setSearchCardPending(false)
                    setError(null)
                    return
                  }
                  setInbound({
                    readOnly: opened.readOnly,
                    heldBy: opened.heldBy,
                    parked: opened.parked,
                    parkedCard,
                    locking: false,
                  })
                  setOrder(opened.order)
                  setSearchCardPending(false)
                  setError(null)
                })
                .catch((err) => {
                  if (isStaleSearchResponse(seq, searchOpenSeq.current)) return
                  setSearchCardPending(false)
                  searchPinnedIdRef.current = previous ? parkedCard?.id ?? null : null
                  setInbound(previous)
                  setOrder(parkedCard)
                  setError(err instanceof Error ? err.message : t('confirmationQueue.claimError'))
                })
            }}
          />
        ) : null}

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
                              waiting:
                                !hasUiPermission('confirmation.view')
                                  ? undefined
                                  : state.stats.waiting,
                            }
                          : null
                        const ended = await endConfirmationSession(token!)
                        applySession(ended)
                        setOrder(null)
                        if (snap) {
                          setEndSummary({
                            ...snap,
                            waiting:
                              !hasUiPermission('confirmation.view')
                                ? undefined
                                : ended.stats.waiting,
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
                <Link
                  to="/app/orders/mes-points"
                  className={sessionStatChip}
                  title={t('upsell.points.myPoints')}
                >
                  {t('confirmationQueue.points.monthShort', { n: 0 })}
                </Link>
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
                              waiting:
                                !hasUiPermission('confirmation.view')
                                  ? undefined
                                  : state.stats.waiting,
                            }
                          : null
                        const ended = await endConfirmationSession(token!)
                        applySession(ended)
                        setOrder(null)
                        if (snap) {
                          setEndSummary({
                            ...snap,
                            waiting:
                              !hasUiPermission('confirmation.view')
                                ? undefined
                                : ended.stats.waiting,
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

      {orderUpdatedNotice && order ? (
        <div
          data-testid="confirmation-order-updated-bar"
          className="flex h-8 shrink-0 items-center bg-info-soft px-4 text-body-sm text-info-strong"
        >
          <span className="min-w-0 truncate">{t('confirmationQueue.search.updated')}</span>
        </div>
      ) : null}

      {inbound && order ? (
        <div
          data-testid="confirmation-inbound-bar"
          className="flex h-8 shrink-0 items-center justify-between gap-3 bg-info-soft px-4 text-body-sm text-info-strong"
        >
          <span className="min-w-0 truncate">
            {inbound.locking ? t('confirmationQueue.search.locking') : t('confirmationQueue.search.inbound')}
            {inbound.heldBy ? ` · ${t('confirmationQueue.search.heldBy', { agent: inbound.heldBy })}` : ''}
            {inbound.readOnly && !inbound.heldBy ? ` · ${t('confirmationQueue.search.readOnly')}` : ''}
          </span>
          <Button
            type="button"
            size="sm"
            className="h-6 shrink-0 px-2 text-body-xs"
            onClick={() => {
              void (async () => {
                if (!token) return
                if (inbound.readOnly && !inbound.parked) {
                  searchPinnedIdRef.current = null
                  pinReacquireTried.current = null
                  applyPinnedLock(null)
                  setOrderUpdatedNotice(false)
                  setOrder(inbound.parkedCard)
                  setInbound(null)
                  return
                }
                const back = await returnFromConfirmationSearch(token)
                searchPinnedIdRef.current = null
                pinReacquireTried.current = null
                applyPinnedLock(null)
                setOrderUpdatedNotice(false)
                setInbound(null)
                applyNextPayload(back, { agentAction: true })
                void refillPrefetch()
              })()
            }}
          >
            {t('confirmationQueue.search.back')}
          </Button>
        </div>
      ) : null}

      {addressNote ? (
        <div
          data-testid="confirmation-address-note"
          className="flex h-8 shrink-0 items-center bg-warning-soft px-4 text-body-sm text-warning-strong"
        >
          <span className="min-w-0 truncate">{addressNote}</span>
        </div>
      ) : null}

      {pinLock && order ? (
        <div
          data-testid="confirmation-pin-lock-banner"
          className="flex h-8 shrink-0 items-center justify-between gap-3 bg-critical-soft px-4 text-body-sm text-critical-strong"
        >
          <span className="min-w-0 truncate">
            {pinLock.kind === 'held'
              ? t('confirmationQueue.search.heldByAgent', { agent: pinLock.agent })
              : t('confirmationQueue.search.unreserved')}
          </span>
          {pinLock.kind === 'unreserved' ? (
            <Button
              type="button"
              size="sm"
              className="h-6 shrink-0 px-2 text-body-xs"
              data-testid="confirmation-pin-lock-retry"
              onClick={() => {
                const id = searchPinnedIdRef.current || order.id
                pinReacquireTried.current = null
                void reacquirePinnedLock(id, { force: true })
              }}
            >
              {t('confirmationQueue.retry')}
            </Button>
          ) : null}
        </div>
      ) : null}

      {lockTaken && order ? (
        <div
          data-testid="confirmation-lock-taken-banner"
          className="flex h-8 shrink-0 items-center bg-critical-soft px-4 text-body-sm text-critical-strong"
        >
          <span className="min-w-0 truncate">
            {lockTaken.message}
          </span>
        </div>
      ) : null}

      {orderTabForeign && order ? (
        <div
          data-testid="confirmation-readonly-bar"
          className="flex h-8 shrink-0 items-center justify-between gap-3 bg-info-soft px-4 text-body-sm text-info-strong"
        >
          <span className="min-w-0 truncate">{t('confirmationQueue.tabLock.bar')}</span>
          <Button type="button" size="sm" className="h-6 shrink-0 px-2 text-body-xs" onClick={takeOverOrderTab}>
            {t('confirmationQueue.tabLock.resume')}
          </Button>
        </div>
      ) : null}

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
          waiting={waitingCount}
          onStart={() => void onStart()}
          busy={busy}
          closedLabel={state.callHoursOpen === false ? closedLabel : null}
        />
      ) : paused ? (
        <div className={cn('flex flex-1 flex-col items-center justify-center rounded-xl border', dt.headerLine, dt.surface)}>
          <Pause className="mb-3 size-8 text-content-secondary" />
          <p className={cn('text-heading-lg', dt.primary)}>{t('confirmationQueue.paused.title')}</p>
          <p className={cn('mt-1 text-heading-md', dt.secondary)}>
            {waitingCount == null
              ? t('confirmationQueue.idle.nextAvailable')
              : t('confirmationQueue.paused.waiting', { count: waitingCount })}
          </p>
        </div>
      ) : !order && claimingNext && !idle ? (
        <ConfirmationQueueSkeleton />
      ) : !order ? (
        <QueueIdlePanel
          idle={idle}
          waiting={waitingCount}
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
        <div className="grid min-h-0 flex-1 grid-cols-1 items-stretch gap-[10px] overflow-hidden p-3 pb-[76px] lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[minmax(0,1fr)] lg:gap-x-3 lg:pb-3">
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
                cn(confirmLeftScroll, 'flex h-full flex-col gap-[10px] transition-shadow duration-500'),
                arriveFlash && 'rounded-xl ring-2 ring-emerald-400/80 shadow-[0_0_0_4px_rgba(52,211,153,0.15)]',
              )}
            >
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
                'flex flex-col gap-[10px]',
                (orderTabForeign || inbound?.readOnly || lockTaken || pinLock) && 'pointer-events-none select-none opacity-80',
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
                onUnsavedChange={onAddressUnsavedChange}
                onAgentEditChange={onAddressAgentEditChange}
                carrierAccountId={carrierPreview?.carrierId ?? null}
                focusAddressSearch={addressSearchRequest}
                statusLabel={orderStatusLabel(order.status)}
                statusApi={order.status}
                createdAgo={timeAgo(order.createdAt)}
                attemptLine={`${order.attemptCount}/${order.maxAttempts ?? 5} ${t('confirmationQueue.meta.noAnswer')}`}
                parcelBadge={parcelBadge}
                addressPending={searchCardPending}
              />

              {(order.relatedOrders?.length ?? 0) > 0 ? (
                <RelatedOrdersCard
                  orders={order.relatedOrders!}
                  includeRelated={includeRelated}
                  onIncludeRelatedChange={setIncludeRelated}
                  cancelBusy={busy}
                  onCancelDuplicate={(siblingId) => {
                    void run(async () => {
                      const res = await cancelSiblingDuplicate(token!, siblingId)
                      const ref = formatOrderNumber(
                        order.relatedOrders?.find((r) => r.id === siblingId)?.externalNumber,
                      )
                      setOrder((prev) =>
                        prev && prev.id === order.id
                          ? { ...prev, relatedOrders: res.relatedOrders, relatedCount: res.relatedCount }
                          : prev,
                      )
                      toast.success(t('confirmationQueue.related.cancelledDuplicate', { ref }))
                    })
                  }}
                />
              ) : null}

              {order.hasUndefinedKit ? (
                <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-body-xs text-critical-strong">
                  <span>{t('confirmationQueue.undefinedKit')}</span>
                  <Link
                    to="/app/products?tab=packs&kits=todo"
                    className="font-medium underline underline-offset-2"
                  >
                    {t('confirmationQueue.undefinedKit.link')}
                  </Link>
                </div>
              ) : null}

              {/* Panier */}
              {searchCardPending ? (
                <ConfirmationProductsCardSkeleton />
              ) : (
              (() => {
                // Channel discount (EasySell / Shopify quantity offers): lines are at the pre-discount unit price, the total is net.
                const cod = resolveCodTotal({ total: order.total, shippingFee: order.shippingFee })
                const discount = resolveOrderDiscount({ linesSubtotal: order.subtotal, fee: cod.fee, codTotal: cod.total })
                const parcelMode =
                  (orderStockPreview?.reservationMode ?? invSettingsQ.data?.reservationMode) === 'PARCEL_ONLY'
                return (
                  <>
                  <span className={confirmShellCard} data-testid="confirmation-products">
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
                    onFeeChange={
                      orderTabForeign || inboundRef.current?.readOnly || (lockTakenRef.current || pinLockRef.current) ? undefined : (fee) => void changeFee(fee)
                    }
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
                        <span className="inline-flex items-center gap-1">
                          {order.source !== 'manual' ? (
                            <span className="inline-flex items-center rounded-md bg-fill px-1.5 py-0.5 text-body-xs text-content-secondary">
                              {integrationLabel(order.source ?? '', t)}
                            </span>
                          ) : null}
                          {order.shippingFeeEdited ? (
                            <span className="inline-flex items-center rounded-md bg-fill px-1.5 py-0.5 text-body-xs text-content-secondary">
                              {t('confirmationQueue.delivery.badgeEdited')}
                            </span>
                          ) : null}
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
                  {feeWaiveOpen ? (
                    <ShippingFeeWaiveChips
                      disabled={busy}
                      onPick={(reason) => {
                        void patchCurrent({ shippingFeeWaiveReason: reason }).then(() => setFeeWaiveOpen(false))
                      }}
                    />
                  ) : null}
                  </>
                )
              })()
              )}

              {searchCardPending ? null : (
              <div className={cn(confirmShellCard, 'space-y-3')}>
                <div className="flex items-center gap-2">
                  <span className="text-call-title text-foreground">{t('confirmationQueue.totals.delivery')}</span>
                  <div className="ms-auto" data-testid="confirmation-carrier">
                    {carrierPreviewQ.data?.carrierId && carrierPreviewQ.data.carrierKey && !carrierEditable ? (
                      <span className="text-body-sm text-content-secondary" data-testid="confirmation-carrier-readonly">
                        {t('orderCarrier.readOnly', {
                          name: livreurName(
                            { carrierKey: carrierPreviewQ.data.carrierKey, name: carrierPreviewQ.data.carrierName },
                            t,
                          ),
                        })}
                      </span>
                    ) : carrierPreviewQ.data?.carrierId && carrierPreviewQ.data.carrierKey ? (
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

                <OrderNotesPair
                  deliveryNote={deliveryNote}
                  internalNote={internalNote}
                  disabled={busy || orderTabForeign || Boolean(inbound?.readOnly) || Boolean(lockTaken) || Boolean(pinLock)}
                  courierNotSent={courierNoteSync === 'not_sent'}
                  onDeliveryChange={setDeliveryNote}
                  onInternalChange={setInternalNote}
                  onDeliveryCommit={(next) => saveCallNote({ deliveryNote: next || null })}
                  onInternalCommit={(next) => saveCallNote({ internalNote: next || null })}
                />
              </div>
              )}

            </div>
            </motion.div>
          </AnimatePresence>

          {/* Panneau décision — colonne droite 400px */}
          <aside className={cn(confirmRightScroll, 'hidden h-full flex-col gap-[10px] lg:flex lg:w-[400px] lg:shrink-0')}>
            {searchCardPending ? (
              <ConfirmationPickerSkeleton />
            ) : (
            <DecisionPanel
              okFlash={okFlash}
              order={order}
              busy={busy || orderTabForeign || Boolean(inbound?.readOnly) || Boolean(inbound?.locking) || Boolean(lockTaken) || Boolean(pinLock)}
              active={active && !orderTabForeign && !inbound?.readOnly && !inbound?.locking && !lockTaken && !pinLock}
              copied={copied}
              willAwaitStock={Boolean(orderStockPreview?.willAwaitStock)}
              confirmAwaitsStock={confirmAwaitsStockNow}
              emptyOrder={(order.lines ?? []).length === 0}
              undefinedKit={Boolean(order.hasUndefinedKit)}
              zoneMissing={zoneMissing}
              addressUnsaved={addressUnsaved}
              outOfZone={outOfZoneCarrier}
              onChangeCarrier={carrierEditable ? openCarrierMenu : undefined}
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
              onEdit={() => openEdit(false)}
              onCopyPhone={copyPhone}
              attemptCount={order.attemptCount}
              maxAttempts={order.maxAttempts ?? 5}
              onCompleteAddress={focusAddressSearch}
              pendingOutcome={pendingOutcome}
              outcomeRules={
                confSettingsQ.data?.callOutcomeRules ?? confSettingsQ.data?.callOutcomeDefaults ?? []
              }
            />
            )}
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
                  busy || !active || (order.lines ?? []).length === 0 || Boolean(order.hasUndefinedKit) || zoneMissing || addressUnsaved || Boolean(outOfZoneCarrier) || Boolean(parcelBlock) || parcelChecking
                }
                aria-busy={parcelChecking || undefined}
                title={parcelBlock ?? undefined}
                onClick={() => void onOutcome('confirmed')}
                className={cn(
                  'inline-flex h-12 min-w-0 items-center justify-center gap-1 rounded-lg px-1 text-body-md disabled:opacity-50',
                  parcelChecking && 'skeleton-pulse',
                  (order.lines ?? []).length === 0 || Boolean(order.hasUndefinedKit) || zoneMissing || addressUnsaved || outOfZoneCarrier || parcelBlock || parcelChecking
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
                busy={busy || orderTabForeign || Boolean(inbound?.readOnly) || Boolean(inbound?.locking) || searchCardPending || Boolean(lockTaken) || Boolean(pinLock)}
                active={active && !orderTabForeign && !inbound?.readOnly && !inbound?.locking && !searchCardPending && !lockTaken && !pinLock}
                copied={copied}
                willAwaitStock={Boolean(orderStockPreview?.willAwaitStock)}
                confirmAwaitsStock={confirmAwaitsStockNow}
                emptyOrder={(order.lines ?? []).length === 0}
                undefinedKit={Boolean(order.hasUndefinedKit)}
                zoneMissing={zoneMissing}
                addressUnsaved={addressUnsaved}
                outOfZone={outOfZoneCarrier}
                onChangeCarrier={
                  carrierEditable
                    ? () => {
                        setMobileSheet(false)
                        openCarrierMenu()
                      }
                    : undefined
                }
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
                onEdit={() => openEdit(false)}
                onCopyPhone={copyPhone}
                attemptCount={order.attemptCount}
                maxAttempts={order.maxAttempts ?? 5}
                onCompleteAddress={focusAddressSearch}
                pendingOutcome={pendingOutcome}
                outcomeRules={
                  confSettingsQ.data?.callOutcomeRules ?? confSettingsQ.data?.callOutcomeDefaults ?? []
                }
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
              <li><kbd className="font-mono">M</kbd> — {t('confirmationQueue.edit.title')}</li>
              <li><kbd className="font-mono">1</kbd>–<kbd className="font-mono">9</kbd> — {t('confirmationQueue.help.pickOutcome')}</li>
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
                onFeeChange={
                  orderTabForeign || inboundRef.current?.readOnly || (lockTakenRef.current || pinLockRef.current) ? undefined : (fee) => void changeFee(fee)
                }
                feeBadge={
                  order.source !== 'manual' || order.shippingFeeEdited ? (
                    <span className="inline-flex items-center gap-1">
                      {order.source !== 'manual' ? (
                        <span className="inline-flex items-center rounded-md bg-fill px-1.5 py-0.5 text-body-xs text-content-secondary">
                          {integrationLabel(order.source ?? '', t)}
                        </span>
                      ) : null}
                      {order.shippingFeeEdited ? (
                        <span className="inline-flex items-center rounded-md bg-fill px-1.5 py-0.5 text-body-xs text-content-secondary">
                          {t('confirmationQueue.delivery.badgeEdited')}
                        </span>
                      ) : null}
                    </span>
                  ) : null
                }
                busy={busy}
              />
            ) : null}
            {order && feeWaiveOpen ? (
              <ShippingFeeWaiveChips
                disabled={busy}
                onPick={(reason) => {
                  void patchCurrent({ shippingFeeWaiveReason: reason }).then(() => setFeeWaiveOpen(false))
                }}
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
                {endSummary.waiting != null ? (
                  <div className="flex items-start gap-2 pt-3 text-body-md text-content-secondary">
                    <ListOrdered className="mt-0.5 size-4 shrink-0" />
                    <p className={dt.nums}>
                      {t('confirmationQueue.endSummary.remaining', { count: endSummary.waiting })}
                    </p>
                  </div>
                ) : null}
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
  waiting: number | undefined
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
      <p className={cn('mt-1 text-body-md', dt.secondary, waiting != null && dt.nums)}>
        {waiting == null
          ? t('confirmationQueue.idle.nextAvailable')
          : t('confirmationQueue.session.waiting', { count: waiting })}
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
  waiting: number | undefined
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
        {waiting == null ? (
          <p className={desc}>{t('confirmationQueue.idle.nextAvailable')}</p>
        ) : held && releaseMin != null && held.orderCount > 0 ? (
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

