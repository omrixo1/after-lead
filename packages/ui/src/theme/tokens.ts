/**
 * Design tokens JS — Shopify admin 2026 (docs/design/style-spec-shopify-2026.md).
 * CSS vars live in merchant-app/src/index.css + surfaces.css; classes below are
 * the canonical Tailwind presentation.
 */

export const typo = {
  pageTitle: 'text-page-title text-foreground',
  sectionTitle: 'text-heading-md text-foreground',
  body: 'text-body-md text-foreground',
  secondary: 'text-body-md text-muted-foreground',
  meta: 'text-body-sm text-muted-foreground',
  tableHeader: 'text-th text-[#4a4a4a] dark:text-[#a3a3a3]',
  button: 'text-button',
  badge: 'text-badge',
  mono: 'font-mono nums',
  nums: 'nums',
} as const

export const surface = {
  /** surface-0: app frame + sidebar. */
  frame: 'bg-surface-0',
  /** surface-1: page / main panel background. */
  page: 'bg-surface-1',
  /**
   * Card §5: radius 20, no border, card shadow.
   */
  card: 'rounded-[20px] border-0 bg-surface-2 p-4 shadow-card',
  cardFlat: 'rounded-[20px] border-0 bg-surface-2',
  /** Inner tile §5: radius 12, surface-secondary, no border/shadow. */
  cardSubtle: 'rounded-xl border-0 bg-surface-secondary p-3 shadow-none',
  /** Popover / menu §5: radius 16, pop shadow. */
  overlay: 'rounded-2xl bg-popover shadow-pop',
  inset: 'bg-surface-secondary',
  divider: 'border-surface-border-subtle',
} as const

export const space = {
  scale: [4, 8, 12, 16, 24, 32] as const,
} as const

export const control = {
  /** Buttons / icon buttons — 28px pill. */
  height: 'h-7',
  heightCompact: 'h-7',
  radius: 'rounded-full',
  radiusPill: 'rounded-full',
  radiusBadge: 'rounded-lg',
  radiusCard: 'rounded-[20px]',
  radiusPanel: 'rounded-2xl',
  radiusNav: 'rounded-[13px]',
} as const

/** 8 pastels accessibles — teinte dérivée du hash du nom. */
export const AVATAR_HUES = [
  { bg: 'bg-rose-100 dark:bg-rose-950/50', text: 'text-rose-700 dark:text-rose-300', ring: 'ring-rose-400/70' },
  { bg: 'bg-orange-100 dark:bg-orange-950/50', text: 'text-orange-700 dark:text-orange-300', ring: 'ring-orange-400/70' },
  { bg: 'bg-amber-100 dark:bg-amber-950/50', text: 'text-amber-800 dark:text-amber-300', ring: 'ring-amber-400/70' },
  { bg: 'bg-lime-100 dark:bg-lime-950/50', text: 'text-lime-800 dark:text-lime-300', ring: 'ring-lime-500/70' },
  { bg: 'bg-emerald-100 dark:bg-emerald-950/50', text: 'text-emerald-800 dark:text-emerald-300', ring: 'ring-emerald-400/70' },
  { bg: 'bg-sky-100 dark:bg-sky-950/50', text: 'text-sky-800 dark:text-sky-300', ring: 'ring-sky-400/70' },
  { bg: 'bg-violet-100 dark:bg-violet-950/50', text: 'text-violet-800 dark:text-violet-300', ring: 'ring-violet-400/70' },
  { bg: 'bg-fuchsia-100 dark:bg-fuchsia-950/50', text: 'text-fuchsia-800 dark:text-fuchsia-300', ring: 'ring-fuchsia-400/70' },
] as const

export type AvatarHue = (typeof AVATAR_HUES)[number]

export function hashAvatarHue(name: string): AvatarHue {
  let h = 0
  const s = name.trim().toLowerCase() || '?'
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return AVATAR_HUES[h % AVATAR_HUES.length]!
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase()
}

/**
 * Soft status pill tones — Shopify 2026 §4.
 * Every badge renders with a 12px icon / 6px dot (StatusPill).
 */
export type SoftTone =
  | 'amber'
  | 'blue'
  | 'violet'
  | 'indigo'
  | 'sky'
  | 'cyan'
  | 'green'
  | 'emerald'
  | 'red'
  | 'orange'
  | 'rose'
  | 'slate'
  | 'stone'
  | 'teal'
  | 'neutral'
  | 'attention'
  | 'info'
  | 'success'
  | 'critical'
  | 'warning'
  | 'caution'
  | 'ai'
  | 'readonly'

