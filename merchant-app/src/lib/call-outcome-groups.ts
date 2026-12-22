/**
 * Call-outcome colouring — shared by the queue picker, settings « Résultats »,
 * order Historique, activity dots, and analytics bars.
 *
 * v9: tint bg · solid badge · darker label + one Lucide icon per outcome
 * ({@link OUTCOME_STYLE}). Group ids stay for layout only.
 * Outcome colours are problem hues only — never green, blue or purple.
 * Green (`success`) is reserved for the Confirmer CTA.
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

/** CSS colour token id (maps to `--outcome-*` / `-bg` `-border` `-text` `-badge` `-sub`). */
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
  /** Light tint fill. */
  bgClass: `bg-${OutcomeColorToken}-bg`
  /** 1 px inset / chip border. */
  borderClass: `border-${OutcomeColorToken}-border`
  /** Label colour — darker shade of the base. */
  textClass: `text-${OutcomeColorToken}-text`
  /** Hint / sub-text colour. */
  hintClass: `text-${OutcomeColorToken}-sub`
  /** Solid badge / history-dot fill (base hue). */
  fillClass: `bg-${OutcomeColorToken}-badge` | `bg-outcome-do-not-call`
  badgeClass: `bg-${OutcomeColorToken}-badge`
  /** CSS variable for charts / history markers — badge hue. */
  cssVar: `var(--${OutcomeColorToken})`
  bgVar: `var(--${OutcomeColorToken}-bg)`
  borderVar: `var(--${OutcomeColorToken}-border)`
  textVar: `var(--${OutcomeColorToken}-text)`
  hintVar: `var(--${OutcomeColorToken}-sub)`
  badgeVar: `var(--${OutcomeColorToken}-badge)`
  icon: LucideIcon
  /** Solid tile (Ne pas appeler): bg = base, white label. */
  solid: boolean
  /** Light-mode tint bg. Palette tests only. */
  hexLight: string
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

function v9(
  token: OutcomeColorToken,
  icon: LucideIcon,
  hexLight: string,
  hexBorder: string,
  hexText: string,
  hexHint: string,
  hexBadge: string,
  opts?: { solid?: boolean; fillClass?: OutcomeStyleDef['fillClass'] },
): OutcomeStyleDef {
  return {
    bgClass: `bg-${token}-bg`,
    borderClass: `border-${token}-border`,
    textClass: `text-${token}-text`,
    hintClass: `text-${token}-sub`,
    fillClass: opts?.fillClass ?? `bg-${token}-badge`,
    badgeClass: `bg-${token}-badge`,
    cssVar: `var(--${token})`,
    bgVar: `var(--${token}-bg)`,
    borderVar: `var(--${token}-border)`,
    textVar: `var(--${token}-text)`,
    hintVar: `var(--${token}-sub)`,
    badgeVar: `var(--${token}-badge)`,
    icon,
    solid: Boolean(opts?.solid),
    hexLight,
    hexBorder,
    hexText,
    hexHint,
    hexBadge,
  }
}

/** Muted grey for disabled legacy outcomes (history / settings only). */
const LEGACY_GREY = {
  hexLight: '#f3f3f4',
  hexBorder: '#dbdbde',
  hexText: '#58585d',
  hexHint: '#888890',
  hexBadge: '#a1a1aa',
} as const

/**
 * v9 badge · tint · label + one icon per outcome. Defined once — used by
 * picker, historique chips, settings, activity dots, analytics.
 */
