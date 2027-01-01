import { apiFetch as baseApiFetch, ApiError } from '@/lib/api'
import { isUnreachableStatus } from '@/lib/api-reachability'
import { getApiFetchBase } from '@/lib/api-base'
import {
  effectiveConfirmationStatus,
  listConfirmationQueueItems,
  newOfflineMutationId,
  writeConfirmationQueueForScope,
  type ConfirmationQueueItem,
  type ConfirmationQueueStatus,
  type OfflineQueueScope,
} from '@/lib/offline-queues'
import type { MessageKey } from '@/lib/i18n'

const CONFIRMATION_TRIES = 3

function confirmationBackoffMs(attempt: number) {
  return attempt === 1 ? 600 : 1_800
}

function isTransientConfirmationError(err: unknown) {
  if (err instanceof ApiError) return isUnreachableStatus(err.status)
  const msg = err instanceof Error ? err.message : String(err ?? '')
  return /Failed to fetch|NETWORK|ECONNREFUSED|AbortError|timeout|délai/i.test(msg)
}

/** Call-screen requests: retry a restart blip (backoff, 3 tries) instead of surfacing the error. */
async function apiFetch<T>(
  path: string,
  options?: Parameters<typeof baseApiFetch>[1],
): Promise<T> {
  let last: unknown
  for (let tryNo = 1; tryNo <= CONFIRMATION_TRIES; tryNo++) {
    try {
      return await baseApiFetch<T>(path, { ...options, skipCircuit: true })
    } catch (err) {
      last = err
      if (tryNo === CONFIRMATION_TRIES || !isTransientConfirmationError(err)) throw err
      await new Promise((resolve) => setTimeout(resolve, confirmationBackoffMs(tryNo)))
    }
  }
  throw last
}

export type ConfirmationPrefs = {
  q?: string
  connectionId?: string
  source?: string
  /** Focus file : rappels / SLA / nouvelles (appliqué au claim). */
  priority?: 'all' | 'callbacks' | 'sla' | 'new'
  governorate?: string
  product?: string
  amountMin?: number
  amountMax?: number
  attemptsMax?: number
  createdFrom?: string
  createdTo?: string
}

export type CallOutcome =
  | 'confirmed'
  | 'recall'
  | 'hesitant'
  | 'no_answer'
  | 'busy'
  | 'phone_off'
  | 'rejected'
  | 'do_not_call'
  | 'cancelled'
  | 'price_refuse'
  | 'delivery_refuse'
  | 'fake_number'
  | 'wrong_number'
  | 'duplicate'
  | 'product_unavailable'
  | 'out_of_zone'
  | 'test_order'
  | 'disqualified'
  | 'other'
  | 'postpone'

export type RecallPreset =
  | '15m'
  | '30m'
  | '1h'
  | '2h'
  | 'tonight_18'
  | 'tomorrow_morning'
  | 'tomorrow_afternoon'
  | 'tomorrow_10'
  | 'custom'

/** Sous-statut du menu Confirmée (réf. TikTak). */
export type ConfirmStatusTarget = 'CONFIRMED' | 'AWAITING_STOCK' | 'POSTPONED'

export type AgentTier = 'A' | 'B' | 'C' | 'N'

export type AgentCriterionKey = 'delivery_rate' | 'confirmation_rate' | 'callbacks' | 'speed'

export type AgentPrioritySettings = {
  enabled: boolean
  windowDays: 7 | 30
  minHandled: number
  criteria: Array<{ key: AgentCriterionKey; enabled: boolean }>
  highValueEnabled: boolean
  highValueMinTnd: number
  freshEnabled: boolean
  freshMinutes: number
  channelsEnabled: boolean
  channelIds: string[]
  fallbackSeconds: number
  fairnessMinSharePct: number
}

export const DEFAULT_AGENT_PRIORITY_SETTINGS: AgentPrioritySettings = {
  enabled: false,
  windowDays: 30,
  minHandled: 30,
  criteria: [
    { key: 'delivery_rate', enabled: true },
    { key: 'confirmation_rate', enabled: true },
    { key: 'callbacks', enabled: true },
    { key: 'speed', enabled: false },
  ],
  highValueEnabled: true,
  highValueMinTnd: 500,
  freshEnabled: false,
  freshMinutes: 60,
  channelsEnabled: false,
  channelIds: [],
  fallbackSeconds: 30,
  fairnessMinSharePct: 20,
}

export type AgentScoreRow = {
  userId: string
  tier: AgentTier
  pinnedTier: AgentTier | null
  effectiveTier: AgentTier
  score: number | null
  confirmRate: number | null
  deliveryRate: number | null
  handled: number
  ranked: boolean
  trend: number | null
  windowDays: number
  computedAt: string
}

export function fetchAgentScores(token: string) {
  return apiFetch<{ scores: AgentScoreRow[]; computedAt: string | null }>(
    '/confirmation/agent-scores',
    { token },
  )
}

