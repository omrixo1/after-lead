import { DEFAULT_AGENT_PRIORITY_SETTINGS } from './agent-priority'

export type ConfirmationPrefs = {
  /** @deprecated tenant setting prioritizeEnabled */
  prioritize?: boolean
  q?: string
  /** Filtre marque (global switcher or agent filter). */
  boutiqueId?: string
  /** Server-computed store scope (never read from the client): the switcher store ∩ the member's allowed stores. */
  boutiqueIds?: string[]
  connectionId?: string
  source?: string
  /** @deprecated cherry-pick retiré (sauf boutique si allowAgentFilters) */
  priority?: 'all' | 'callbacks' | 'sla' | 'new'
  governorate?: string
  product?: string
  amountMin?: number
  amountMax?: number
  attemptsMax?: number
  createdFrom?: string
  createdTo?: string
}

/** Sous-statut du menu « Confirmée » (réf. TikTak). */
export type ConfirmStatusTarget = 'CONFIRMED' | 'AWAITING_STOCK' | 'POSTPONED'

export const CONFIRM_STATUS_TARGETS: ConfirmStatusTarget[] = [
  'CONFIRMED',
  'AWAITING_STOCK',
  'POSTPONED',
]

/** Outcomes file d’appels (chaque crée un ConfirmationAttempt). */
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
  /** @deprecated map → no_answer */
  | 'postpone'

export type RecallPreset =
  | '15m'
  | '30m'
  | '1h'
  | '2h'
  | 'tonight_18'
  | 'tomorrow_morning'
  | 'tomorrow_afternoon'
  /** @deprecated → tomorrow_morning */
  | 'tomorrow_10'
  | 'custom'

export type DispatchMode = 'SHARED_POOL' | 'RULES'

/** @deprecated Conservé pour lecture legacy JSON. */
export type PriorityWeights = {
  callback: number
  sla: number
  amount: number
  attempts: number
  freshness: number
  store: number
  manual: number
}

/** Critères classables (ordre des appels). */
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

export const TIEBREAKER_KEYS: PriorityCriterionKey[] = ['amount', 'store']
export const MATCHER_KEYS: PriorityCriterionKey[] = [
  'callbacks',
  'new_orders',
  'sla_waiting',
  'retries',
]

export const DEFAULT_PRIORITY_ORDER: PriorityOrderItem[] = [
  { key: 'callbacks', enabled: true, params: { lateCapHours: 2 } },
  { key: 'new_orders', enabled: true },
  { key: 'sla_waiting', enabled: true, params: { slaHours: 24 } },
  { key: 'retries', enabled: true },
  { key: 'amount', enabled: true },
  { key: 'store', enabled: true },
]

export function normalizePriorityOrder(raw: unknown): PriorityOrderItem[] {
  const defaults = new Map(
    DEFAULT_PRIORITY_ORDER.map((d) => [d.key, { ...d, params: { ...d.params } }]),
  )
  const merged = new Map<PriorityCriterionKey, PriorityOrderItem>()
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue
      const key = (item as PriorityOrderItem).key
      const def = defaults.get(key)
      if (!def) continue
      merged.set(key, {
        key,
        enabled: (item as PriorityOrderItem).enabled !== false,
        params: { ...def.params, ...(item as PriorityOrderItem).params },
      })
    }
  }
  const ordered: PriorityOrderItem[] = []
  const seen = new Set<PriorityCriterionKey>()
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const key = (item as PriorityOrderItem)?.key as PriorityCriterionKey | undefined
      if (!key || seen.has(key) || !defaults.has(key)) continue
      ordered.push(merged.get(key) ?? { ...defaults.get(key)! })
      seen.add(key)
    }
  }
  for (const def of DEFAULT_PRIORITY_ORDER) {
    if (seen.has(def.key)) continue
    ordered.push(merged.get(def.key) ?? { ...def, params: { ...def.params } })
  }
  return ordered
}

