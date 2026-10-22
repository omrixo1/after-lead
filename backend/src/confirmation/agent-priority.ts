import { eligibleMembers, pickMember, type MemberStat, type SplitMode } from './assignment'

/**
 * Priorisation des agents — logique pure (testée unitairement).
 *
 * Score agent : moyenne pondérée de composantes 0..1, le poids dépend du RANG
 * du critère dans la liste classée des réglages (même UI que « Ordre des
 * appels » : on réordonne, on active/désactive). Le taux de livraison des
 * commandes confirmées est premier par défaut, pour éviter l'effet
 * « tout confirmer » d'un classement au seul taux de confirmation.
 */

export type AgentTier = 'A' | 'B' | 'C' | 'N'

export type AgentCriterionKey = 'delivery_rate' | 'confirmation_rate' | 'callbacks' | 'speed'

export type AgentCriterion = { key: AgentCriterionKey; enabled: boolean }

export type AgentPrioritySettings = {
  enabled: boolean
  /** Fenêtre glissante du score : 7 ou 30 jours. */
  windowDays: 7 | 30
  /** Volume minimum de commandes traitées avant d'être classé (sinon neutre). */
  minHandled: number
  criteria: AgentCriterion[]
  highValueEnabled: boolean
  highValueMinTnd: number
  freshEnabled: boolean
  freshMinutes: number
  channelsEnabled: boolean
  channelIds: string[]
  /** Délai max pendant lequel une commande prioritaire est réservée au tier A. */
  fallbackSeconds: number
  /** Part minimale de commandes garantie à chaque agent en ligne (0 = désactivé). */
  fairnessMinSharePct: number
}

export const AGENT_CRITERION_KEYS: AgentCriterionKey[] = [
  'delivery_rate',
  'confirmation_rate',
  'callbacks',
  'speed',
]

export const DEFAULT_AGENT_CRITERIA: AgentCriterion[] = [
  { key: 'delivery_rate', enabled: true },
  { key: 'confirmation_rate', enabled: true },
  { key: 'callbacks', enabled: true },
  { key: 'speed', enabled: false },
]

export const DEFAULT_AGENT_PRIORITY_SETTINGS: AgentPrioritySettings = {
  enabled: false,
  windowDays: 30,
  minHandled: 30,
  criteria: DEFAULT_AGENT_CRITERIA.map((c) => ({ ...c })),
  highValueEnabled: true,
  highValueMinTnd: 500,
  freshEnabled: false,
  freshMinutes: 60,
  channelsEnabled: false,
  channelIds: [],
  fallbackSeconds: 30,
  fairnessMinSharePct: 20,
}

/** Poids par rang (1er critère = le plus lourd). Normalisés à l'usage. */
export const RANK_WEIGHTS = [45, 30, 15, 10]

/** En-dessous de ce nombre d'observations, une composante est ignorée (pas de bruit). */
export const MIN_COMPONENT_EVIDENCE = 5

/** Au-delà de 5 minutes de traitement moyen, la composante vitesse vaut 0. */
export const SPEED_ZERO_MS = 300_000

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Math.floor(Number(value))
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

export function resolveAgentPrioritySettings(raw: unknown): AgentPrioritySettings {
  const d = DEFAULT_AGENT_PRIORITY_SETTINGS
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...d, criteria: d.criteria.map((c) => ({ ...c })) }
  }
  const r = raw as Record<string, unknown>
  const seen = new Set<AgentCriterionKey>()
  const criteria: AgentCriterion[] = []
  if (Array.isArray(r.criteria)) {
    for (const item of r.criteria) {
      if (!item || typeof item !== 'object') continue
      const key = (item as { key?: unknown }).key
      if (!AGENT_CRITERION_KEYS.includes(key as AgentCriterionKey)) continue
      if (seen.has(key as AgentCriterionKey)) continue
      seen.add(key as AgentCriterionKey)
      criteria.push({
        key: key as AgentCriterionKey,
        enabled: (item as { enabled?: unknown }).enabled !== false,
      })
    }
  }
  for (const def of DEFAULT_AGENT_CRITERIA) {
    if (!seen.has(def.key)) criteria.push({ ...def })
  }
  return {
    enabled: r.enabled === true,
    windowDays: Number(r.windowDays) === 7 ? 7 : 30,
    minHandled: clampInt(r.minHandled, 1, 500, d.minHandled),
    criteria,
    highValueEnabled: r.highValueEnabled !== false,
    highValueMinTnd: Math.max(0, Number(r.highValueMinTnd) || d.highValueMinTnd),
    freshEnabled: r.freshEnabled === true,
    freshMinutes: clampInt(r.freshMinutes, 1, 1440, d.freshMinutes),
    channelsEnabled: r.channelsEnabled === true,
    channelIds: Array.isArray(r.channelIds)
      ? r.channelIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
      : [],
    fallbackSeconds: clampInt(r.fallbackSeconds, 5, 600, d.fallbackSeconds),
    fairnessMinSharePct: clampInt(r.fairnessMinSharePct, 0, 50, d.fairnessMinSharePct),
  }
}

