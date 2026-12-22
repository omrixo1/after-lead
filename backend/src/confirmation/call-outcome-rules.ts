import type { OrderStatus } from '@prisma/client'

export type CallOutcomeRule = {
  outcome: string
  label: string
  /** null = rester sur l’étape actuelle. */
  targetStageId: string | null
  targetStatus: OrderStatus | null
  retryable: boolean
  maxAttempts: number
  delayMinutes: number
  failureStageId: string | null
  failureStatus: OrderStatus | null
  countsAsNoContact: boolean
  requiresReason: boolean
  /** Optional FLAT style key for custom outcomes (UI colour/icon picker). */
  styleKey?: string | null
  /**
   * false = hidden from the agent picker and refused by POST /confirmation/outcome.
   * Historical attempts still display. Missing → {@link defaultOutcomeEnabled}.
   */
  enabled?: boolean
}

/** Outcomes hidden from the agent picker unless the tenant re-enables them. */
export const DEFAULT_DISABLED_OUTCOMES: ReadonlySet<string> = new Set([
  'rejected',
  'out_of_zone',
  'product_unavailable',
  'delivery_refuse',
])

export function defaultOutcomeEnabled(outcome: string): boolean {
  if (outcome === 'confirmed') return true
  return !DEFAULT_DISABLED_OUTCOMES.has(outcome)
}

export function isCallOutcomeEnabled(
  outcome: string,
  rules: ReadonlyArray<Pick<CallOutcomeRule, 'outcome' | 'enabled'>>,
): boolean {
  if (outcome === 'confirmed') return true
  const key = outcome === 'postpone' ? 'recall' : outcome === 'wrong_number' ? 'fake_number' : outcome
  const rule = rules.find((row) => row.outcome === key)
  if (rule && typeof rule.enabled === 'boolean') return rule.enabled
  return defaultOutcomeEnabled(key)
}

export type PlannedCall = {
  nextStatus: OrderStatus
  callbackAt: Date | null
  contactMade: boolean
  nextAttemptCount: number
  stageId: string | null
  failure: boolean
  reason: string | null
}

/**
 * Issues FINALES : le client a été joint (ou le numéro est mort) et la
 * commande sort de la file. Jamais de relance ; l’étape cible par défaut
 * est l’étape par défaut du statut correspondant (CONFIRMED / CANCELLED),
 * « Étape actuelle » est interdite.
 */
export const FINAL_OUTCOMES: ReadonlySet<string> = new Set([
  'confirmed',
  'cancelled',
  'price_refuse',
  'delivery_refuse',
  'fake_number',
  /** @deprecated alias de fake_number — conservé pour lecture legacy */
  'wrong_number',
  'duplicate',
  'out_of_zone',
  'do_not_call',
  'product_unavailable',
  'test_order',
  /** Annulation avec motif structuré (compte dans le taux, ligne Analytique). */
  'disqualified',
])

/**
 * Issues de RELANCE : toujours relancées jusqu’au plafond de tentatives.
 * `other` is intentionally absent — default is retry, but tenants may set
 * final cancel or stay-pending via the saved rule.
 */
export const RETRY_OUTCOMES: ReadonlySet<string> = new Set([
  'recall',
  'postpone',
  'hesitant',
  'busy',
  'no_answer',
  'phone_off',
  'rejected',
])

/** Motifs structurés de « Disqualifié » (code → label FR usine). */
export const DISQUALIFIED_REASON_CODES = [
  'not_serious',
  'minor',
  'test_order',
  'existing_customer',
  'other',
] as const
export type DisqualifiedReasonCode = (typeof DISQUALIFIED_REASON_CODES)[number]

export const DEFAULT_DISQUALIFIED_REASONS: ReadonlyArray<{ code: DisqualifiedReasonCode; label: string }> = [
  { code: 'not_serious', label: 'Pas sérieux / blague' },
  { code: 'minor', label: 'Mineur' },
  { code: 'test_order', label: 'Commande test' },
  { code: 'existing_customer', label: 'Déjà client — demande d’info' },
  { code: 'other', label: 'Autre' },
]