/** Params effectifs (SLA / plafond rappel) depuis priorityOrder + champs legacy. */
export function resolvePriorityParams(
  settings: Pick<
    TenantConfirmationSettingsDto,
    'priorityOrder' | 'slaHours' | 'callbackLatenessCapHours'
  >,
): { slaHours: number; lateCapHours: number; order: PriorityOrderItem[] } {
  const order = normalizePriorityOrder(settings.priorityOrder)
  const slaItem = order.find((i) => i.key === 'sla_waiting')
  const cbItem = order.find((i) => i.key === 'callbacks')
  const slaHours = Math.max(
    1,
    Math.round(Number(slaItem?.params?.slaHours ?? settings.slaHours) || 24),
  )
  const lateCapHours = Math.max(
    0,
    Number(cbItem?.params?.lateCapHours ?? settings.callbackLatenessCapHours) || 0,
  )
  return { slaHours, lateCapHours, order }
}

export function enabledMatchers(order: PriorityOrderItem[]): PriorityOrderItem[] {
  return order.filter((i) => i.enabled && MATCHER_KEYS.includes(i.key))
}

export type WeekdayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'

export const ALL_WEEKDAY_KEYS: WeekdayKey[] = [
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
  'sun',
]

/** Ouverture exceptionnelle (OWNER/ADMIN) — date locale tenant YYYY-MM-DD. */
export type ExceptionOpening = {
  date: string
  /** HH:mm optionnel — sinon workdayStart/End. */
  start?: string
  end?: string
}

export type TenantConfirmationSettingsDto = {
  workdayStart: string
  workdayEnd: string
  timezone: string
  /** Jours d’appel (défaut : toute la semaine). */
  workDays: WeekdayKey[]
  /** Dates fermées YYYY-MM-DD (fuseau tenant). */
  closedDates: string[]
  /** Ouvertures exceptionnelles (prioritaires sur fermeture / jour off). */
  exceptionOpenings: ExceptionOpening[]
  dispatchMode: DispatchMode
  callbackStickiness: boolean
  /** Dispatch rule target with nobody active: any online agent, the target's team only, or wait. */
  inactiveFallback: InactiveFallback
  /** Minutes without queue activity before an agent counts as inactive (also releases held callbacks). */
  inactiveAfterMinutes: number
  maxPerHour: number | null
  /** @deprecated unused by claim — kept for API compat */
  priorityWeights: PriorityWeights
  storePriority: Record<string, number>
  slaHours: number
  /**
   * Effective Late SLA hours per status (lifecycle defaults + tenant overrides).
   * Used by Home “Late (SLA)” and order.sla_breached.
   */
  statusSlaHours: Record<string, number>
  prioritizeEnabled: boolean
  callbackLatenessCapHours: number
  allowAgentFilters: boolean
  priorityOrder: PriorityOrderItem[]
  callOutcomeRules?: import('./call-outcome-rules').CallOutcomeRule[]
  /** Défauts usine des résultats d’appel (badge « Personnalisé », réinitialisation). Lecture seule. */
  callOutcomeDefaults?: import('./call-outcome-rules').CallOutcomeRule[]
  /**
   * Shared no-contact follow-up plan (stored inside callOutcomeRules JSON as v2 envelope —
   * no extra Prisma column).
   */
  relancePlan?: import('./relance-plan').RelancePlan
  queueOrder?: 'recent' | 'oldest' | 'priority'
  reassignAfterNoAnswer?: boolean
  callRecordingEnabled?: boolean
  assignmentMode?: 'SHARED_POOL' | 'PUSH'
  assignmentSplit?: 'round_robin' | 'weighted' | 'confirm_rate'
  assignmentWeights?: Record<string, number>
  assignmentRouting?: import('./assignment').RoutingRule[]
  assignmentMaxOpen?: number
  assignmentShowPool?: boolean
  assignmentOfflineMin?: number
  /** Priorisation des agents (score, tiers A/B/C, règles de priorité). */
  agentPriority?: import('./agent-priority').AgentPrioritySettings
}

/** Outcomes sans contact client — seuls à compter dans attemptCount. */
export const NO_CONTACT_OUTCOMES: ReadonlySet<CallOutcome> = new Set([
  'no_answer',
  'busy',
  'phone_off',
  'rejected',
])