export function recomputeAgentScores(token: string) {
  return apiFetch<{ scores: AgentScoreRow[]; computedAt: string | null }>(
    '/confirmation/agent-scores/recompute',
    { method: 'POST', token },
  )
}

export function pinAgentTier(token: string, userId: string, tier: 'A' | 'B' | 'C' | null) {
  return apiFetch<AgentScoreRow>(`/confirmation/agent-scores/${userId}/pin`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ tier }),
  })
}

export type PriorityWeights = {
  callback: number
  sla: number
  amount: number
  attempts: number
  freshness: number
  store: number
  manual: number
}

export type WeekdayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'

export type ExceptionOpening = {
  date: string
  start?: string
  end?: string
}

export type TenantConfirmationSettings = {
  workdayStart: string
  workdayEnd: string
  timezone: string
  workDays?: WeekdayKey[]
  closedDates?: string[]
  exceptionOpenings?: ExceptionOpening[]
  dispatchMode: 'SHARED_POOL' | 'RULES'
  callbackStickiness: boolean
  inactiveFallback?: 'ANY_ONLINE' | 'SAME_TEAM' | 'WAIT'
  inactiveAfterMinutes?: number
  maxPerHour: number | null
  /** @deprecated unused by claim */
  priorityWeights: PriorityWeights
  storePriority: Record<string, number>
  slaHours: number
  /** Effective Late SLA hours per order status (lifecycle defaults + overrides). */
  statusSlaHours?: Record<string, number>
  prioritizeEnabled: boolean
  callbackLatenessCapHours: number
  allowAgentFilters: boolean
  /** Ordre classable des critères (défaut = ordre recommandé). */
  priorityOrder?: PriorityOrderItem[]
  callOutcomeRules?: CallOutcomeRule[]
  /** Défauts usine (badge « Personnalisé », réinitialisation) — fournis par le serveur. */
  callOutcomeDefaults?: CallOutcomeRule[]
  /** Shared no-contact follow-up plan (v2 envelope in callOutcomeRules JSON). */
  relancePlan?: import('./relance-plan').RelancePlan
  queueOrder?: 'recent' | 'oldest' | 'priority'
  reassignAfterNoAnswer?: boolean
  callRecordingEnabled?: boolean
  assignmentMode?: 'SHARED_POOL' | 'PUSH'
  assignmentSplit?: 'round_robin' | 'weighted' | 'confirm_rate'
  assignmentWeights?: Record<string, number>
  assignmentRouting?: Array<{ kind: 'product' | 'store' | 'governorate' | 'city'; value: string; teamId: string }>
  assignmentMaxOpen?: number
  assignmentShowPool?: boolean
  assignmentOfflineMin?: number
  agentPriority?: AgentPrioritySettings
}

export function fetchAssignmentSupervision(token: string) {
  return apiFetch<Array<{ userId: string; name: string; openCount: number }>>(
    '/confirmation/assignment/supervision',
    { token },
  )
}

export type CallOutcomeRule = {
  outcome: string
  label: string
  targetStageId: string | null
  targetStatus: string | null
  retryable: boolean
  maxAttempts: number
  delayMinutes: number
  failureStageId: string | null
  failureStatus: string | null
  countsAsNoContact: boolean
  requiresReason: boolean
  /** Optional FLAT style key for custom outcomes (`OUTCOME_STYLE` / picker). */
  styleKey?: string | null
  /** false = hidden from the agent picker. Missing uses {@link defaultOutcomeEnabled}. */
  enabled?: boolean
}

export type PriorityCriterionKey =
  | 'callbacks'
  | 'new_orders'
  | 'sla_waiting'
  | 'retries'
  | 'amount'
  | 'store'

export type PriorityOrderItem = {
  key: PriorityCriterionKey
  enabled: boolean
  params?: { slaHours?: number; lateCapHours?: number }
}

export type ConfirmationSessionState = {
  state: 'NO_SESSION' | 'ACTIVE' | 'PAUSED' | 'ENDED'
  session: {
    id: string
    startedAt: string
    pausedAt: string | null
    pausedMs: number
    processedCount: number
    confirmedCount: number
  } | null
  /** false = hors horaires d’appel (pas de démarrage / pas de next). */
  callHoursOpen?: boolean
  /** Prochaine ouverture quand callHoursOpen === false (null = aucune sous 14 j). */
  callHoursNextOpenAt?: string | null
  agent: { id: string; name: string }
  prefs: ConfirmationPrefs
  stats: {
    /** Omitted for membershipRole AGENT (queue size must stay hidden). */
    waiting?: number
    /** Tentatives agent aujourd’hui (tous outcomes). */
    processedToday: number
    /** Confirmées aujourd’hui (⊆ processedToday). */
    confirmedToday: number
    /** Tentatives session active. */
    processedInSession: number
    /** Confirmées session (⊆ processedInSession). */
    confirmedInSession: number
    hasConnectedStore: boolean
    nextCallbackAt: string | null
    nextCallbackRef?: string | null
    callbacksOverdue?: number
    callbacksDueNextHour?: number
  }
  currentOrderId: string | null
}

