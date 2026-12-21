/**
 * Call-outcome colouring — shared by the queue picker, settings « Résultats »,
 * order Historique, activity dots, and analytics bars.
 *
 * FLAT v6: one solid colour + one Lucide icon per outcome ({@link OUTCOME_STYLE}).
 * Group ids stay for layout only (Client joint / Pas de réponse / Invalide).
 * Green (`success`) is reserved for the Confirmer CTA — never for outcome tiles.
 */

import type { LucideIcon } from 'lucide-react'
import {
  Ban,
  BellOff,
  CircleHelp,
  Clock,
  Copy,
  Hash,
  Hourglass,
  MapPin,
  MessageSquare,
  Package,
  Phone,
  PhoneMissed,
  PhoneOff,
  Tag,
  Truck,
  X,
} from 'lucide-react'

export type OutcomeGroupId = 'reached' | 'noAnswer' | 'invalid' | 'other'

/** @deprecated Group soft headers — prefer {@link OutcomeEffectId} for behaviour hints. */
export type OutcomeGroupTone = 'success' | 'warning' | 'critical' | 'info'

export type OutcomeGroupDef = {
  id: OutcomeGroupId
  /** Legacy group header tone (settings cards). Not used for outcome tiles. */
  tone: OutcomeGroupTone
  outcomes: readonly string[]
}

/** Visual effect of picking the outcome — drives hints (relance / annule / clôture). */
export type OutcomeEffectId = 'retry' | 'cancel' | 'closed' | 'info'

export type OutcomeEffectRule = {
  retryable?: boolean
  targetStatus?: string | null
  /** Optional override of {@link OUTCOME_STYLE} key for custom outcomes. */
  styleKey?: string | null
} | null | undefined

/** CSS colour token id (maps to `--outcome-*` / `bg-outcome-*`). */
export type OutcomeColorToken =
  | 'outcome-recall'
  | 'outcome-hesitant'
  | 'outcome-cancelled'
  | 'outcome-price-refuse'
  | 'outcome-delivery-refuse'
  | 'outcome-out-of-zone'
  | 'outcome-stockout'
  | 'outcome-no-answer'
  | 'outcome-busy'
  | 'outcome-phone-off'
  | 'outcome-rejected'
  | 'outcome-wrong-number'
  | 'outcome-duplicate'
  | 'outcome-disqualified'
  | 'outcome-do-not-call'
  | 'outcome-other'

export type OutcomeStyleDef = {
  /** Tailwind bg utility — never hardcode hex in components. */
  bgClass: `bg-${OutcomeColorToken}`
  /** CSS variable for charts / inline fills. */
  cssVar: `var(--${OutcomeColorToken})`
  icon: LucideIcon
  /**
   * Light-mode solid hex (v6 design palette). For palette unit tests only —
   * components must use {@link bgClass} / {@link cssVar}.
   */
  hexLight: string
}