/** Outcomes avec contact — reports client (plafond maxRecalls). */
export const CLIENT_RECALL_OUTCOMES: ReadonlySet<CallOutcome> = new Set([
  'recall',
  'hesitant',
  'postpone',
])

export function isNoContactOutcome(outcome: CallOutcome): boolean {
  return NO_CONTACT_OUTCOMES.has(outcome)
}

export function isClientRecallOutcome(outcome: CallOutcome): boolean {
  return CLIENT_RECALL_OUTCOMES.has(outcome)
}

/** Titre produit affiché — jamais « Default Title » Shopify. */
export function displayProductTitle(
  title: string | null | undefined,
  variantTitle?: string | null,
): string {
  const cleanVariant = (variantTitle ?? '')
    .replace(/^(Default( Title)?|D[ée]faut)$/i, '')
    .trim()
  let base = (title ?? '').trim()
  base = base
    .replace(/\s*[—–-]\s*Default Title$/i, '')
    .replace(/^Default Title$/i, '')
    .trim()
  if (!base) return cleanVariant || 'Article'
  // « Produit — Produit » (the shop repeats the product name as its variant name): say it once.
  base = dedupeTitleParts(base)
  if (cleanVariant) {
    const b = base.toLowerCase()
    const v = cleanVariant.toLowerCase()
    // The variant name already carries the product name (« Special Ski Wax » for « Ski Wax »): the variant alone.
    if (v !== b && v.includes(b)) return dedupeTitleParts(cleanVariant)
    if (!b.includes(v)) return dedupeTitleParts(`${base} — ${cleanVariant}`)
  }
  return base
}

/** « A — A » → « A » (case-insensitive, consecutive parts split on a spaced dash). */
function dedupeTitleParts(title: string): string {
  const parts = title.split(/\s+[—–-]\s+/).map((p) => p.trim()).filter(Boolean)
  if (parts.length < 2) return title
  const kept = parts.filter((p, i) => i === 0 || p.toLowerCase() !== parts[i - 1]!.toLowerCase())
  return kept.length === parts.length ? title : kept.join(' — ')
}

export const DEFAULT_PRIORITY_WEIGHTS: PriorityWeights = {
  callback: 100,
  sla: 80,
  amount: 10,
  attempts: 20,
  freshness: 15,
  store: 5,
  manual: 200,
}

export const DEFAULT_CONFIRMATION_SETTINGS: TenantConfirmationSettingsDto = {
  workdayStart: '09:00',
  workdayEnd: '18:00',
  timezone: 'Africa/Tunis',
  workDays: [...ALL_WEEKDAY_KEYS],
  closedDates: [],
  exceptionOpenings: [],
  dispatchMode: 'SHARED_POOL',
  /** Soft prefer original agent when ONLINE+free; default OFF = pool libre. */
  callbackStickiness: false,
  inactiveFallback: 'ANY_ONLINE',
  inactiveAfterMinutes: 10,
  maxPerHour: null,
  priorityWeights: { ...DEFAULT_PRIORITY_WEIGHTS },
  storePriority: {},
  slaHours: 24,
  statusSlaHours: {},
  prioritizeEnabled: true,
  callbackLatenessCapHours: 2,
  allowAgentFilters: false,
  priorityOrder: DEFAULT_PRIORITY_ORDER.map((i) => ({ ...i, params: { ...i.params } })),
  agentPriority: {
    ...DEFAULT_AGENT_PRIORITY_SETTINGS,
    criteria: DEFAULT_AGENT_PRIORITY_SETTINGS.criteria.map((c) => ({ ...c })),
    channelIds: [],
  },
}