type SoftToneClasses = {
  wrap: string
  /** Interactive badge hover — own-tone soft-hover token, 120 ms. */
  hover: string
  /** Interactive badge pressed — one step past hover. */
  active: string
  /** Menu open (Radix data-state=open) — same step as hover. */
  open: string
  /** Interactive badge focus-visible ring in the tone. */
  focus: string
  dot: string
}

const NEUTRAL: SoftToneClasses = {
  wrap: 'border-transparent bg-neutral-soft text-neutral-strong',
  hover: 'hover:bg-neutral-soft-hover',
  active: 'active:bg-neutral-soft-active',
  open: 'data-[state=open]:bg-neutral-soft-hover',
  focus: 'focus-visible:ring-2 focus-visible:ring-neutral-strong/35',
  dot: 'bg-neutral-strong',
}
const WARNING: SoftToneClasses = {
  wrap: 'border-transparent bg-warning-soft text-warning-strong',
  hover: 'hover:bg-warning-soft-hover',
  active: 'active:bg-warning-soft-active',
  open: 'data-[state=open]:bg-warning-soft-hover',
  focus: 'focus-visible:ring-2 focus-visible:ring-warning-strong/40',
  dot: 'bg-warning-strong',
}
const CAUTION: SoftToneClasses = {
  wrap: 'border-transparent bg-caution-soft text-caution-strong',
  hover: 'hover:bg-caution-soft-hover',
  active: 'active:bg-caution-soft-active',
  open: 'data-[state=open]:bg-caution-soft-hover',
  focus: 'focus-visible:ring-2 focus-visible:ring-caution-strong/40',
  dot: 'bg-caution-strong',
}
const INFO: SoftToneClasses = {
  wrap: 'border-transparent bg-info-soft text-info-strong',
  hover: 'hover:bg-info-soft-hover',
  active: 'active:bg-info-soft-active',
  open: 'data-[state=open]:bg-info-soft-hover',
  focus: 'focus-visible:ring-2 focus-visible:ring-info-strong/40',
  dot: 'bg-info-strong',
}
const SUCCESS: SoftToneClasses = {
  wrap: 'border-transparent bg-success-soft text-success-strong',
  hover: 'hover:bg-success-soft-hover',
  active: 'active:bg-success-soft-active',
  open: 'data-[state=open]:bg-success-soft-hover',
  focus: 'focus-visible:ring-2 focus-visible:ring-success-strong/40',
  dot: 'bg-success-strong',
}
const AI: SoftToneClasses = {
  wrap: 'border-transparent bg-ai-soft text-ai-strong',
  hover: 'hover:bg-ai-soft-hover',
  active: 'active:bg-ai-soft-active',
  open: 'data-[state=open]:bg-ai-soft-hover',
  focus: 'focus-visible:ring-2 focus-visible:ring-ai-strong/40',
  dot: 'bg-ai-strong',
}
const CRITICAL: SoftToneClasses = {
  wrap: 'border-transparent bg-critical-soft text-critical-strong',
  hover: 'hover:bg-critical-soft-hover',
  active: 'active:bg-critical-soft-active',
  open: 'data-[state=open]:bg-critical-soft-hover',
  focus: 'focus-visible:ring-2 focus-visible:ring-critical-strong/40',
  dot: 'bg-critical-strong',
}

