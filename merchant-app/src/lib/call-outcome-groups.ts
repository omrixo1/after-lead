/**
 * Call-outcome colouring — shared by the queue picker, settings « Résultats »,
 * order Historique, activity dots, and analytics bars.
 *
 * PASTEL v7: bg · border · text + one Lucide icon per outcome ({@link OUTCOME_STYLE}).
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

/** CSS colour token id (maps to `--outcome-*` / pastel `-bg` `-border` `-text`). */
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
  /** Pastel fill. */
  bgClass: `bg-${OutcomeColorToken}-bg`
  /** 1 px inset / chip border. */
  borderClass: `border-${OutcomeColorToken}-border`
  /** Icon + label colour. */
  textClass: `text-${OutcomeColorToken}-text`
  /** Solid hue for dots (readable on white; pastel bg is too faint). */
  fillClass: `bg-${OutcomeColorToken}-text`
  /** CSS variable for charts / history markers — text hue. */
  cssVar: `var(--${OutcomeColorToken}-text)`
  bgVar: `var(--${OutcomeColorToken}-bg)`
  borderVar: `var(--${OutcomeColorToken}-border)`
  textVar: `var(--${OutcomeColorToken}-text)`
  icon: LucideIcon
  /** Light-mode pastel bg. Palette tests only. */
  hexLight: string
  hexBorder: string
  hexText: string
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

function pastel(
  token: OutcomeColorToken,
  icon: LucideIcon,
  hexLight: string,
  hexBorder: string,
  hexText: string,
  classes: Pick<OutcomeStyleDef, 'bgClass' | 'borderClass' | 'textClass' | 'fillClass'>,
): OutcomeStyleDef {
  return {
    ...classes,
    cssVar: `var(--${token}-text)`,
    bgVar: `var(--${token}-bg)`,
    borderVar: `var(--${token}-border)`,
    textVar: `var(--${token}-text)`,
    icon,
    hexLight,
    hexBorder,
    hexText,
  }
}

/**
 * Pastel bg · border · text + one icon per outcome (v7). Defined once — used by
 * picker, historique chips, settings, activity dots, analytics.
 */