export type ConfirmationNavBadge = {
  dueNow: number
  scheduledLater: number
  blocked: number
  nextCallbackAt: string | null
  nextCallbackRef: string | null
}

export type ScheduledCallbackItem = {
  id: string
  externalNumber: string | null
  customerName: string
  phone: string
  callbackAt: string
  attemptCount: number
  total: number
  currency: string
  status: string
  overdue: boolean
  scheduledByUserId: string | null
  scheduledByName: string | null
}

export type ConfirmationAttemptRow = {
  id: string
  outcome: string
  reason: string | null
  contactMade?: boolean
  callbackAt: string | null
  createdAt: string
  agentUserId?: string
  agentName?: string | null
  nextStatus?: string | null
}

export type ConfirmationOrderCard = {
  id: string
  externalNumber: string | null
  status: string
  source: string
  isLead?: boolean
  leadCampaign?: string | null
  connection: { id: string; name: string; provider: string; externalAccountId: string } | null
  boutique: { id: string; name: string; logo: string | null; confirmationScript?: string | null } | null
  createdAt: string
  /** Optimistic concurrency token (Order.updatedAt). */
  updatedAt: string
  /** Tentatives sans réponse (Ne répond pas / Occupé / Tél. éteint). */
  attemptCount: number
  recallCount?: number
  maxAttempts?: number
  /** Shared follow-up plan for agent next-step hints (from tenant settings). */
  relancePlan?: import('./relance-plan').RelancePlan
  maxRecalls?: number
  needsReviewAt?: string | null
  callbackAt: string | null
  /** « Confirmer · livrer plus tard »: delivery day (YYYY-MM-DD). */
  deliveryNotBefore?: string | null
  /** « Rappel avant envoi » card (confirmed, scheduled): outcomes OK / Décaler / Annuler. */
  recallTask?: boolean
  /** Dernière modification reçue depuis la boutique connectée. */
  externalChangedAt?: string | null
  attempts?: ConfirmationAttemptRow[]
  slaBreach: boolean
  customerName: string
  phone: string
  phoneE164: string
  phone2?: string | null
  phone2E164?: string | null
  shippingAddress: string
  shippingGov: string | null
  shippingCity: string
  shippingLocality?: string | null
  shippingLandmark?: string | null
  shippingZip?: string | null
  /** Address as typed in the store (« Saisi par le client »). */
  customerAddressRaw?: string | null
  shippingNotes: string | null
  deliveryNote?: string | null
  internalNote?: string | null
  trackingNumber?: string | null
  carrier?: string | null
  carrierStatusRaw?: string | null
  packageOpen?: boolean | null
  promoCode: string | null
  currency: string
  isCod: boolean
  /** Channel's name for the discount (« QUANTITY DISCOUNT »…), display only. */
  discountLabel?: string | null
  /** Units of each product the order arrived with (productId → units): the upsell / cross-sell tag rule. */
  originalUnits?: Record<string, number>
  lines: Array<{
    title: string
    variantTitle: string | null
    quantity: number
    unitPrice: number
    imageUrl: string | null
    lineTotal: number
    /** Remise boutique de la ligne en % de sa valeur brute (suit la quantité) et son montant. */
    discountPct?: number
    discountAmount?: number
    variantId?: string | null
    productId?: string | null
    mappingStatus?: 'MAPPED' | 'UNMAPPED'
    /** Added by the agent in « + Ajouter »: same product as an original line = upsell, another product = cross_sell. */
    source?: 'upsell' | 'cross_sell'
    /** Shop variant sold as N units ("2 pièces"): quantity is already in physical units. */
    unitsPerItem?: number
    channelQuantity?: number
    isBundle?: boolean
    bundleComponents?: Array<{ variantId: string; qty: number; title?: string }>
  }>
  hasUndefinedKit?: boolean
  subtotal: number
  shippingFee: number
  /** The agent changed the delivery fee (badge « Modifié »); otherwise it is the channel's. */
  shippingFeeEdited?: boolean
  total: number
  relatedOrders?: Array<{
    id: string
    externalNumber: string | null
    status: string
    total: number
    currency: string
    createdAt: string
    source?: string
    isLead?: boolean
    leadCampaign?: string | null
    probableDuplicate?: boolean
    shippingAddress?: string | null
    shippingGov?: string | null
    shippingCity?: string | null
    shippingLocality?: string | null
    shippingLandmark?: string | null
    lines?: Array<{
      title: string
      variantTitle: string | null
      quantity: number
      unitPrice: number
    }>
    attempts?: Array<{
      id: string
      outcome: string
      reason: string | null
      callbackAt: string | null
      createdAt: string
    }>
  }>
  relatedCount?: number
  probableDuplicate?: boolean
  /** Autres commandes même téléphone créées dans les 48 h (alerte doublon). */
  phoneOrdersIn48h?: {
    count: number
    others: Array<{ id: string; externalNumber: string | null }>
  }
  history: {
    /** False while a lean card has not loaded the same-number history yet. */
    ready?: boolean
    count: number
    delivered?: number
    returned?: number
    refused?: number
    lastCallAt?: string | null
    returnRate: number
    highRisk: boolean
    items: Array<{
      id: string
      externalNumber: string | null
      status: string
      total: number
      currency: string
      createdAt: string
      actorName?: string | null
      carrierStatusRaw?: string | null
    }>
  }
}