/** Métriques brutes d'un agent sur une fenêtre. */
export type AgentMetrics = {
  handled: number
  confirmed: number
  /** Commandes confirmées par l'agent puis expédiées (dénominateur livraison). */
  deliveredDenominator: number
  delivered: number
  avgHandleMs: number | null
  callbacksDue: number
  callbacksOnTime: number
}

export type AgentScoreResult = {
  /** 0..100, null si aucune composante exploitable. */
  score: number | null
  confirmRate: number | null
  deliveryRate: number | null
  callbackRate: number | null
  speedRate: number | null
  usedCriteria: AgentCriterionKey[]
}

export function computeAgentScore(
  metrics: AgentMetrics,
  criteria: AgentCriterion[],
): AgentScoreResult {
  const confirmRate = metrics.handled > 0 ? metrics.confirmed / metrics.handled : null
  const deliveryRate =
    metrics.deliveredDenominator >= MIN_COMPONENT_EVIDENCE
      ? metrics.delivered / metrics.deliveredDenominator
      : null
  const callbackRate =
    metrics.callbacksDue >= MIN_COMPONENT_EVIDENCE
      ? metrics.callbacksOnTime / metrics.callbacksDue
      : null
  const speedRate =
    metrics.avgHandleMs != null && metrics.handled >= MIN_COMPONENT_EVIDENCE
      ? Math.min(1, Math.max(0, 1 - metrics.avgHandleMs / SPEED_ZERO_MS))
      : null
  const components: Record<AgentCriterionKey, number | null> = {
    confirmation_rate: confirmRate,
    delivery_rate: deliveryRate,
    callbacks: callbackRate,
    speed: speedRate,
  }
  let weighted = 0
  let totalWeight = 0
  const usedCriteria: AgentCriterionKey[] = []
  criteria
    .filter((c) => c.enabled)
    .forEach((c, rank) => {
      const value = components[c.key]
      if (value == null) return
      const weight = RANK_WEIGHTS[rank] ?? RANK_WEIGHTS[RANK_WEIGHTS.length - 1]
      weighted += weight * value
      totalWeight += weight
      usedCriteria.push(c.key)
    })
  return {
    score: totalWeight > 0 ? Math.round((weighted / totalWeight) * 1000) / 10 : null,
    confirmRate,
    deliveryRate,
    callbackRate,
    speedRate,
    usedCriteria,
  }
}

/**
 * Tiers A / B / C : top 30 % / milieu / bas parmi les agents CLASSÉS
 * (volume ≥ minHandled et score calculable). Les autres sont neutres (N) :
 * un nouvel agent n'est ni favorisé ni pénalisé.
 */
export function assignAgentTiers(
  entries: Array<{ userId: string; score: number | null; handled: number }>,
  minHandled: number,
): Map<string, AgentTier> {
  const tiers = new Map<string, AgentTier>()
  const ranked = entries
    .filter((e) => e.score != null && e.handled >= Math.max(1, minHandled))
    .sort(
      (a, b) =>
        (b.score ?? 0) - (a.score ?? 0) ||
        b.handled - a.handled ||
        a.userId.localeCompare(b.userId),
    )
  const n = ranked.length
  const aCount = Math.ceil(n * 0.3)
  const bCount = Math.ceil(n * 0.7)
  ranked.forEach((entry, index) => {
    tiers.set(entry.userId, index < aCount ? 'A' : index < bCount ? 'B' : 'C')
  })
  for (const entry of entries) {
    if (!tiers.has(entry.userId)) tiers.set(entry.userId, 'N')
  }
  return tiers
}