export const OUTCOME_STYLE: Record<string, OutcomeStyleDef> = {
  recall: pastel('outcome-recall', Clock, '#d2e2f8', '#a9c6ee', '#0f3b7a', {
    bgClass: 'bg-outcome-recall-bg',
    borderClass: 'border-outcome-recall-border',
    textClass: 'text-outcome-recall-text',
    fillClass: 'bg-outcome-recall-text',
  }),
  postpone: pastel('outcome-recall', Clock, '#d2e2f8', '#a9c6ee', '#0f3b7a', {
    bgClass: 'bg-outcome-recall-bg',
    borderClass: 'border-outcome-recall-border',
    textClass: 'text-outcome-recall-text',
    fillClass: 'bg-outcome-recall-text',
  }),
  hesitant: pastel('outcome-hesitant', CircleHelp, '#f8ead2', '#eed5a9', '#61420c', {
    bgClass: 'bg-outcome-hesitant-bg',
    borderClass: 'border-outcome-hesitant-border',
    textClass: 'text-outcome-hesitant-text',
    fillClass: 'bg-outcome-hesitant-text',
  }),
  cancelled: pastel('outcome-cancelled', X, '#f8d3d2', '#eeaba9', '#7a130f', {
    bgClass: 'bg-outcome-cancelled-bg',
    borderClass: 'border-outcome-cancelled-border',
    textClass: 'text-outcome-cancelled-text',
    fillClass: 'bg-outcome-cancelled-text',
  }),
  price_refuse: pastel('outcome-price-refuse', Tag, '#f8d2e5', '#eea9cc', '#7a0f44', {
    bgClass: 'bg-outcome-price-refuse-bg',
    borderClass: 'border-outcome-price-refuse-border',
    textClass: 'text-outcome-price-refuse-text',
    fillClass: 'bg-outcome-price-refuse-text',
  }),
  delivery_refuse: pastel('outcome-delivery-refuse', Truck, '#f8dfd2', '#eec0a9', '#7a330f', {
    bgClass: 'bg-outcome-delivery-refuse-bg',
    borderClass: 'border-outcome-delivery-refuse-border',
    textClass: 'text-outcome-delivery-refuse-text',
    fillClass: 'bg-outcome-delivery-refuse-text',
  }),
  out_of_zone: pastel('outcome-out-of-zone', MapPin, '#e2d2f8', '#c6a9ee', '#3b0f7a', {
    bgClass: 'bg-outcome-out-of-zone-bg',
    borderClass: 'border-outcome-out-of-zone-border',
    textClass: 'text-outcome-out-of-zone-text',
    fillClass: 'bg-outcome-out-of-zone-text',
  }),
  product_unavailable: pastel('outcome-stockout', Package, '#eee4dc', '#dccabb', '#614228', {
    bgClass: 'bg-outcome-stockout-bg',
    borderClass: 'border-outcome-stockout-border',
    textClass: 'text-outcome-stockout-text',
    fillClass: 'bg-outcome-stockout-text',
  }),
  no_answer: pastel('outcome-no-answer', Phone, '#f8f5d2', '#eee8a9', '#534d0a', {
    bgClass: 'bg-outcome-no-answer-bg',
    borderClass: 'border-outcome-no-answer-border',
    textClass: 'text-outcome-no-answer-text',
    fillClass: 'bg-outcome-no-answer-text',
  }),
  busy: pastel('outcome-busy', Hourglass, '#d2f8f3', '#a9eee5', '#0a554b', {
    bgClass: 'bg-outcome-busy-bg',
    borderClass: 'border-outcome-busy-border',
    textClass: 'text-outcome-busy-text',
    fillClass: 'bg-outcome-busy-text',
  }),
  phone_off: pastel('outcome-phone-off', PhoneOff, '#e0e4ea', '#c3cad4', '#324156', {
    bgClass: 'bg-outcome-phone-off-bg',
    borderClass: 'border-outcome-phone-off-border',
    textClass: 'text-outcome-phone-off-text',
    fillClass: 'bg-outcome-phone-off-text',
  }),
  rejected: pastel('outcome-rejected', PhoneMissed, '#f5d2f8', '#e8a9ee', '#710f7a', {
    bgClass: 'bg-outcome-rejected-bg',
    borderClass: 'border-outcome-rejected-border',
    textClass: 'text-outcome-rejected-text',
    fillClass: 'bg-outcome-rejected-text',
  }),
  fake_number: pastel('outcome-wrong-number', Hash, '#e2e4e8', '#c6cad1', '#364053', {
    bgClass: 'bg-outcome-wrong-number-bg',
    borderClass: 'border-outcome-wrong-number-border',
    textClass: 'text-outcome-wrong-number-text',
    fillClass: 'bg-outcome-wrong-number-text',
  }),
  wrong_number: pastel('outcome-wrong-number', Hash, '#e2e4e8', '#c6cad1', '#364053', {
    bgClass: 'bg-outcome-wrong-number-bg',
    borderClass: 'border-outcome-wrong-number-border',
    textClass: 'text-outcome-wrong-number-text',
    fillClass: 'bg-outcome-wrong-number-text',
  }),
  duplicate: pastel('outcome-duplicate', Copy, '#d2d2f8', '#a9a9ee', '#0f0f7a', {
    bgClass: 'bg-outcome-duplicate-bg',
    borderClass: 'border-outcome-duplicate-border',
    textClass: 'text-outcome-duplicate-text',
    fillClass: 'bg-outcome-duplicate-text',
  }),
  disqualified: pastel('outcome-disqualified', Ban, '#e5e5e5', '#cccccc', '#3f3f46', {
    bgClass: 'bg-outcome-disqualified-bg',
    borderClass: 'border-outcome-disqualified-border',
    textClass: 'text-outcome-disqualified-text',
    fillClass: 'bg-outcome-disqualified-text',
  }),
  do_not_call: pastel('outcome-do-not-call', BellOff, '#f8d2db', '#eea9ba', '#7a0f2a', {
    bgClass: 'bg-outcome-do-not-call-bg',
    borderClass: 'border-outcome-do-not-call-border',
    textClass: 'text-outcome-do-not-call-text',
    fillClass: 'bg-outcome-do-not-call-text',
  }),
  other: pastel('outcome-other', MessageSquare, '#d2edf8', '#a9d9ee', '#0d4c68', {
    bgClass: 'bg-outcome-other-bg',
    borderClass: 'border-outcome-other-border',
    textClass: 'text-outcome-other-text',
    fillClass: 'bg-outcome-other-text',
  }),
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

/** Outcomes hidden from the agent picker unless the tenant re-enables them. */
export const DEFAULT_DISABLED_OUTCOMES: ReadonlySet<string> = new Set([
  'rejected',
  'out_of_zone',
  'product_unavailable',
  'delivery_refuse',
])

export function defaultOutcomeEnabled(outcome: string): boolean {
  const key = normalizeOutcomeKey(outcome)
  if (key === 'confirmed') return true
  return !DEFAULT_DISABLED_OUTCOMES.has(key)
}

export function isCallOutcomeEnabled(
  outcome: string,
  rules: ReadonlyArray<{ outcome: string; enabled?: boolean }> | undefined,
): boolean {
  const raw = normalizeOutcomeKey(outcome)
  if (raw === 'confirmed') return true
  const key = raw === 'postpone' ? 'recall' : raw === 'wrong_number' ? 'fake_number' : raw
  const rule = rules?.find((row) => normalizeOutcomeKey(row.outcome) === key)
  if (rule && typeof rule.enabled === 'boolean') return rule.enabled
  return defaultOutcomeEnabled(key)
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
 * Resolve pastel colour + icon for an outcome.
 * Built-ins use {@link OUTCOME_STYLE}; custom outcomes may set `rule.styleKey`.
 */
export function outcomeStyle(outcome: string, rule?: OutcomeEffectRule): OutcomeStyleDef {
  const key = normalizeOutcomeKey(outcome)
  if (OUTCOME_STYLE[key]) return OUTCOME_STYLE[key]!
  const override = rule?.styleKey ? normalizeOutcomeKey(rule.styleKey) : ''
  if (override && OUTCOME_STYLE[override]) return OUTCOME_STYLE[override]!
  return OUTCOME_STYLE.other!
}