/** Pourquoi /next n’a rien attribué — « empty » seulement si la file est réellement vide. */
export type ConfirmationEmptyReason = 'empty' | 'held' | 'outside_hours' | 'max_per_hour'

export type ConfirmationNextResponse = {
  empty: boolean
  order: ConfirmationOrderCard | null
  /** Server-reserved N+1 for this agent (preload while on current). */
  prefetch?: ConfirmationOrderCard | null
  reason?: ConfirmationEmptyReason
  /** outside_hours : prochaine ouverture. */
  nextOpenAt?: string | null
  /** max_per_hour : quand une place se libère. */
  retryAt?: string
  /** held / empty : commandes éligibles restantes. */
  waiting?: number
  /** held : autre agent qui tient encore un verrou CURRENT. */
  heldBy?: {
    agentName: string
    orderCount: number
    releasesAt: string
  } | null
}

export type OutcomeResponse = ConfirmationNextResponse & {
  undo?: { attemptId: string; expiresAt: string } | null
  stockShortages?: unknown
  nextOrderId?: string | null
  prefetchedOrderId?: string | null
  /** True when clientMutationId matched a prior durable attempt. */
  replayed?: boolean
}

export function fetchConfirmationNavBadge(token: string) {
  return apiFetch<ConfirmationNavBadge>('/confirmation/nav-badge', { token })
}

export function fetchConfirmationSession(token: string) {
  return apiFetch<ConfirmationSessionState>('/confirmation/session', { token })
}

export function startConfirmationSession(token: string) {
  return apiFetch<ConfirmationSessionState>('/confirmation/session/start', { method: 'POST', token })
}

export function pauseConfirmationSession(token: string, pauseReason?: string) {
  return apiFetch<ConfirmationSessionState>('/confirmation/session/pause', {
    method: 'POST',
    token,
    body: JSON.stringify({ pauseReason }),
  })
}

export function releaseConfirmationLocks(token: string) {
  return apiFetch<{ ok: boolean }>('/confirmation/release-locks', { method: 'POST', token })
}

/** sendBeacon on tab close — best-effort. */
/**
 * Release locks only when this is the last confirmation tab.
 * Other tabs reply "still-here" on BroadcastChannel so a refresh/close
 * of one tab does not steal the shared CURRENT lock.
 */
export function beaconReleaseLocks(token: string) {
  const base = getApiFetchBase().replace(/\/$/, '')
  const url = `${base}/confirmation/release-locks`
  const doRelease = () => {
    try {
      void fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: '{}',
        keepalive: true,
      })
    } catch {
      /* ignore */
    }
  }
  try {
    const ch = new BroadcastChannel('al-confirmation-tabs')
    let peerAlive = false
    const onMsg = (ev: MessageEvent) => {
      if (ev.data?.type === 'still-here') peerAlive = true
    }
    ch.addEventListener('message', onMsg)
    ch.postMessage({ type: 'closing' })
    window.setTimeout(() => {
      ch.removeEventListener('message', onMsg)
      ch.close()
      if (!peerAlive) doRelease()
    }, 120)
  } catch {
    doRelease()
  }
}

/** Keep a peer heartbeat so another tab's pagehide does not release locks. */
export function startConfirmationTabPresence(): () => void {
  try {
    const ch = new BroadcastChannel('al-confirmation-tabs')
    const onMsg = (ev: MessageEvent) => {
      if (ev.data?.type === 'closing' || ev.data?.type === 'ping') {
        ch.postMessage({ type: 'still-here' })
      }
    }
    ch.addEventListener('message', onMsg)
    ch.postMessage({ type: 'ping' })
    return () => {
      ch.removeEventListener('message', onMsg)
      ch.close()
    }
  } catch {
    return () => undefined
  }
}

export function fetchScheduledCallbacks(token: string) {
  return apiFetch<{
    overdue: number
    dueNextHour: number
    items: ScheduledCallbackItem[]
  }>('/confirmation/scheduled-callbacks', { token })
}

export function fetchMyCallbacks(token: string) {
  return apiFetch<{
    overdue: number
    dueNextHour: number
    items: ScheduledCallbackItem[]
  }>('/confirmation/my-callbacks', { token })
}

export type SupervisorBoardQuery = {
  from?: string
  to?: string
  boutiqueId?: string
  agentIds?: string[]
  teamId?: string
  status?: string
}