export const OUTCOME_STYLE: Record<string, OutcomeStyleDef> = {
  recall: v9('outcome-recall', Clock, '#f3ece1', '#dbc3a0', '#583503', '#885305', '#a16207'),
  postpone: v9('outcome-recall', Clock, '#f3ece1', '#dbc3a0', '#583503', '#885305', '#a16207'),
  hesitant: v9('outcome-hesitant', CircleHelp, '#feedf0', '#fdc9d0', '#8a3e49', '#d56071', '#fb7185'),
  cancelled: v9('outcome-cancelled', X, '#f7e2e7', '#e6a4b4', '#680921', '#a10f33', '#be123c'),
  price_refuse: v9(
    'outcome-price-refuse',
    Tag,
    '#f3e3e9',
    '#d9a6bb',
    '#560c2a',
    '#851341',
    '#9d174d',
  ),
  delivery_refuse: v9(
    'outcome-delivery-refuse',
    Truck,
    LEGACY_GREY.hexLight,
    LEGACY_GREY.hexBorder,
    LEGACY_GREY.hexText,
    LEGACY_GREY.hexHint,
    LEGACY_GREY.hexBadge,
  ),
  out_of_zone: v9(
    'outcome-out-of-zone',
    MapPin,
    LEGACY_GREY.hexLight,
    LEGACY_GREY.hexBorder,
    LEGACY_GREY.hexText,
    LEGACY_GREY.hexHint,
    LEGACY_GREY.hexBadge,
  ),
  product_unavailable: v9(
    'outcome-stockout',
    Package,
    LEGACY_GREY.hexLight,
    LEGACY_GREY.hexBorder,
    LEGACY_GREY.hexText,
    LEGACY_GREY.hexHint,
    LEGACY_GREY.hexBadge,
  ),
  no_answer: v9('outcome-no-answer', Phone, '#fcf5e1', '#f7e2a1', '#806204', '#c69806', '#eab308'),
  busy: v9('outcome-busy', Hourglass, '#feeee3', '#fcc9a6', '#883f0c', '#d36112', '#f97316'),
  phone_off: v9('outcome-phone-off', PhoneOff, '#eeeded', '#cbc9c7', '#423e3b', '#66605b', '#78716c'),
  rejected: v9(
    'outcome-rejected',
    PhoneMissed,
    LEGACY_GREY.hexLight,
    LEGACY_GREY.hexBorder,
    LEGACY_GREY.hexText,
    LEGACY_GREY.hexHint,
    LEGACY_GREY.hexBadge,
  ),
  fake_number: v9(
    'outcome-wrong-number',
    Hash,
    '#fae4e4',
    '#f1acac',
    '#791414',
    '#bb2020',
    '#dc2626',
  ),
  wrong_number: v9(
    'outcome-wrong-number',
    Hash,
    '#fae4e4',
    '#f1acac',
    '#791414',
    '#bb2020',
    '#dc2626',
  ),
  duplicate: v9('outcome-duplicate', Copy, '#fae5ee', '#f1accb', '#781541', '#ba2165', '#db2777'),
  disqualified: v9(
    'outcome-disqualified',
    Ban,
    '#e7e7e8',
    '#b6b6b8',
    '#222226',
    '#35353b',
    '#3f3f46',
  ),
  do_not_call: v9(
    'outcome-do-not-call',
    BellOff,
    '#7f1d1d',
    '#7f1d1d',
    '#ffffff',
    '#f3d0d0',
    '#7f1d1d',
    { solid: true, fillClass: 'bg-outcome-do-not-call' },
  ),
  other: v9('outcome-other', MessageSquare, '#f4f3f3', '#dddbda', '#5c5956', '#8e8986', '#a8a29e'),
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
 * Resolve v9 colour + icon for an outcome.
 * Built-ins use {@link OUTCOME_STYLE}; custom outcomes may set `rule.styleKey`.
 */
export function outcomeStyle(outcome: string, rule?: OutcomeEffectRule): OutcomeStyleDef {
  const key = normalizeOutcomeKey(outcome)
  if (OUTCOME_STYLE[key]) return OUTCOME_STYLE[key]!
  const override = rule?.styleKey ? normalizeOutcomeKey(rule.styleKey) : ''
  if (override && OUTCOME_STYLE[override]) return OUTCOME_STYLE[override]!
  return OUTCOME_STYLE.other!
}
