/**
 * Call-outcome colouring — shared by the queue picker, settings « Plan de relance »,
 * and order Historique dots.
 *
 * Colour by EFFECT (retry / cancel / closed / info), derived from the tenant rule
 * when present so a merchant-edited rule (e.g. Hésitant → cancel) retints automatically.
 * Group ids stay for layout only (Client joint / Pas de réponse / Invalide).
 * Green (`success`) is reserved for the Confirmer CTA — never for outcome tiles.
 */

export type OutcomeGroupId = 'reached' | 'noAnswer' | 'invalid' | 'other'

/** @deprecated Group soft headers — prefer {@link OutcomeEffectId} for colour. */
export type OutcomeGroupTone = 'success' | 'warning' | 'critical' | 'info'

export type OutcomeGroupDef = {
  id: OutcomeGroupId
  /** Legacy group header tone (settings cards). Not used for outcome tiles. */
  tone: OutcomeGroupTone
  outcomes: readonly string[]
}

/** Visual effect of picking the outcome — drives tile / dot / icon colour. */
export type OutcomeEffectId = 'retry' | 'cancel' | 'closed' | 'info'

export type OutcomeEffectRule = {
  retryable?: boolean
  targetStatus?: string | null
} | null | undefined

/** Group order = picker / settings card order. */
export const OUTCOME_COLOR_GROUPS: readonly OutcomeGroupDef[] = [
  {
    id: 'reached',
    tone: 'success',
    outcomes: [
      'confirmed',
      'recall',
      'hesitant',
      'cancelled',
      'price_refuse',
      'delivery_refuse',
      'out_of_zone',
      'product_unavailable',
    ],
  },
  {
    id: 'noAnswer',
    tone: 'warning',
    outcomes: ['no_answer', 'busy', 'phone_off', 'rejected'],
  },
  {
    id: 'invalid',
    tone: 'critical',
    outcomes: ['fake_number', 'wrong_number', 'duplicate', 'disqualified', 'do_not_call'],
  },
  {
    id: 'other',
    tone: 'info',
    outcomes: ['other'],
  },
] as const

const NO_ANSWER_OUTCOMES = new Set(['no_answer', 'busy', 'phone_off', 'rejected'])
const CANCEL_DEFAULT_OUTCOMES = new Set([
  'cancelled',
  'price_refuse',
  'delivery_refuse',
  'out_of_zone',
  'product_unavailable',
])

/** Token classes for effect chips, hints, hover borders, and history dots. */
export const OUTCOME_EFFECT_TONE_CLASS: Record<
  OutcomeEffectId,
  {
    icon: string
    hint: string
    dot: string
    hover: string
    ring: string
    soft: string
  }
> = {
  retry: {
    icon: 'bg-warning-soft text-warning-strong',
    hint: 'text-warning-strong',
    dot: 'bg-warning-strong',
    hover: 'hover:border-warning-strong/45 hover:bg-warning-soft/35',
    ring: 'focus-visible:ring-warning-strong/35',
    soft: 'bg-warning-soft text-warning-strong',
  },
  cancel: {
    icon: 'bg-critical-soft text-critical-strong',
    hint: 'text-critical-strong',
    dot: 'bg-critical-strong',
    hover: 'hover:border-critical-strong/45 hover:bg-critical-soft/35',
    ring: 'focus-visible:ring-critical-strong/35',
    soft: 'bg-critical-soft text-critical-strong',
  },
  closed: {
    icon: 'bg-neutral-soft text-neutral-strong',
    hint: 'text-neutral-strong',
    dot: 'bg-neutral-strong',
    hover: 'hover:border-neutral-strong/35 hover:bg-neutral-soft/50',
    ring: 'focus-visible:ring-neutral-strong/35',
    soft: 'bg-neutral-soft text-neutral-strong',
  },
  info: {
    icon: 'bg-info-soft text-info-strong',
    hint: 'text-info-strong',
    dot: 'bg-info-strong',
    hover: 'hover:border-info-strong/45 hover:bg-info-soft/35',
    ring: 'focus-visible:ring-info-strong/35',
    soft: 'bg-info-soft text-info-strong',
  },
}

/** @deprecated Prefer {@link OUTCOME_EFFECT_TONE_CLASS} for outcome colour. */
export const OUTCOME_GROUP_TONE_CLASS: Record<
  OutcomeGroupTone,
  { header: string; item: string; dot: string }
> = {
  success: {
    header: 'bg-success-soft text-success-strong',
    item: 'bg-success-soft/70 text-success-strong hover:bg-success-soft',
    dot: 'bg-success-strong',
  },
  warning: {
    header: 'bg-warning-soft text-warning-strong',
    item: 'bg-warning-soft/70 text-warning-strong hover:bg-warning-soft',
    dot: 'bg-warning-strong',
  },
  critical: {
    header: 'bg-critical-soft text-critical-strong',
    item: 'bg-critical-soft/70 text-critical-strong hover:bg-critical-soft',
    dot: 'bg-critical-strong',
  },
  info: {
    header: 'bg-info-soft text-info-strong',
    item: 'bg-info-soft/70 text-info-strong hover:bg-info-soft',
    dot: 'bg-info-strong',
  },
}

export function normalizeOutcomeKey(outcome: string): string {
  return outcome.trim().toLowerCase().replace(/-/g, '_')
}

export function outcomeGroupFor(outcome: string): OutcomeGroupDef | null {
  const key = normalizeOutcomeKey(outcome)
  return OUTCOME_COLOR_GROUPS.find((g) => g.outcomes.includes(key)) ?? null
}

/** @deprecated Prefer {@link outcomeEffectTone} for colour. */
export function outcomeGroupTone(outcome: string): OutcomeGroupTone | null {
  return outcomeGroupFor(outcome)?.tone ?? null
}

/**
 * Colour by effect. Rule wins for retryable / CANCELLED so merchant edits retint;
 * invalid-group outcomes stay `closed`; named `other` stays `info` (note panel).
 */
export function outcomeEffectTone(
  outcome: string,
  rule?: OutcomeEffectRule,
): OutcomeEffectId {
  const key = normalizeOutcomeKey(outcome)
  if (key === 'other') return 'info'
  if (outcomeGroupFor(key)?.id === 'invalid') return 'closed'

  if (rule) {
    if (rule.retryable) return 'retry'
    if (rule.targetStatus === 'CANCELLED') return 'cancel'
  }

  if (
    key === 'recall' ||
    key === 'postpone' ||
    key === 'hesitant' ||
    NO_ANSWER_OUTCOMES.has(key)
  ) {
    return 'retry'
  }
  if (CANCEL_DEFAULT_OUTCOMES.has(key)) return 'cancel'
  return 'info'
}