/** Note libre « Autre » — longueur minimale. */
export const OTHER_NOTE_MIN_CHARS = 5

/** Relances sans contact (comptent dans le plafond de tentatives). */
export const NO_CONTACT_RETRY_OUTCOMES: ReadonlySet<string> = new Set([
  'busy',
  'no_answer',
  'phone_off',
  'rejected',
])

export const isFinalOutcome = (outcome: string) => FINAL_OUTCOMES.has(outcome)
export const isRetryOutcome = (outcome: string) => RETRY_OUTCOMES.has(outcome)

/** Étape/statut si échec par défaut quand la relance s’épuise. */
export function defaultFailureStatus(outcome: string): OrderStatus {
  // Reports demandés par le client (Rappeler / Hésitant) : annulation
  // « trop de reports ». Sans contact : Injoignable.
  return outcome === 'recall' || outcome === 'postpone' || outcome === 'hesitant'
    ? 'CANCELLED'
    : 'UNREACHABLE'
}

const ROW = (
  outcome: string,
  label: string,
  patch: Partial<CallOutcomeRule>,
): CallOutcomeRule => ({
  outcome,
  label,
  targetStageId: null,
  targetStatus: null,
  retryable: false,
  maxAttempts: 5,
  delayMinutes: 60,
  failureStageId: null,
  failureStatus: 'UNREACHABLE',
  countsAsNoContact: false,
  requiresReason: false,
  enabled: defaultOutcomeEnabled(outcome),
  ...patch,
})

/**
 * Règles par défaut — seule source de vérité des relances (tentatives,
 * délais, étape d’échec). Anciennes valeurs des réglages globaux supprimés,
 * conservées comme défauts par ligne.
 */
export function defaultCallOutcomeRules(): CallOutcomeRule[] {
  const delays = {
    delayNoAnswerMin: 60,
    delayBusyMin: 30,
    delayHesitantMin: 120,
    delayPhoneOffMin: 180,
    maxAttempts: 5,
    maxRecalls: 5,
  }
  const retry = (outcome: string, label: string, delayMinutes: number, noContact: boolean) =>
    ROW(outcome, label, {
      // Sans contact : on reste dans l’étape actuelle (le rappel planifié
      // fait revenir la commande). Avec contact (Rappeler / Hésitant) :
      // étape Reportée. Échec : Injoignable (sans contact) ou Annulée
      // « trop de reports » (reports client).
      targetStatus: noContact ? null : 'POSTPONED',
      retryable: true,
      maxAttempts: noContact ? delays.maxAttempts : delays.maxRecalls,
      delayMinutes,
      failureStatus: noContact ? 'UNREACHABLE' : 'CANCELLED',
      countsAsNoContact: noContact,
    })
  const cancel = (outcome: string, label: string, requiresReason = false) =>
    ROW(outcome, label, {
      targetStatus: 'CANCELLED',
      failureStatus: null,
      requiresReason,
    })
  return [
    ROW('confirmed', 'Confirmée', { targetStatus: 'CONFIRMED', failureStatus: null }),
    cancel('cancelled', 'Annulée', true),
    retry('busy', 'Occupé', delays.delayBusyMin, true),
    retry('no_answer', 'Ne répond pas', delays.delayNoAnswerMin, true),
    retry('phone_off', 'Tél. éteint', delays.delayPhoneOffMin, true),
    retry('rejected', 'Appel rejeté', delays.delayNoAnswerMin, true),
    cancel('fake_number', 'Mauvais numéro'),
    retry('recall', 'Rappeler (demandé par le client)', 60, false),
    retry('hesitant', 'Hésitant', delays.delayHesitantMin, false),
    cancel('do_not_call', 'Ne pas appeler'),
    cancel('duplicate', 'Doublon'),
    cancel('out_of_zone', 'Hors zone'),
    cancel('product_unavailable', 'Rupture de stock'),
    cancel('price_refuse', 'Refus prix'),
    cancel('delivery_refuse', 'Refus livraison'),
    cancel('disqualified', 'Disqualifié', true),
    // Configurable: défaut = relance type Rappeler ; le tenant peut passer en
    // annulation finale ou rester en attente via les réglages.
    ROW('other', 'Autre', {
      targetStatus: 'POSTPONED',
      retryable: true,
      maxAttempts: delays.maxRecalls,
      delayMinutes: 60,
      failureStatus: 'CANCELLED',
      requiresReason: true,
    }),
  ]
}