function supervisorQuery(q?: SupervisorBoardQuery) {
  const params = new URLSearchParams()
  if (q?.from) params.set('from', q.from)
  if (q?.to) params.set('to', q.to)
  if (q?.boutiqueId) params.set('boutiqueId', q.boutiqueId)
  if (q?.agentIds?.length) params.set('agentIds', q.agentIds.join(','))
  if (q?.teamId) params.set('teamId', q.teamId)
  if (q?.status) params.set('status', q.status)
  return params.toString()
}

export function fetchSupervisorBoard(token: string, q?: SupervisorBoardQuery) {
  const qs = supervisorQuery(q)
  return apiFetch<SupervisorBoard>(`/confirmation/supervisor/board${qs ? `?${qs}` : ''}`, { token })
}

export function fetchSupervisorAgent(token: string, userId: string, q?: SupervisorBoardQuery) {
  const qs = supervisorQuery(q)
  return apiFetch<SupervisorAgentDetail>(
    `/confirmation/supervisor/agents/${userId}${qs ? `?${qs}` : ''}`,
    { token },
  )
}

export type SupervisorAgentRow = {
  userId: string
  name: string
  role: string
  status: string
  pauseReason: string | null
  since: string | null
  currentOrder: {
    id: string
    externalNumber: string | null
    customerName: string
    lockedAt: string
    sinceMs: number
  } | null
  processedToday: number
  confirmedToday: number
  handled?: number
  confirmationRate: number | null
  ahtMs?: number | null
  avgHandleTimeMs: number | null
  callsPerHour: number
  ordersPerHour?: number
  pauseMsToday: number
  onlineMsToday?: number
  offlineMsToday?: number
  idleMsToday?: number
  agentTier?: AgentTier
  tierPinned?: boolean
  agentScore?: number | null
  deliveryRate?: number | null
  deliveredCount?: number
  upsellPoints?: number
  waivedOrderCount?: number
  waivedAmount?: number
  scoreTrend?: number | null
  scoreWindowDays?: number | null
}

export type SupervisorBoard = {
  agents: SupervisorAgentRow[]
  kpis?: {
    treated: number
    confirmed: number
    confirmationRate: number | null
    ahtMs: number | null
    ordersPerHour: number
    pending: number
    slaBreaches: number
    onlineMs: number
    pauseMs: number
    idleMs: number
    deltas: {
      treated: number | null
      confirmationRate: number | null
      ahtMs: number | null
      ordersPerHour: number | null
    }
  }
  queue: {
    pending: number
    awaitingStock: number
    callbacksDueNow: number
    callbacksNextHour: number
    slaBreaches: number
    needsReview?: number
    oldestPendingAgeMs: number | null
    etaMinutes: number | null
    onlineAgents: number
  }
  filters?: {
    agents: Array<{ userId: string; name: string }>
    teams: Array<{ id: string; name: string }>
  }
  alerts: Array<{
    type: string
    message: string
    messageCode?: string
    messageParams?: Record<string, string | number>
    agentUserId?: string
    orderId?: string
    lockedAt?: string
  }>
  at: string
}

export type SupervisorAgentDetail = {
  agent: SupervisorAgentRow
  outcomes: Record<string, number>
  timeline: Array<{
    kind: 'event' | 'gap'
    at: string
    orderId?: string
    orderRef?: string
    outcome?: string
    durationMs?: number
    idle?: boolean
    reason?: string
  }>
  orders: Array<{
    id: string
    externalNumber: string | null
    customerName: string
    status: string | null
    outcome: string
    at: string
  }>
}

/** SSE supervision — invalidates the board on presence / lock / queue events. */
export function openSupervisorStream(
  token: string,
  handlers: { onEvent: () => void; onError?: (err: unknown) => void },
  signal: AbortSignal,
): Promise<void> {
  const base = getApiFetchBase().replace(/\/$/, '')
  return (async () => {
    const res = await fetch(`${base}/confirmation/supervisor/stream`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'text/event-stream',
      },
      signal,
    })
    if (!res.ok || !res.body) throw new Error(`SSE ${res.status}`)
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buf = ''
    while (!signal.aborted) {
      const { done, value } = await reader.read()
      if (done) break
      buf += decoder.decode(value, { stream: true })
      const parts = buf.split('\n')
      buf = parts.pop() ?? ''
      for (const line of parts) {
        if (line.startsWith('data:')) handlers.onEvent()
      }
    }
  })().catch((err) => {
    if (signal.aborted) return
    handlers.onError?.(err)
    throw err
  })
}

export function supervisorReleaseLock(token: string, orderId: string) {
  return apiFetch<{ ok: boolean }>(`/confirmation/supervisor/release/${orderId}`, {
    method: 'POST',
    token,
  })
}

export function supervisorForcePresence(
  token: string,
  userId: string,
  status: 'PAUSE' | 'OFFLINE',
  pauseReason?: string,
) {
  return apiFetch('/confirmation/supervisor/force-presence', {
    method: 'POST',
    token,
    body: JSON.stringify({ userId, status, pauseReason }),
  })
}

export function resumeConfirmationSession(token: string) {
  return apiFetch<ConfirmationSessionState>('/confirmation/session/resume', { method: 'POST', token })
}

