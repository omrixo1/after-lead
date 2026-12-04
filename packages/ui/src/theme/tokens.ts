/**
 * Design tokens JS — source unique pour typo, surfaces, spacing, avatars, pastilles.
 * Les classes Tailwind ci-dessous sont la présentation canonique ; les pages
 * ne doivent pas réinventer ces valeurs.
 */

export const typo = {
  pageTitle: 'text-[14px] leading-5 font-semibold text-[#101010] dark:text-[#f1f1f1]',
  sectionTitle: 'text-[13px] leading-5 font-semibold text-[#101010] dark:text-[#f1f1f1]',
  body: 'text-[13px] leading-5 font-normal text-[#101010] dark:text-[#f1f1f1]',
  secondary: 'text-[13px] leading-5 font-normal text-[#4a4a4a] dark:text-[#a8a8a8]',
  meta: 'text-[12px] leading-4 font-normal text-[#8a8a8a] dark:text-[#a8a8a8]',
  tableHeader: 'text-[12px] leading-4 font-medium text-[#4a4a4a] dark:text-[#a8a8a8]',
  mono: 'font-mono tabular-nums',
  nums: 'tabular-nums [font-feature-settings:"tnum"]',
} as const

export const surface = {
  /** surface-0: app frame + sidebar. */
  frame: 'bg-surface-0',
  /** surface-1: page background, one step lighter than the sidebar. */
  page: 'bg-surface-1',
  /**
   * Card §5: bg white, radius 12, padding via consumer, shadow-100 (no separate border line —
   * elevation includes 0 0 0 1px #0000000f).
   */
  card: 'rounded-xl bg-surface-2 p-4 shadow-card',
  cardFlat: 'rounded-xl bg-surface-2',
  /** surface-3: menus, popovers, toasts — radius 12, shadow-300. */
  overlay: 'rounded-xl bg-surface-3 shadow-pop',
  inset: 'bg-[#f7f7f7] dark:bg-[#212121]',
  divider: 'border-[#ebebeb] dark:border-white/[0.08]',
} as const

export const space = {
  scale: [4, 8, 12, 16, 24, 32] as const,
} as const

export const control = {
  height: 'h-7',
  heightCompact: 'h-7',
  radius: 'rounded-lg',
  radiusPill: 'rounded-lg',
  radiusCard: 'rounded-xl',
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
 * Soft status pill tones — Polaris-feel §6 solid fills (not translucent).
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

export const softTone: Record<SoftTone, { wrap: string; dot: string }> = {
  /** neutral — Livrée / Archivée */
  neutral: {
    wrap: 'border-transparent bg-[#e3e3e3] text-[#303030] dark:bg-[#3a3a3a] dark:text-[#f1f1f1]',
    dot: 'bg-[#303030] dark:bg-[#f1f1f1]',
  },
  slate: {
    wrap: 'border-transparent bg-[#e3e3e3] text-[#303030] dark:bg-[#3a3a3a] dark:text-[#f1f1f1]',
    dot: 'bg-[#303030] dark:bg-[#f1f1f1]',
  },
  stone: {
    wrap: 'border-transparent bg-[#e3e3e3] text-[#303030] dark:bg-[#3a3a3a] dark:text-[#f1f1f1]',
    dot: 'bg-[#303030] dark:bg-[#f1f1f1]',
  },
  /** attention — En attente */
  attention: {
    wrap: 'border-transparent bg-[#ffd6a4] text-[#5e4200]',
    dot: 'bg-[#5e4200]',
  },
  amber: {
    wrap: 'border-transparent bg-[#ffd6a4] text-[#5e4200]',
    dot: 'bg-[#5e4200]',
  },
  orange: {
    wrap: 'border-transparent bg-[#ffd6a4] text-[#5e4200]',
    dot: 'bg-[#5e4200]',
  },
  /** info / in progress — En cours, Expédiée */
  info: {
    wrap: 'border-transparent bg-[#a8e8f9] text-[#00425f]',
    dot: 'bg-[#00425f]',
  },
  blue: {
    wrap: 'border-transparent bg-[#a8e8f9] text-[#00425f]',
    dot: 'bg-[#00425f]',
  },
  sky: {
    wrap: 'border-transparent bg-[#a8e8f9] text-[#00425f]',
    dot: 'bg-[#00425f]',
  },
  cyan: {
    wrap: 'border-transparent bg-[#7ce3ff] text-[#00425f]',
    dot: 'bg-[#00425f]',
  },
  indigo: {
    wrap: 'border-transparent bg-[#a8e8f9] text-[#00425f]',
    dot: 'bg-[#00425f]',
  },
  violet: {
    wrap: 'border-transparent bg-[#a8e8f9] text-[#00425f]',
    dot: 'bg-[#00425f]',
  },
  teal: {
    wrap: 'border-transparent bg-[#a8e8f9] text-[#00425f]',
    dot: 'bg-[#00425f]',
  },
  /** success — Confirmée, Payée */
  success: {
    wrap: 'border-transparent bg-[#cdfee1] text-[#0c5132]',
    dot: 'bg-[#0c5132]',
  },
  green: {
    wrap: 'border-transparent bg-[#cdfee1] text-[#0c5132]',
    dot: 'bg-[#0c5132]',
  },
  emerald: {
    wrap: 'border-transparent bg-[#cdfee1] text-[#0c5132]',
    dot: 'bg-[#0c5132]',
  },
  /** critical — Annulée, Retour */
  critical: {
    wrap: 'border-transparent bg-[#fed1d7] text-[#8e0b21]',
    dot: 'bg-[#8e0b21]',
  },
  red: {
    wrap: 'border-transparent bg-[#fed1d7] text-[#8e0b21]',
    dot: 'bg-[#8e0b21]',
  },
  /** warning — Injoignable */
  warning: {
    wrap: 'border-transparent bg-[#ffeb78] text-[#4f4700]',
    dot: 'bg-[#4f4700]',
  },
  rose: {
    wrap: 'border-transparent bg-[#ffeb78] text-[#4f4700]',
    dot: 'bg-[#4f4700]',
  },
}

/** Map registre lifecycle → soft tone (source unique). */
export const LIFECYCLE_SOFT_TONE: Record<string, SoftTone> = {
  PENDING: 'attention',
  POSTPONED: 'attention',
  CONFIRMED: 'success',
  AWAITING_STOCK: 'attention',
  PACKING: 'info',
  PREPARING: 'info',
  READY: 'info',
  READY_TO_SHIP: 'info',
  SHIPPED: 'info',
  OUT_FOR_DELIVERY: 'info',
  DELIVERY_FAILED: 'critical',
  DELIVERED: 'neutral',
  PAID: 'success',
  CANCELLED: 'critical',
  RETURN_IN_TRANSIT: 'attention',
  RETURNED: 'critical',
  UNREACHABLE: 'warning',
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