/**
 * Normalisation des règles sauvegardées (migration douce, idempotente) :
 * - fusionne chaque règle stockée avec son défaut par issue ;
 * - issues finales : relance forcée à NON, étape cible vide → défaut du
 *   statut (jamais « Étape actuelle ») ;
 * - issues de relance : relance forcée à OUI, « étape si échec » vide →
 *   défaut (Injoignable sans contact, Annulée sinon) ;
 * - bornes : tentatives 1..20, délai ≥ 0.
 * Appliquée à la lecture (les anciennes valeurs vides sont migrées dès
 * l’affichage) et après validation à l’écriture.
 */
export function normalizeCallOutcomeRules(raw: unknown): CallOutcomeRule[] {
  const provided = new Map<string, Partial<CallOutcomeRule>>()
  if (Array.isArray(raw)) {
    for (const row of raw) {
      if (row && typeof row === 'object' && typeof (row as { outcome?: unknown }).outcome === 'string') {
        provided.set((row as { outcome: string }).outcome, row as Partial<CallOutcomeRule>)
      }
    }
  }
  const defaults = defaultCallOutcomeRules()
  const known = new Set(defaults.map((d) => d.outcome))
  const merged: CallOutcomeRule[] = defaults.map((def) => {
    const over = provided.get(def.outcome) ?? {}
    return normalizeRule({ ...def, ...definedOnly(over), outcome: def.outcome, label: def.label })
  })
  for (const [outcome, over] of provided) {
    if (known.has(outcome)) continue
    merged.push(
      normalizeRule({
        outcome,
        label: typeof over.label === 'string' && over.label ? over.label : outcome,
        targetStageId: over.targetStageId ?? null,
        targetStatus: over.targetStatus ?? null,
        retryable: over.retryable === true,
        maxAttempts: typeof over.maxAttempts === 'number' ? over.maxAttempts : 5,
        delayMinutes: typeof over.delayMinutes === 'number' ? over.delayMinutes : 60,
        failureStageId: over.failureStageId ?? null,
        failureStatus: over.failureStatus ?? null,
        countsAsNoContact: over.countsAsNoContact === true,
        requiresReason: over.requiresReason === true,
        enabled: typeof over.enabled === 'boolean' ? over.enabled : true,
      }),
    )
  }
  return merged
}

function definedOnly(over: Partial<CallOutcomeRule>): Partial<CallOutcomeRule> {
  const out: Partial<CallOutcomeRule> = {}
  for (const [key, value] of Object.entries(over)) {
    if (value !== undefined) (out as Record<string, unknown>)[key] = value
  }
  return out
}

function normalizeRule(rule: CallOutcomeRule): CallOutcomeRule {
  const next: CallOutcomeRule = {
    ...rule,
    maxAttempts: Math.min(20, Math.max(1, Math.round(Number(rule.maxAttempts) || 1))),
    delayMinutes: Math.max(0, Math.round(Number(rule.delayMinutes) || 0)),
  }
  if (typeof rule.styleKey === 'string' && rule.styleKey.trim()) {
    next.styleKey = rule.styleKey.trim().toLowerCase().replace(/-/g, '_')
  } else if (rule.styleKey === null) {
    next.styleKey = null
  }
  if (next.outcome === 'confirmed') {
    next.enabled = true
  } else if (typeof rule.enabled === 'boolean') {
    next.enabled = rule.enabled
  } else {
    next.enabled = defaultOutcomeEnabled(next.outcome)
  }
  if (isFinalOutcome(next.outcome)) {
    next.retryable = false
    next.failureStageId = next.failureStageId ?? null
    next.failureStatus = null
    if (!next.targetStageId && !next.targetStatus) {
      const def = defaultCallOutcomeRules().find((d) => d.outcome === next.outcome)
      next.targetStatus = def?.targetStatus ?? 'CANCELLED'
    }
  } else if (isRetryOutcome(next.outcome)) {
    next.retryable = true
    if (!next.failureStageId && !next.failureStatus) {
      next.failureStatus = defaultFailureStatus(next.outcome)
    }
  } else if (next.retryable && !next.failureStageId && !next.failureStatus) {
    next.failureStatus = defaultFailureStatus(next.outcome)
  }
  return next
}

