/**
 * Design tokens JS — Shopify admin 2026 (docs/design/style-spec-shopify-2026.md).
 * CSS vars live in merchant-app/src/index.css + surfaces.css; classes below are
 * the canonical Tailwind presentation.
 */

export const typo = {
  pageTitle: 'text-[14px] leading-5 font-semibold tracking-[-0.13px] text-foreground',
  sectionTitle: 'text-[13px] leading-4 font-semibold tracking-[-0.13px] text-foreground',
  body: 'text-[13px] leading-5 font-normal tracking-[-0.13px] text-foreground',
  secondary: 'text-[13px] leading-5 font-normal tracking-[-0.13px] text-muted-foreground',
  meta: 'text-[12px] leading-4 font-normal tracking-[-0.12px] text-muted-foreground',
  tableHeader: 'text-[12px] leading-[31px] font-medium tracking-[-0.12px] text-[#4a4a4a] dark:text-[#a3a3a3]',
  button: 'text-[12px] leading-4 font-medium tracking-[-0.12px]',
  badge: 'text-[12px] leading-[18px] font-medium tracking-[-0.12px]',
  mono: 'font-mono tabular-nums',
  nums: 'tabular-nums [font-feature-settings:"tnum"]',
} as const

export const surface = {
  /** surface-0: app frame + sidebar. */
  frame: 'bg-surface-0',
  /** surface-1: page / main panel background. */
  page: 'bg-surface-1',
  /**
   * Card §5: radius 20, no border, card shadow.
   */
  card: 'rounded-[20px] bg-card p-4 shadow-card',
  cardFlat: 'rounded-[20px] bg-card',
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
  | 'readonly'

export const softTone: Record<SoftTone, { wrap: string; dot: string }> = {
  /** neutral — Livrée, Imprimée, Réimprimée */
  neutral: {
    wrap: 'border-transparent bg-black/[0.08] text-[#4a4a4a] dark:bg-white/10 dark:text-[#d4d4d4]',
    dot: 'bg-[#4a4a4a] dark:bg-[#d4d4d4]',
  },
  slate: {
    wrap: 'border-transparent bg-black/[0.08] text-[#4a4a4a] dark:bg-white/10 dark:text-[#d4d4d4]',
    dot: 'bg-[#4a4a4a] dark:bg-[#d4d4d4]',
  },
  stone: {
    wrap: 'border-transparent bg-black/[0.08] text-[#4a4a4a] dark:bg-white/10 dark:text-[#d4d4d4]',
    dot: 'bg-[#4a4a4a] dark:bg-[#d4d4d4]',
  },
  /** warning — En attente, Paiement en attente */
  attention: {
    wrap: 'border-transparent bg-[#ffbf80] text-[#6f2e01] dark:bg-[#5c2d08] dark:text-[#ffbf80]',
    dot: 'bg-[#6f2e01] dark:bg-[#ffbf80]',
  },
  amber: {
    wrap: 'border-transparent bg-[#ffbf80] text-[#6f2e01] dark:bg-[#5c2d08] dark:text-[#ffbf80]',
    dot: 'bg-[#6f2e01] dark:bg-[#ffbf80]',
  },
  orange: {
    wrap: 'border-transparent bg-[#ffbf80] text-[#6f2e01] dark:bg-[#5c2d08] dark:text-[#ffbf80]',
    dot: 'bg-[#6f2e01] dark:bg-[#ffbf80]',
  },
  warning: {
    wrap: 'border-transparent bg-[#ffbf80] text-[#6f2e01] dark:bg-[#5c2d08] dark:text-[#ffbf80]',
    dot: 'bg-[#6f2e01] dark:bg-[#ffbf80]',
  },
  /** caution — À étiqueter, Adresse incomplète, Attente colis */
  caution: {
    wrap: 'border-transparent bg-[#ffe45c] text-[#574100] dark:bg-[#4d3d00] dark:text-[#ffe45c]',
    dot: 'bg-[#574100] dark:bg-[#ffe45c]',
  },
  rose: {
    wrap: 'border-transparent bg-[#ffe45c] text-[#574100] dark:bg-[#4d3d00] dark:text-[#ffe45c]',
    dot: 'bg-[#574100] dark:bg-[#ffe45c]',
  },
  /** info — Expédiée, En livraison, En cours */
  info: {
    wrap: 'border-transparent bg-[#8ce1f8] text-[#01596f] dark:bg-[#0b4a5c] dark:text-[#8ce1f8]',
    dot: 'bg-[#01596f] dark:bg-[#8ce1f8]',
  },
  blue: {
    wrap: 'border-transparent bg-[#8ce1f8] text-[#01596f] dark:bg-[#0b4a5c] dark:text-[#8ce1f8]',
    dot: 'bg-[#01596f] dark:bg-[#8ce1f8]',
  },
  sky: {
    wrap: 'border-transparent bg-[#8ce1f8] text-[#01596f] dark:bg-[#0b4a5c] dark:text-[#8ce1f8]',
    dot: 'bg-[#01596f] dark:bg-[#8ce1f8]',
  },
  cyan: {
    wrap: 'border-transparent bg-[#8ce1f8] text-[#01596f] dark:bg-[#0b4a5c] dark:text-[#8ce1f8]',
    dot: 'bg-[#01596f] dark:bg-[#8ce1f8]',
  },
  indigo: {
    wrap: 'border-transparent bg-[#8ce1f8] text-[#01596f] dark:bg-[#0b4a5c] dark:text-[#8ce1f8]',
    dot: 'bg-[#01596f] dark:bg-[#8ce1f8]',
  },
  violet: {
    wrap: 'border-transparent bg-[#8ce1f8] text-[#01596f] dark:bg-[#0b4a5c] dark:text-[#8ce1f8]',
    dot: 'bg-[#01596f] dark:bg-[#8ce1f8]',
  },
  teal: {
    wrap: 'border-transparent bg-[#8ce1f8] text-[#01596f] dark:bg-[#0b4a5c] dark:text-[#8ce1f8]',
    dot: 'bg-[#01596f] dark:bg-[#8ce1f8]',
  },
  /** success — Confirmée, Payée/Encaissée */
  success: {
    wrap: 'border-transparent bg-[#b3f782] text-[#214b03] dark:bg-[#24470b] dark:text-[#b3f782]',
    dot: 'bg-[#214b03] dark:bg-[#b3f782]',
  },
  green: {
    wrap: 'border-transparent bg-[#b3f782] text-[#214b03] dark:bg-[#24470b] dark:text-[#b3f782]',
    dot: 'bg-[#214b03] dark:bg-[#b3f782]',
  },
  emerald: {
    wrap: 'border-transparent bg-[#b3f782] text-[#214b03] dark:bg-[#24470b] dark:text-[#b3f782]',
    dot: 'bg-[#214b03] dark:bg-[#b3f782]',
  },
  /** critical — Annulée, Retour, En retard */
  critical: {
    wrap: 'border-transparent bg-[#ffd0cc] text-[#7e100c] dark:bg-[#5c1512] dark:text-[#ffd0cc]',
    dot: 'bg-[#7e100c] dark:bg-[#ffd0cc]',
  },
  red: {
    wrap: 'border-transparent bg-[#ffd0cc] text-[#7e100c] dark:bg-[#5c1512] dark:text-[#ffd0cc]',
    dot: 'bg-[#7e100c] dark:bg-[#ffd0cc]',
  },
  /** read-only — "Pas appelé" style hints */
  readonly: {
    wrap: 'border-transparent bg-transparent font-normal text-[#4a4a4a] dark:text-[#a3a3a3]',
    dot: 'bg-[#4a4a4a] dark:bg-[#a3a3a3]',
  },
}

/** Map registre lifecycle → soft tone (source unique, §4 table). */
export const LIFECYCLE_SOFT_TONE: Record<string, SoftTone> = {
  PENDING: 'warning',
  POSTPONED: 'warning',
  CONFIRMED: 'success',
  AWAITING_STOCK: 'caution',
  AWAITING_PARCEL: 'caution',
  PACKING: 'info',
  PREPARING: 'info',
  READY: 'caution',
  READY_TO_SHIP: 'caution',
  SHIPPED: 'info',
  OUT_FOR_DELIVERY: 'info',
  DELIVERY_FAILED: 'critical',
  DELIVERED: 'neutral',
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
}