export function endConfirmationSession(token: string) {
  return apiFetch<ConfirmationSessionState>('/confirmation/session/end', { method: 'POST', token })
}

export type ConfirmationSearchHit = {
  id: string
  externalNumber: string | null
  customerName: string | null
  customerPhone: string
  status: string
  createdAt: string
  total: number
  currency: string
  history: { orders: number; delivered: number; refused: number }
}

export function searchConfirmationOrders(token: string, q: string, signal?: AbortSignal) {
  return apiFetch<{ items: ConfirmationSearchHit[] }>(`/confirmation/search?q=${encodeURIComponent(q)}`, { token, signal })
}

export function fetchConfirmationSearchCard(token: string, orderId: string) {
  return apiFetch<{ order: ConfirmationOrderCard; elapsedMs: number }>(
    `/confirmation/search/card?orderId=${encodeURIComponent(orderId)}`,
    { token },
  )
}

export function openConfirmationSearchOrder(token: string, orderId: string, parkedOrderId?: string | null) {
  return apiFetch<{
    order: ConfirmationOrderCard
    readOnly: boolean
    heldBy: string | null
    parked: boolean
    elapsedMs?: number
  }>('/confirmation/search/open', {
    method: 'POST',
    token,
    body: JSON.stringify({ orderId, ...(parkedOrderId ? { parkedOrderId } : {}) }),
  })
}

/** Call-screen stub from a search hit: known header fields, empty address / lines until the card arrives. */
export function confirmationCardFromSearchHit(hit: ConfirmationSearchHit): ConfirmationOrderCard {
  return {
    id: hit.id,
    externalNumber: hit.externalNumber,
    status: hit.status,
    source: 'manual',
    connection: null,
    boutique: null,
    createdAt: hit.createdAt,
    updatedAt: hit.createdAt,
    attemptCount: 0,
    callbackAt: null,
    slaBreach: false,
    customerName: hit.customerName || '',
    phone: hit.customerPhone,
    phoneE164: hit.customerPhone,
    shippingAddress: '',
    shippingGov: null,
    shippingCity: '',
    shippingNotes: null,
    promoCode: null,
    currency: hit.currency,
    isCod: true,
    lines: [],
    subtotal: hit.total,
    shippingFee: 0,
    total: hit.total,
    history: {
      ready: true,
      count: Math.max(0, hit.history.orders - 1),
      delivered: hit.history.delivered,
      refused: hit.history.refused,
      returnRate: 0,
      highRisk: false,
      items: [],
    },
  }
}

export function returnFromConfirmationSearch(token: string) {
  return apiFetch<ConfirmationNextResponse>('/confirmation/search/return', { method: 'POST', token, body: JSON.stringify({}) })
}

export function fetchConfirmationNext(token: string, orderId?: string | null) {
  const q = orderId?.trim() ? `?order=${encodeURIComponent(orderId.trim())}` : ''
  return apiFetch<ConfirmationNextResponse>(`/confirmation/next${q}`, { token })
}

export type ConfirmationBootResponse = {
  session: ConfirmationSessionState
  next: ConfirmationNextResponse | null
  elapsedMs: number
}

/** Session + first (or requested) card in one round trip. */
export function fetchConfirmationBoot(token: string, orderId?: string | null) {
  const q = orderId?.trim() ? `?order=${encodeURIComponent(orderId.trim())}` : ''
  return apiFetch<ConfirmationBootResponse>(`/confirmation/boot${q}`, { token })
}

/** The order after the current one (N+1), reserved and fully loaded: shown the instant the current one is done. */
export function fetchConfirmationPrefetch(token: string) {
  return apiFetch<{ order: ConfirmationOrderCard | null }>('/confirmation/prefetch', { token })
}

/** SSE file d’appels — Auth Bearer. Relance automatiquement via le caller. */
export function openConfirmationStream(
  token: string,
  handlers: {
    onAvailable: (payload: { reason?: string; orderId?: string }) => void
    onError?: (err: unknown) => void
  },
  signal: AbortSignal,
): Promise<void> {
  const base = getApiFetchBase().replace(/\/$/, '')
  return (async () => {
    const res = await fetch(`${base}/confirmation/stream`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'text/event-stream',
      },
      signal,
    })
    if (!res.ok || !res.body) {
      throw new Error(`SSE ${res.status}`)
    }
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buf = ''
    let eventName = 'message'
    while (!signal.aborted) {
      const { done, value } = await reader.read()
      if (done) break
      buf += decoder.decode(value, { stream: true })
      const parts = buf.split('\n')
      buf = parts.pop() ?? ''
      for (const line of parts) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim()
          continue
        }
        if (line.startsWith('data:') && eventName === 'order.available') {
          try {
            const data = JSON.parse(line.slice(5).trim()) as {
              reason?: string
              orderId?: string
            }
            handlers.onAvailable(data)
          } catch {
            /* ignore malformed */
          }
          eventName = 'message'
        }
        if (line === '') eventName = 'message'
      }
    }
  })().catch((err) => {
    if (signal.aborted) return
    handlers.onError?.(err)
    throw err
  })
}