/**
 * Validation dure à l’écriture : une relance sans « étape si échec » est
 * refusée (jamais de sauvegarde avec une étape d’échec vide).
 * Renvoie la liste des problèmes (vide = valide).
 */
export function validateOutcomeRules(rules: unknown): string[] {
  if (!Array.isArray(rules)) return ['callOutcomeRules doit être un tableau']
  const problems: string[] = []
  for (const row of rules) {
    if (!row || typeof row !== 'object') continue
    const rule = row as Partial<CallOutcomeRule>
    const outcome = typeof rule.outcome === 'string' ? rule.outcome : '?'
    const retryable = isRetryOutcome(outcome) ? true : rule.retryable === true
    if (retryable && !rule.failureStageId && !rule.failureStatus) {
      problems.push(`Résultat « ${outcome} » : l’étape si échec est requise quand la relance est active.`)
    }
    if (rule.maxAttempts != null && (Number(rule.maxAttempts) < 1 || Number(rule.maxAttempts) > 20)) {
      problems.push(`Résultat « ${outcome} » : tentatives max entre 1 et 20.`)
    }
    if (rule.delayMinutes != null && Number(rule.delayMinutes) < 0) {
      problems.push(`Résultat « ${outcome} » : délai invalide.`)
    }
  }
  return problems
}

export function planCallOutcome(args: {
  rule: CallOutcomeRule
  orderStatus: OrderStatus
  attemptCount: number
  now: Date
  reason?: string | null
  stageStatus?: OrderStatus | null
  failureStageStatus?: OrderStatus | null
  /** Client-report counter (Rappeler / Hésitant); defaults to attemptCount for legacy tests. */
  recallCount?: number
}): PlannedCall {
  const contactMade = !args.rule.countsAsNoContact
  const isClientReport =
    !args.rule.countsAsNoContact &&
    (args.rule.outcome === 'recall' ||
      args.rule.outcome === 'hesitant' ||
      args.rule.outcome === 'postpone' ||
      (args.rule.outcome === 'other' && args.rule.retryable))
  const nextAttemptCount = args.attemptCount + (args.rule.countsAsNoContact ? 1 : 0)
  const nextRecallCount = (args.recallCount ?? 0) + (isClientReport ? 1 : 0)
  const hitCap = args.rule.countsAsNoContact
    ? nextAttemptCount >= Math.max(1, args.rule.maxAttempts)
    : isClientReport
      ? nextRecallCount >= Math.max(1, args.rule.maxAttempts)
      : nextAttemptCount >= Math.max(1, args.rule.maxAttempts)
  let nextStatus = args.stageStatus ?? args.rule.targetStatus ?? args.orderStatus
  let stageId = args.rule.targetStageId
  let callbackAt: Date | null = null
  let failure = false
  if (args.rule.retryable && hitCap) {
    nextStatus = args.failureStageStatus ?? args.rule.failureStatus ?? nextStatus
    stageId = args.rule.failureStageId
    failure = true
    callbackAt = null
  } else if (args.rule.retryable) {
    callbackAt = new Date(args.now.getTime() + args.rule.delayMinutes * 60_000)
    if (!args.rule.targetStatus && !args.stageStatus) nextStatus = 'POSTPONED'
  }
  return {
    nextStatus,
    callbackAt,
    contactMade,
    nextAttemptCount,
    stageId,
    failure,
    reason: args.reason?.trim() || null,
  }
}