/** Lease CURRENT / SIBLING / PhoneLock (2 min — renewed by heartbeat while on screen). */
export const LOCK_TTL_MS = 2 * 60 * 1000
/** Lease PREFETCH (same window as CURRENT). */
export const PREFETCH_TTL_MS = 2 * 60 * 1000
/** Client heartbeat interval (extend CURRENT by LOCK_TTL_MS). */
export const HEARTBEAT_INTERVAL_MS = 60 * 1000
export const HEARTBEAT_EXTEND_MS = LOCK_TTL_MS
/** Server sweep for expired leases (opportunistic + cron). */
export const LOCK_EXPIRY_SWEEP_MS = 20 * 1000
export const INACTIVE_FALLBACKS = ['ANY_ONLINE', 'SAME_TEAM', 'WAIT'] as const
export type InactiveFallback = (typeof INACTIVE_FALLBACKS)[number]
export const INACTIVE_AFTER_MINUTES_MIN = 5
export const INACTIVE_AFTER_MINUTES_MAX = 240

export function normalizeInactiveFallback(value: unknown): InactiveFallback {
  return INACTIVE_FALLBACKS.includes(value as InactiveFallback) ? (value as InactiveFallback) : 'ANY_ONLINE'
}

export function normalizeInactiveAfterMinutes(value: unknown): number {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n)) return 10
  return Math.min(INACTIVE_AFTER_MINUTES_MAX, Math.max(INACTIVE_AFTER_MINUTES_MIN, n))
}
/** Minimum gap between two presence activity writes. */
export const PRESENCE_TOUCH_MS = 60 * 1000
/** @deprecated use settings.slaHours */
export const SLA_MS = 24 * 60 * 60 * 1000
export const CALLBACK_STICKY_WINDOW_MS = 15 * 60 * 1000
export const UNDO_WINDOW_MS = 3_000
export type PauseReason = 'lunch' | 'break' | 'other'

export const CANCEL_REASONS = [
  'client_cancelled',
  'duplicate',
  'fake_number',
  'wrong_number',
  'delivery_refuse',
  'product_unavailable',
  'prix',
  'out_of_zone',
  'test_order',
  'other',
] as const

/** Tier claim (1 = highest). Nombre variable selon critères activés. */
export type ClaimTier = number

export function slaMsFromHours(slaHours: number | null | undefined): number {
  const h = Math.max(1, Math.round(Number(slaHours) || 24))
  return h * 60 * 60 * 1000
}

export type ClaimCandidate = {
  status: string
  createdAt: Date
  callbackAt: Date | null
  attemptCount: number
  total?: number
  connectionId?: string | null
  letter?: string
  id?: string
}

function matchesCriterion(
  key: PriorityCriterionKey,
  order: ClaimCandidate,
  slaCut: Date,
  latenessCut: Date,
  now: Date,
): boolean {
  const cb = order.callbackAt
  switch (key) {
    case 'callbacks':
      return Boolean(cb && cb <= now && cb >= latenessCut)
    case 'new_orders':
      return order.attemptCount === 0 && !cb && order.status === 'PENDING'
    case 'sla_waiting':
      return (
        (order.status === 'PENDING' && order.createdAt < slaCut) ||
        Boolean(cb && cb < latenessCut)
      )
    case 'retries':
      return order.attemptCount > 0 && !(cb && cb <= now && cb >= latenessCut)
    default:
      return false
  }
}

/** Pure helper — mirror of SQL CASE in claimOneAtomic. */
export function computeClaimTier(
  order: ClaimCandidate,
  settings: Pick<
    TenantConfirmationSettingsDto,
    'slaHours' | 'callbackLatenessCapHours' | 'priorityOrder'
  >,
  now: Date = new Date(),
): ClaimTier {
  const { slaHours, lateCapHours, order: prio } = resolvePriorityParams(settings)
  const matchers = enabledMatchers(prio)
  if (!matchers.length) return 1
  const slaCut = new Date(now.getTime() - slaHours * 3600_000)
  const latenessCut = new Date(now.getTime() - lateCapHours * 3600_000)
  for (let i = 0; i < matchers.length; i++) {
    if (matchesCriterion(matchers[i].key, order, slaCut, latenessCut, now)) {
      return i + 1
    }
  }
  return matchers.length + 1
}

function withinTierKey(
  tier: number,
  matcherKey: PriorityCriterionKey | undefined,
  order: ClaimCandidate,
): number {
  if (!matcherKey) return order.createdAt.getTime()
  if (matcherKey === 'callbacks') return order.callbackAt?.getTime() ?? 0
  if (matcherKey === 'new_orders') return order.createdAt.getTime()
  if (matcherKey === 'sla_waiting') {
    return (order.callbackAt ?? order.createdAt).getTime()
  }
  // retries
  return order.attemptCount * 1e12 + order.createdAt.getTime()
}

