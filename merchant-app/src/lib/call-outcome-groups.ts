/**
 * Call-outcome colouring — shared by the queue picker, settings « Résultats »,
 * order Historique, activity dots, and analytics bars.
 *
 * v12: roomier flat tiles · solid icon square · darkened label
 * ({@link OUTCOME_STYLE}, docs/design/outcome-picker-v12.html). v11 colours stay.
 * Group ids stay for layout only. Green (`success`) is reserved for the Confirmer CTA.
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

/** CSS colour token id (maps to `--outcome-*` / `-bg` `-hover` `-active` `-text` `-badge` `-sub`). */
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
  /** Base hue C — icon square, selected outline, charts. */
  base: string
  /** Light tint fill (C mixed 84% toward white). */
  bgClass: `bg-${OutcomeColorToken}-bg`
  /** Kept so existing class maps stay valid; v11 tiles have no border. */
  borderClass: `border-${OutcomeColorToken}-border`
  /** Label colour — C darkened 55%. */
  textClass: `text-${OutcomeColorToken}-text`
  /** Hint / sub-text colour — C darkened 30%. */
  hintClass: `text-${OutcomeColorToken}-sub`
  /** Solid badge / history-dot fill (base hue). */
  fillClass: `bg-${OutcomeColorToken}-badge`
  badgeClass: `bg-${OutcomeColorToken}-badge`
  /** CSS variable for charts / history markers — base hue. */
  cssVar: `var(--${OutcomeColorToken})`
  bgVar: `var(--${OutcomeColorToken}-bg)`
  hoverVar: `var(--${OutcomeColorToken}-hover)`
  activeVar: `var(--${OutcomeColorToken}-active)`
  borderVar: `var(--${OutcomeColorToken}-border)`
  textVar: `var(--${OutcomeColorToken}-text)`
  hintVar: `var(--${OutcomeColorToken}-sub)`
  badgeVar: `var(--${OutcomeColorToken}-badge)`
  icon: LucideIcon
  /** v11 tiles are never solid fills. */
  solid: boolean
  hexBase: string
  /** Light-mode tint bg. Palette tests only. */
  hexLight: string
  hexHover: string
  hexActive: string
  hexBorder: string
  hexText: string
  hexHint: string
  hexBadge: string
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

function v11(
  token: OutcomeColorToken,
  icon: LucideIcon,
  hexBase: string,
  hexLight: string,
  hexHover: string,
  hexActive: string,
  hexText: string,
  hexHint: string,
): OutcomeStyleDef {
  return {
    base: hexBase,
    bgClass: `bg-${token}-bg`,
    borderClass: `border-${token}-border`,
    textClass: `text-${token}-text`,
    hintClass: `text-${token}-sub`,
    fillClass: `bg-${token}-badge`,
    badgeClass: `bg-${token}-badge`,
    cssVar: `var(--${token})`,
    bgVar: `var(--${token}-bg)`,
    hoverVar: `var(--${token}-hover)`,
    activeVar: `var(--${token}-active)`,
    borderVar: `var(--${token}-border)`,
    textVar: `var(--${token}-text)`,
    hintVar: `var(--${token}-sub)`,
    badgeVar: `var(--${token}-badge)`,
    icon,
    solid: false,
    hexBase,
    hexLight,
    hexHover,
    hexActive,
    hexBorder: hexLight,
    hexText,
    hexHint,
    hexBadge: hexBase.toLowerCase(),
  }
}

/**
 * v11 flat style + one icon per outcome. Defined once — used by
 * picker, historique chips, settings, activity dots, analytics.
 * Legacy outcomes (hidden unless re-enabled) use the Autre base.
 */
export const OUTCOME_STYLE: Record<string, OutcomeStyleDef> = {
  recall: v11('outcome-recall', Clock, '#F59E0B', '#fdefd7', '#fce5bf', '#fbdeac', '#6e4704', '#ab6e07'),
  postpone: v11('outcome-recall', Clock, '#F59E0B', '#fdefd7', '#fce5bf', '#fbdeac', '#6e4704', '#ab6e07'),
  hesitant: v11('outcome-hesitant', CircleHelp, '#FB7185', '#fee8eb', '#fddadf', '#fdced5', '#70323b', '#af4f5d'),
  cancelled: v11('outcome-cancelled', X, '#EF4444', '#fce1e1', '#facece', '#f9bfbf', '#6b1e1e', '#a72f2f'),
  price_refuse: v11('outcome-price-refuse', Tag, '#D946EF', '#f8e1fc', '#f5cefa', '#f2c0f9', '#611f6b', '#9731a7'),
  delivery_refuse: v11('outcome-delivery-refuse', Truck, '#A8A29E', '#f1f0ef', '#e8e6e5', '#e1dfde', '#4b4847', '#75716e'),
  out_of_zone: v11('outcome-out-of-zone', MapPin, '#A8A29E', '#f1f0ef', '#e8e6e5', '#e1dfde', '#4b4847', '#75716e'),
  product_unavailable: v11('outcome-stockout', Package, '#A8A29E', '#f1f0ef', '#e8e6e5', '#e1dfde', '#4b4847', '#75716e'),
  no_answer: v11('outcome-no-answer', Phone, '#FACC15', '#fef6d9', '#fdf1c2', '#fdedaf', '#705b09', '#af8e0e'),
  busy: v11('outcome-busy', Hourglass, '#FB923C', '#feeddf', '#fde2cc', '#fdd9bc', '#70411a', '#af662a'),
  phone_off: v11('outcome-phone-off', PhoneOff, '#94A3B8', '#edf0f3', '#e3e7ec', '#dadfe6', '#424952', '#677280'),
  rejected: v11('outcome-rejected', PhoneMissed, '#A8A29E', '#f1f0ef', '#e8e6e5', '#e1dfde', '#4b4847', '#75716e'),
  fake_number: v11('outcome-wrong-number', Hash, '#F43F5E', '#fde0e5', '#fccdd5', '#fbbdc8', '#6d1c2a', '#aa2c41'),
  wrong_number: v11('outcome-wrong-number', Hash, '#F43F5E', '#fde0e5', '#fccdd5', '#fbbdc8', '#6d1c2a', '#aa2c41'),
  duplicate: v11('outcome-duplicate', Copy, '#EC4899', '#fbe1ee', '#facfe4', '#f8c0dc', '#6a2044', '#a5326b'),
  disqualified: v11('outcome-disqualified', Ban, '#71717A', '#e8e8e9', '#dadadc', '#ceced1', '#323236', '#4f4f55'),
  do_not_call: v11('outcome-do-not-call', BellOff, '#991B1B', '#eedada', '#e4c3c3', '#dcb1b1', '#440c0c', '#6b1212'),
  other: v11('outcome-other', MessageSquare, '#A8A29E', '#f1f0ef', '#e8e6e5', '#e1dfde', '#4b4847', '#75716e'),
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
 * Resolve v11 colour + icon for an outcome.
 * Built-ins use {@link OUTCOME_STYLE}; custom outcomes may set `rule.styleKey`.
 */
export function outcomeStyle(outcome: string, rule?: OutcomeEffectRule): OutcomeStyleDef {
  const key = normalizeOutcomeKey(outcome)
  if (OUTCOME_STYLE[key]) return OUTCOME_STYLE[key]!
  const override = rule?.styleKey ? normalizeOutcomeKey(rule.styleKey) : ''
  if (override && OUTCOME_STYLE[override]) return OUTCOME_STYLE[override]!
  return OUTCOME_STYLE.other!
}