export function effectiveAgentTier(
  computed: AgentTier | null | undefined,
  pinned: AgentTier | null | undefined,
): AgentTier {
  if (pinned === 'A' || pinned === 'B' || pinned === 'C') return pinned
  return computed ?? 'N'
}

export type PriorityOrderLike = {
  total: number
  createdAt: Date
  connectionId: string | null
}

/** Une commande est « prioritaire agents » si au moins une règle activée correspond. */
export function isPriorityOrder(
  settings: AgentPrioritySettings,
  order: PriorityOrderLike,
  now: Date,
): boolean {
  if (!settings.enabled) return false
  if (settings.highValueEnabled && order.total >= settings.highValueMinTnd) return true
  if (
    settings.freshEnabled &&
    now.getTime() - order.createdAt.getTime() <= settings.freshMinutes * 60_000
  ) {
    return true
  }
  if (
    settings.channelsEnabled &&
    order.connectionId != null &&
    settings.channelIds.includes(order.connectionId)
  ) {
    return true
  }
  return false
}

/**
 * File partagée : un agent peut-il prendre cette commande maintenant ?
 * Les commandes prioritaires sont réservées au tier A pendant
 * `fallbackSeconds`, puis ouvertes à tous — une commande n'attend jamais
 * au-delà du délai de repli.
 */
export function canClaimOrder(
  settings: AgentPrioritySettings,
  agentTier: AgentTier,
  order: PriorityOrderLike,
  now: Date,
): boolean {
  if (!settings.enabled) return true
  if (!isPriorityOrder(settings, order, now)) return true
  if (agentTier === 'A') return true
  const ageMs = now.getTime() - order.createdAt.getTime()
  return ageMs >= settings.fallbackSeconds * 1000
}

export type PriorityPickOptions = {
  split: SplitMode
  cursor: number
  maxOpen: number
  orderIsPriority: boolean
  tiers: Map<string, AgentTier>
  fairnessMinSharePct: number
  /** Base de calcul des parts (ex. commandes reçues aujourd'hui). Défaut : assignedCount. */
  shareBasis?: Map<string, number>
}

/**
 * Attribution automatique : pour une commande prioritaire, on sert d'abord
 * les agents A éligibles ; s'il n'y en a aucun de libre, on élargit aussitôt
 * au tier B puis à tout le monde (aucune attente). Garde d'équité : un agent
 * en ligne sous sa part minimale reçoit la commande en priorité, pour que
 * les tiers bas continuent de travailler et de progresser.
 */
export function pickWithAgentPriority(
  members: MemberStat[],
  opts: PriorityPickOptions,
): { userId: string; nextCursor: number } | null {
  let pool = eligibleMembers(members, opts.maxOpen)
  if (pool.length === 0) return null

  if (opts.orderIsPriority) {
    const tierOf = (userId: string) => opts.tiers.get(userId) ?? 'N'
    const aPool = pool.filter((m) => tierOf(m.userId) === 'A')
    const bPool = pool.filter((m) => tierOf(m.userId) === 'B')
    if (aPool.length > 0) pool = aPool
    else if (bPool.length > 0) pool = bPool
  }

  const minShare = Math.max(0, opts.fairnessMinSharePct) / 100
  if (minShare > 0 && pool.length > 1) {
    const basis = (m: MemberStat) => opts.shareBasis?.get(m.userId) ?? m.assignedCount
    const total = pool.reduce((sum, m) => sum + basis(m), 0)
    if (total >= pool.length) {
      const underServed = pool
        .map((m) => ({ member: m, share: total > 0 ? basis(m) / total : 0 }))
        .filter((x) => x.share < minShare)
        .sort(
          (a, b) =>
            a.share - b.share ||
            a.member.openCount - b.member.openCount ||
            a.member.userId.localeCompare(b.member.userId),
        )
      if (underServed.length > 0) {
        return { userId: underServed[0].member.userId, nextCursor: opts.cursor }
      }
    }
  }

  return pickMember(pool, opts.split, opts.cursor, opts.maxOpen)
}