/** Group order = picker / settings card order (no-answer + invalid first — most frequent). */
export const OUTCOME_COLOR_GROUPS: readonly OutcomeGroupDef[] = [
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

/**
 * One colour + one icon per outcome (FLAT v6). Defined once — used by picker,
 * historique chips, settings, activity dots, analytics.
 */
export const OUTCOME_STYLE: Record<string, OutcomeStyleDef> = {
  recall: {
    bgClass: 'bg-outcome-recall',
    cssVar: 'var(--outcome-recall)',
    icon: Clock,
    hexLight: '#3566aa',
  },
  postpone: {
    bgClass: 'bg-outcome-recall',
    cssVar: 'var(--outcome-recall)',
    icon: Clock,
    hexLight: '#3566aa',
  },
  hesitant: {
    bgClass: 'bg-outcome-hesitant',
    cssVar: 'var(--outcome-hesitant)',
    icon: CircleHelp,
    hexLight: '#aa7b35',
  },
  cancelled: {
    bgClass: 'bg-outcome-cancelled',
    cssVar: 'var(--outcome-cancelled)',
    icon: X,
    hexLight: '#aa3935',
  },
  price_refuse: {
    bgClass: 'bg-outcome-price-refuse',
    cssVar: 'var(--outcome-price-refuse)',
    icon: Tag,
    hexLight: '#aa3570',
  },
  delivery_refuse: {
    bgClass: 'bg-outcome-delivery-refuse',
    cssVar: 'var(--outcome-delivery-refuse)',
    icon: Truck,
    hexLight: '#b55234',
  },
  out_of_zone: {
    bgClass: 'bg-outcome-out-of-zone',
    cssVar: 'var(--outcome-out-of-zone)',
    icon: MapPin,
    hexLight: '#6635aa',
  },
  product_unavailable: {
    bgClass: 'bg-outcome-stockout',
    cssVar: 'var(--outcome-stockout)',
    icon: Package,
    hexLight: '#775135',
  },
  no_answer: {
    bgClass: 'bg-outcome-no-answer',
    cssVar: 'var(--outcome-no-answer)',
    icon: Phone,
    hexLight: '#999232',
  },
  busy: {
    bgClass: 'bg-outcome-busy',
    cssVar: 'var(--outcome-busy)',
    icon: Hourglass,
    hexLight: '#35aa9a',
  },
  phone_off: {
    bgClass: 'bg-outcome-phone-off',
    cssVar: 'var(--outcome-phone-off)',
    icon: PhoneOff,
    hexLight: '#535e6e',
  },
  rejected: {
    bgClass: 'bg-outcome-rejected',
    cssVar: 'var(--outcome-rejected)',
    icon: PhoneMissed,
    hexLight: '#a035aa',
  },
  fake_number: {
    bgClass: 'bg-outcome-wrong-number',
    cssVar: 'var(--outcome-wrong-number)',
    icon: Hash,
    hexLight: '#3a3f4a',
  },
  wrong_number: {
    bgClass: 'bg-outcome-wrong-number',
    cssVar: 'var(--outcome-wrong-number)',
    icon: Hash,
    hexLight: '#3a3f4a',
  },
  duplicate: {
    bgClass: 'bg-outcome-duplicate',
    cssVar: 'var(--outcome-duplicate)',
    icon: Copy,
    hexLight: '#3535aa',
  },
  disqualified: {
    bgClass: 'bg-outcome-disqualified',
    cssVar: 'var(--outcome-disqualified)',
    icon: Ban,
    hexLight: '#333333',
  },
  do_not_call: {
    bgClass: 'bg-outcome-do-not-call',
    cssVar: 'var(--outcome-do-not-call)',
    icon: BellOff,
    hexLight: '#8b2c43',
  },
  other: {
    bgClass: 'bg-outcome-other',
    cssVar: 'var(--outcome-other)',
    icon: MessageSquare,
    hexLight: '#3587aa',
  },
}

/** Style keys available in the settings colour/icon picker (custom outcomes). */
export const OUTCOME_STYLE_PICKER_KEYS = [
  'recall',
  'hesitant',
  'cancelled',
  'price_refuse',
  'delivery_refuse',
  'out_of_zone',
  'product_unavailable',
  'no_answer',
  'busy',
  'phone_off',
  'rejected',
  'fake_number',
  'duplicate',
  'disqualified',
  'do_not_call',
  'other',
] as const

export type OutcomeStylePickerKey = (typeof OUTCOME_STYLE_PICKER_KEYS)[number]

/** Token classes for effect chips / hints (legacy soft tones — not FLAT tiles). */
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

/** @deprecated Prefer {@link OUTCOME_STYLE} / {@link outcomeStyle}. */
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

/** @deprecated Prefer {@link outcomeEffectTone} for behaviour hints. */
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

/**
 * Resolve FLAT colour + icon for an outcome.
 * Built-ins use {@link OUTCOME_STYLE}; custom outcomes may set `rule.styleKey`.
 */
export function outcomeStyle(outcome: string, rule?: OutcomeEffectRule): OutcomeStyleDef {
  const key = normalizeOutcomeKey(outcome)
  if (OUTCOME_STYLE[key]) return OUTCOME_STYLE[key]!
  const override = rule?.styleKey ? normalizeOutcomeKey(rule.styleKey) : ''
  if (override && OUTCOME_STYLE[override]) return OUTCOME_STYLE[override]!
  return OUTCOME_STYLE.other!
}
