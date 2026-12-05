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
  tableHeader: 'text-th text-ink-secondary',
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
   * Card §5: radius 20, no border, card shadow, padding 16.
   */
  card: 'rounded-[20px] border-0 bg-surface p-4 shadow-card',
  cardFlat: 'rounded-[20px] border-0 bg-surface',
  /** Inner tile §5: radius 12, surface-secondary, no border/shadow. */
  cardSubtle: 'rounded-xl border-0 bg-surface-secondary p-3 shadow-none',
  /** Popover / menu §5: radius 16, pop shadow. */
  overlay: 'rounded-2xl bg-popover shadow-pop',
  inset: 'bg-surface-secondary',
  divider: 'border-subtle',
  fill: 'bg-fill',
  fillHover: 'bg-fill-hover',
  fillActive: 'bg-fill-active',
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
  | 'readonly'

export const softTone: Record<SoftTone, { wrap: string; dot: string }> = {
  /** neutral — Livrée, Imprimée, Réimprimée */
  neutral: { wrap: 'border-transparent bg-tone-neutral text-tone-neutral-fg', dot: 'bg-tone-neutral-fg' },
  slate: { wrap: 'border-transparent bg-tone-neutral text-tone-neutral-fg', dot: 'bg-tone-neutral-fg' },
  stone: { wrap: 'border-transparent bg-tone-neutral text-tone-neutral-fg', dot: 'bg-tone-neutral-fg' },
  /** warning — En attente, Paiement en attente */
  attention: { wrap: 'border-transparent bg-tone-warning text-tone-warning-fg', dot: 'bg-tone-warning-fg' },
  amber: { wrap: 'border-transparent bg-tone-warning text-tone-warning-fg', dot: 'bg-tone-warning-fg' },
  orange: { wrap: 'border-transparent bg-tone-warning text-tone-warning-fg', dot: 'bg-tone-warning-fg' },
  warning: { wrap: 'border-transparent bg-tone-warning text-tone-warning-fg', dot: 'bg-tone-warning-fg' },
  /** caution — À étiqueter, Adresse incomplète, Attente colis */
  caution: { wrap: 'border-transparent bg-tone-caution text-tone-caution-fg', dot: 'bg-tone-caution-fg' },
  /** rose alias kept for legacy callers — maps to critical (Annulée/Retour), not caution */
  rose: { wrap: 'border-transparent bg-tone-critical text-tone-critical-fg', dot: 'bg-tone-critical-fg' },
  /** info — Expédiée, En livraison, En cours */
  info: { wrap: 'border-transparent bg-tone-info text-tone-info-fg', dot: 'bg-tone-info-fg' },
  blue: { wrap: 'border-transparent bg-tone-info text-tone-info-fg', dot: 'bg-tone-info-fg' },
  sky: { wrap: 'border-transparent bg-tone-info text-tone-info-fg', dot: 'bg-tone-info-fg' },
  cyan: { wrap: 'border-transparent bg-tone-info text-tone-info-fg', dot: 'bg-tone-info-fg' },
  indigo: { wrap: 'border-transparent bg-tone-info text-tone-info-fg', dot: 'bg-tone-info-fg' },
  violet: { wrap: 'border-transparent bg-tone-caution text-tone-caution-fg', dot: 'bg-tone-caution-fg' },
  teal: { wrap: 'border-transparent bg-tone-info text-tone-info-fg', dot: 'bg-tone-info-fg' },
  /** success — Confirmée, Payée/Encaissée */
  success: { wrap: 'border-transparent bg-tone-success text-tone-success-fg', dot: 'bg-tone-success-fg' },
  green: { wrap: 'border-transparent bg-tone-success text-tone-success-fg', dot: 'bg-tone-success-fg' },
  emerald: { wrap: 'border-transparent bg-tone-success text-tone-success-fg', dot: 'bg-tone-success-fg' },
  /** critical — Annulée, Retour, En retard */
  critical: { wrap: 'border-transparent bg-tone-critical text-tone-critical-fg', dot: 'bg-tone-critical-fg' },
  red: { wrap: 'border-transparent bg-tone-critical text-tone-critical-fg', dot: 'bg-tone-critical-fg' },
  /** read-only — "Pas appelé" style hints */
  readonly: {
    wrap: 'border-transparent bg-transparent font-normal text-ink-secondary',
    dot: 'bg-ink-secondary',
  },
}

/** Map registre lifecycle → soft tone (source unique, §4 table). */
export const LIFECYCLE_SOFT_TONE: Record<string, SoftTone> = {
  PENDING: 'warning',
  POSTPONED: 'warning',
  CONFIRMED: 'success',
  AWAITING_STOCK: 'caution',
  AWAITING_PARCEL: 'caution',
  PACKING: 'caution', // À étiqueter
  PREPARING: 'info',
  READY: 'caution',
  READY_TO_SHIP: 'caution', // Prêt à expédier / À étiqueter family
  SHIPPED: 'info',
  OUT_FOR_DELIVERY: 'info',
  DELIVERY_FAILED: 'critical',
  DELIVERED: 'neutral', // Livrée = neutral + green dot
  PAID: 'success',
  CANCELLED: 'critical',
  RETURN_IN_TRANSIT: 'critical',
  RETURNED: 'critical',
  UNREACHABLE: 'caution',
  AT_FULFILLMENT: 'info',
  ON_HOLD: 'neutral',
  ACTIVE: 'success',
  DISABLED: 'neutral',
  CONNECTED: 'success',
  ERROR: 'critical',
  OPEN: 'info',
  CLOSED: 'neutral',
  HANDED_OVER: 'info',
  DONE: 'success',
  /** Print state badges (Imprimée / Réimprimée) */
  PRINTED: 'neutral',
  REPRINTED: 'neutral',
  LATE: 'critical',
  ADDRESS_INCOMPLETE: 'caution',
}