export type ConfirmationHeartbeatLock = {
  orderId: string
  kind: string
  status: 'held' | 'renewed' | 'lost' | 'taken'
  takenBy?: string
  takenByName?: string
  takenAt?: string
}

export function confirmationHeartbeat(token: string, orderId?: string | null) {
  return apiFetch<{
    ok: boolean
    renewed: number
    dropped?: boolean
    locks?: ConfirmationHeartbeatLock[]
    current?: ConfirmationHeartbeatLock | null
  }>('/confirmation/heartbeat', {
    method: 'POST',
    token,
    body: JSON.stringify(orderId ? { orderId } : {}),
  })
}

export type ConfirmationPulse = {
  ok: boolean
  renewed: number
  dropped?: boolean
  locks?: ConfirmationHeartbeatLock[]
  current?: ConfirmationHeartbeatLock | null
  stats: ConfirmationSessionState['stats']
  navBadge: ConfirmationNavBadge
}

/** Heartbeat + stats + nav-badge in one request (call screen keep-alive). */
export function confirmationPulse(token: string, orderId?: string | null) {
  return apiFetch<ConfirmationPulse>('/confirmation/pulse', {
    method: 'POST',
    token,
    body: JSON.stringify(orderId ? { orderId } : {}),
  })
}

export function submitConfirmationOutcome(
  token: string,
  body: {
    outcome: CallOutcome
    reason?: string
    recallPreset?: RecallPreset
    callbackAt?: string
    confirmStatus?: ConfirmStatusTarget
    deliverySchedule?: DeliverySchedule
    orderIds?: string[]
    /** Faster promote path — server still returns next order cards. */
    skipNext?: boolean
    clientMutationId?: string
    expectedUpdatedAt?: string
  },
) {
  return apiFetch<OutcomeResponse>('/confirmation/outcome', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function cancelSiblingDuplicate(token: string, orderId: string) {
  return apiFetch<{
    relatedOrders: NonNullable<ConfirmationOrderCard['relatedOrders']>
    relatedCount: number
  }>(`/confirmation/siblings/${encodeURIComponent(orderId)}/cancel-duplicate`, {
    method: 'POST',
    token,
    body: JSON.stringify({}),
  })
}

export type PendingOutcomeItem = {
  id: string
  clientMutationId: string
  orderId: string
  sessionId?: string
  tenantId?: string
  userId?: string
  body: {
    outcome: CallOutcome
    reason?: string
    recallPreset?: RecallPreset
    callbackAt?: string
    confirmStatus?: ConfirmStatusTarget
    deliverySchedule?: DeliverySchedule
    orderIds?: string[]
    skipNext: true
    clientMutationId: string
    expectedUpdatedAt?: string
  }
  savedAt: string
  /** « #1063 », shown in the sync list. */
  orderRef?: string
  /** `failed`: server 4xx; `expired`: past TTL — not sent on flush. */
  status?: ConfirmationQueueStatus
  lastError?: string
  retryCount?: number
}

function pendingFromStored(item: ConfirmationQueueItem): PendingOutcomeItem {
  return {
    id: item.id,
    clientMutationId: item.clientMutationId,
    orderId: item.orderId,
    sessionId: item.sessionId,
    tenantId: item.tenantId,
    userId: item.userId,
    body: item.body as PendingOutcomeItem['body'],
    savedAt: new Date(item.savedAt).toISOString(),
    orderRef: item.orderRef,
    status: effectiveConfirmationStatus(item),
    lastError: item.lastError,
    retryCount: item.retryCount,
  }
}

function pendingToStored(item: PendingOutcomeItem, scope: OfflineQueueScope): ConfirmationQueueItem {
  const savedAt = Date.parse(item.savedAt)
  return {
    id: item.id,
    tenantId: scope.tenantId,
    userId: scope.userId,
    savedAt: Number.isFinite(savedAt) ? savedAt : Date.now(),
    clientMutationId: item.clientMutationId,
    sessionId: item.sessionId ?? '',
    orderId: item.orderId,
    expectedUpdatedAt: item.body.expectedUpdatedAt,
    body: item.body,
    orderRef: item.orderRef,
    status: item.status,
    lastError: item.lastError,
    retryCount: item.retryCount,
  }
}

export async function readPendingOutcomes(scope: OfflineQueueScope | null): Promise<PendingOutcomeItem[]> {
  if (!scope) return []
  const items = await listConfirmationQueueItems(scope)
  return items.map(pendingFromStored)
}

export async function writePendingOutcomes(scope: OfflineQueueScope, items: PendingOutcomeItem[]): Promise<void> {
  await writeConfirmationQueueForScope(scope, items.map((i) => pendingToStored(i, scope)))
}

export function newOutcomeMutationId() {
  return newOfflineMutationId()
}

export type DeliverySchedule = { date: string; recallBeforeShip: boolean; note?: string }

export type RecallOutcome = 'ship_ok' | 'reschedule' | 'cancel'

/** « Rappel avant envoi » outcome, then the next card (same shape as skip). */
export function submitRecallOutcome(
  token: string,
  body: { outcome: RecallOutcome; date?: string; reason?: string; orderId?: string },
) {
  return apiFetch<ConfirmationNextResponse>('/confirmation/recall-outcome', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function undoConfirmationAttempt(token: string, attemptId: string) {
  return apiFetch<{ empty: boolean; order: ConfirmationOrderCard }>('/confirmation/undo/' + attemptId, {
    method: 'POST',
    token,
  })
}

export function fetchConfirmationSettings(token: string) {
  return apiFetch<TenantConfirmationSettings>('/confirmation/settings', { token })
}

export function patchConfirmationSettings(token: string, body: Partial<TenantConfirmationSettings>) {
  return apiFetch<TenantConfirmationSettings>('/confirmation/settings', {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function fetchUnreachableOrders(token: string) {
  return apiFetch<{
    items: Array<{
      id: string
      externalNumber: string | null
      customerName: string
      phone: string
      attemptCount: number
      unreachableAt: string | null
      status: string
      total: number
      currency: string
    }>
  }>('/confirmation/unreachable', { token })
}

export function fetchOrderConfirmationAttempts(token: string, orderId: string) {
  return apiFetch<{
    attemptCount: number
    callbackAt: string | null
    attempts: ConfirmationAttemptRow[]
  }>(`/confirmation/orders/${orderId}/attempts`, { token })
}

export function saveConfirmationPrefs(token: string, prefs: ConfirmationPrefs) {
  return apiFetch<ConfirmationSessionState>('/confirmation/prefs', {
    method: 'PATCH',
    token,
    body: JSON.stringify(prefs),
  })
}

export function patchConfirmationOrder(
  token: string,
  id: string,
  body: Record<string, unknown>,
) {
  return apiFetch<{ empty: boolean; order: ConfirmationOrderCard; courierNoteSync?: 'sent' | 'not_sent' | null }>(
    '/confirmation/order/' + id,
    {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

/** Tracking Analytics : agent a ouvert « Proposer une offre ». */
export function markUpsellOfferProposed(token: string, orderId: string) {
  return apiFetch<{ ok: boolean; proposedAt: string }>(
    `/confirmation/order/${orderId}/upsell-offer-proposed`,
    { method: 'POST', token },
  )
}

export function whatsappUrl(phoneE164: string, text?: string): string {
  const digits = phoneE164.replace(/\D/g, '')
  const withCc = digits.startsWith('216') ? digits : `216${digits.replace(/^0+/, '')}`
  const base = `https://wa.me/${withCc}`
  if (!text?.trim()) return base
  return `${base}?text=${encodeURIComponent(text.trim())}`
}

export const OUTCOME_LABEL_KEYS: Partial<Record<string, MessageKey>> = {
  confirmed: 'confirmationQueue.outcome.confirmed',
  recall: 'confirmationQueue.outcome.recall',
  postpone: 'confirmationQueue.outcome.recall',
  hesitant: 'confirmationQueue.outcome.hesitant',
  no_answer: 'confirmationQueue.outcome.noAnswer',
  busy: 'confirmationQueue.outcome.busy',
  phone_off: 'confirmationQueue.outcome.phoneOff',
  cancelled: 'confirmationQueue.outcome.cancelled',
  price_refuse: 'confirmationQueue.outcome.priceRefuse',
  delivery_refuse: 'confirmationQueue.outcome.deliveryRefuse',
  fake_number: 'confirmationQueue.outcome.fakeNumber',
  wrong_number: 'confirmationQueue.outcome.fakeNumber',
  duplicate: 'confirmationQueue.outcome.duplicate',
  product_unavailable: 'confirmationQueue.outcome.productUnavailable',
  out_of_zone: 'confirmationQueue.outcome.outOfZone',
  test_order: 'confirmationQueue.outcome.testOrder',
  rejected: 'confirmationQueue.outcome.rejected',
  do_not_call: 'confirmationQueue.outcome.doNotCall',
  disqualified: 'confirmationQueue.outcome.disqualified',
  other: 'confirmationQueue.outcome.other',
}

/** Lowercase / snake_case so API enums never leak into the UI. */
export function normalizeConfirmationOutcome(outcome: string): string {
  return outcome.trim().toLowerCase().replace(/-/g, '_')
}

export function confirmationOutcomeMessageKey(outcome: string): MessageKey | undefined {
  const normalized = normalizeConfirmationOutcome(outcome)
  return OUTCOME_LABEL_KEYS[normalized] ?? OUTCOME_LABEL_KEYS[outcome]
}

export function confirmationOutcomeLabel(
  outcome: string,
  t: (key: MessageKey) => string,
): string {
  const key = confirmationOutcomeMessageKey(outcome)
  if (key) return t(key)
  return normalizeConfirmationOutcome(outcome).replace(/_/g, ' ')
}