function compareTieBreakers(
  a: ClaimCandidate,
  b: ClaimCandidate,
  order: PriorityOrderItem[],
  storePriority: Record<string, number>,
): number {
  for (const item of order) {
    if (!item.enabled || !TIEBREAKER_KEYS.includes(item.key)) continue
    if (item.key === 'amount') {
      const lnA = Math.log(1 + Math.max(Number(a.total) || 0, 0))
      const lnB = Math.log(1 + Math.max(Number(b.total) || 0, 0))
      if (lnA !== lnB) return lnB - lnA
    }
    if (item.key === 'store') {
      const sa = storePriority[a.connectionId ?? ''] ?? 0
      const sb = storePriority[b.connectionId ?? ''] ?? 0
      if (sa !== sb) return sb - sa
    }
  }
  return (a.letter ?? a.id ?? '').localeCompare(b.letter ?? b.id ?? '')
}

/**
 * Mirror of claimOneAtomic ORDER BY.
 * Les tie-breakers placés avant le 1er matcher s’appliquent en premier (ex. montant #1).
 */
export function sortClaimCandidates<T extends ClaimCandidate>(
  rows: T[],
  settings: Pick<
    TenantConfirmationSettingsDto,
    | 'prioritizeEnabled'
    | 'slaHours'
    | 'callbackLatenessCapHours'
    | 'priorityOrder'
    | 'storePriority'
  >,
  now: Date = new Date(),
): T[] {
  return [...rows].sort((a, b) => {
    if (!settings.prioritizeEnabled) {
      const ae = (a.callbackAt ?? a.createdAt).getTime()
      const be = (b.callbackAt ?? b.createdAt).getTime()
      if (ae !== be) return ae - be
      return (a.letter ?? a.id ?? '').localeCompare(b.letter ?? b.id ?? '')
    }
    const { order: prio } = resolvePriorityParams(settings)
    const matchers = enabledMatchers(prio)
    const storePriority = settings.storePriority ?? {}
    const firstMatcherIdx = prio.findIndex((i) => i.enabled && MATCHER_KEYS.includes(i.key))
    const earlyBreakers = prio.filter(
      (i, idx) =>
        i.enabled &&
        TIEBREAKER_KEYS.includes(i.key) &&
        (firstMatcherIdx < 0 || idx < firstMatcherIdx),
    )
    const lateBreakers = prio.filter(
      (i, idx) =>
        i.enabled &&
        TIEBREAKER_KEYS.includes(i.key) &&
        firstMatcherIdx >= 0 &&
        idx > firstMatcherIdx,
    )

    for (const item of earlyBreakers) {
      if (item.key === 'amount') {
        const lnA = Math.log(1 + Math.max(Number(a.total) || 0, 0))
        const lnB = Math.log(1 + Math.max(Number(b.total) || 0, 0))
        if (lnA !== lnB) return lnB - lnA
      }
      if (item.key === 'store') {
        const sa = storePriority[a.connectionId ?? ''] ?? 0
        const sb = storePriority[b.connectionId ?? ''] ?? 0
        if (sa !== sb) return sb - sa
      }
    }

    const ta = computeClaimTier(a, settings, now)
    const tb = computeClaimTier(b, settings, now)
    if (ta !== tb) return ta - tb

    const matcherKey = matchers[ta - 1]?.key
    const ka = withinTierKey(ta, matcherKey, a)
    const kb = withinTierKey(tb, matcherKey, b)
    if (ka !== kb) return ka - kb

    return compareTieBreakers(a, b, lateBreakers, storePriority)
  })
}

/** Prefetch keep? true if prefTier <= poolTopTier (lower = better). */
export function shouldKeepPrefetch(prefTier: ClaimTier, poolTopTier: ClaimTier | null): boolean {
  if (poolTopTier == null) return true
  return prefTier <= poolTopTier
}