export const softTone: Record<SoftTone, SoftToneClasses> = {
  /** neutral — Livrée, Imprimée, Réimprimée */
  neutral: NEUTRAL,
  slate: NEUTRAL,
  stone: NEUTRAL,
  /** warning — En attente, Paiement en attente */
  attention: WARNING,
  amber: WARNING,
  orange: WARNING,
  warning: WARNING,
  /** caution — À étiqueter, Adresse incomplète, Attente colis */
  caution: CAUTION,
  rose: CAUTION,
  /** info — Expédiée, En livraison, En cours */
  info: INFO,
  blue: INFO,
  sky: INFO,
  cyan: INFO,
  indigo: INFO,
  /** ai / violet — Hésitant (confirmation outcome), AI-assisted flags */
  ai: AI,
  /** violet kept as caution alias for address / print flags */
  violet: CAUTION,
  teal: INFO,
  /** success — Confirmée, Payée/Encaissée */
  success: SUCCESS,
  green: SUCCESS,
  emerald: SUCCESS,
  /** critical — Annulée, Retour, En retard */
  critical: CRITICAL,
  red: CRITICAL,
  /** read-only — "Pas appelé" style hints */
  readonly: {
    wrap: 'border-transparent bg-transparent font-normal text-content-secondary',
    hover: 'hover:bg-neutral-soft-hover',
    active: 'active:bg-neutral-soft-active',
    open: 'data-[state=open]:bg-neutral-soft-hover',
    focus: 'focus-visible:ring-2 focus-visible:ring-neutral-strong/35',
    dot: 'bg-neutral-strong',
  },
}

/**
 * Map registre lifecycle → soft tone (Shopify §4).
 * Progress glyph: {@link LIFECYCLE_PROGRESS}.
 */
export const LIFECYCLE_SOFT_TONE: Record<string, SoftTone> = {
  PENDING: 'warning',
  POSTPONED: 'warning',
  CONFIRMED: 'info',
  AWAITING_STOCK: 'caution',
  AWAITING_PARCEL: 'caution',
  PACKING: 'info',
  PREPARING: 'info',
  READY: 'info',
  READY_TO_SHIP: 'info',
  SHIPPED: 'info',
  OUT_FOR_DELIVERY: 'info',
  DELIVERY_FAILED: 'caution',
  DELIVERED: 'success',
  PAID: 'neutral',
  CANCELLED: 'neutral',
  RETURN_IN_TRANSIT: 'warning',
  RETURNED: 'neutral',
  UNREACHABLE: 'neutral',
  AT_FULFILLMENT: 'info',
  ON_HOLD: 'info',
  PARTIALLY_DELIVERED: 'info',
  LOST: 'neutral',
  STORE_PICKUP: 'info',
  RETURN_REQUESTED: 'warning',
  EXCHANGE_REQUESTED: 'warning',
  RETURN_QC: 'caution',
  ACTIVE: 'success',
  DRAFT: 'info',
  ARCHIVED: 'neutral',
  DISABLED: 'neutral',
  CONNECTED: 'success',
  ERROR: 'critical',
  OPEN: 'info',
  CLOSED: 'neutral',
  HANDED_OVER: 'info',
  DONE: 'success',
}

/** Lifecycle progress for StatusPill (incomplete ring / partial stripe / filled). */
export type LifecycleProgress = 'incomplete' | 'partial' | 'complete'

export const LIFECYCLE_PROGRESS: Record<string, LifecycleProgress> = {
  PENDING: 'incomplete',
  POSTPONED: 'incomplete',
  AWAITING_STOCK: 'incomplete',
  AWAITING_PARCEL: 'incomplete',
  ON_HOLD: 'incomplete',
  CONFIRMED: 'partial',
  PACKING: 'partial',
  PREPARING: 'partial',
  AT_FULFILLMENT: 'partial',
  READY: 'partial',
  READY_TO_SHIP: 'partial',
  SHIPPED: 'partial',
  OUT_FOR_DELIVERY: 'partial',
  DELIVERY_FAILED: 'partial',
  RETURN_IN_TRANSIT: 'partial',
  RETURN_REQUESTED: 'partial',
  EXCHANGE_REQUESTED: 'partial',
  RETURN_QC: 'partial',
  PARTIALLY_DELIVERED: 'partial',
  STORE_PICKUP: 'partial',
  DELIVERED: 'complete',
  PAID: 'complete',
  RETURNED: 'complete',
  CANCELLED: 'complete',
  UNREACHABLE: 'complete',
  LOST: 'complete',
  ACTIVE: 'complete',
  DRAFT: 'incomplete',
  ARCHIVED: 'complete',
  DISABLED: 'complete',
  CONNECTED: 'complete',
  ERROR: 'complete',
  OPEN: 'incomplete',
  CLOSED: 'complete',
  HANDED_OVER: 'partial',
  DONE: 'complete',
}

/** Statuses whose label uses secondary text on a neutral pill. */
export const LIFECYCLE_MUTED = new Set<string>(['CANCELLED', 'UNREACHABLE', 'LOST', 'ARCHIVED', 'DISABLED'])
