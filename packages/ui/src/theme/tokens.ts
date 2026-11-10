/**
 * Design tokens JS — source unique pour typo, surfaces, spacing, avatars, pastilles.
 * Les classes Tailwind ci-dessous sont la présentation canonique ; les pages
 * ne doivent pas réinventer ces valeurs.
 */

export const typo = {
  pageTitle: 'text-[22px] leading-7 font-semibold text-neutral-900 dark:text-neutral-50',
  sectionTitle: 'text-[15px] leading-5 font-semibold text-neutral-900 dark:text-neutral-50',
  body: 'text-[14px] leading-5 font-normal text-neutral-900 dark:text-neutral-50',
  secondary: 'text-[13px] leading-5 font-normal text-neutral-500 dark:text-neutral-400',
  meta: 'text-[12px] leading-4 font-normal text-neutral-500 dark:text-neutral-400',
  tableHeader:
    'text-[11px] leading-4 font-medium tracking-[0.04em] uppercase text-neutral-500 dark:text-neutral-400',
  mono: 'font-mono tabular-nums',
  nums: 'tabular-nums [font-feature-settings:"tnum"]',
} as const

export const surface = {
  /** surface-0: app frame + sidebar. */
  frame: 'bg-surface-0',
  /** surface-1: page background, one step lighter than the sidebar. */
  page: 'bg-surface-1',
  /** surface-2: card / table / panel (elevated). */
  card: 'rounded-xl border border-surface-border bg-surface-2 shadow-card',
  cardFlat: 'rounded-xl border border-surface-border bg-surface-2',
  /** surface-3: menus, popovers, toasts. */
  overlay: 'rounded-[10px] border border-surface-border bg-surface-3 shadow-pop',
  inset: 'bg-neutral-50 dark:bg-white/[0.04]',
  divider: 'border-surface-border',
} as const

export const space = {
  scale: [4, 8, 12, 16, 24, 32] as const,
} as const

export const control = {
  height: 'h-10',
  heightCompact: 'h-8',
  radius: 'rounded-[10px]',
  radiusPill: 'rounded-full',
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

/** Soft status pill: tint ~10%, border ~25%, darker text, colored dot. */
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

export const softTone: Record<SoftTone, { wrap: string; dot: string }> = {
  amber: {
    wrap: 'border-amber-500/25 bg-amber-500/10 text-amber-800 dark:text-amber-300',
    dot: 'bg-amber-700 dark:bg-amber-400',
  },
  blue: {
    wrap: 'border-blue-500/25 bg-blue-500/10 text-blue-800 dark:text-blue-300',
    dot: 'bg-blue-700 dark:bg-blue-400',
  },
  violet: {
    wrap: 'border-violet-500/25 bg-violet-500/10 text-violet-800 dark:text-violet-300',
    dot: 'bg-violet-700 dark:bg-violet-400',
  },
  indigo: {
    wrap: 'border-indigo-500/25 bg-indigo-500/10 text-indigo-800 dark:text-indigo-300',
    dot: 'bg-indigo-700 dark:bg-indigo-400',
  },
  sky: {
    wrap: 'border-sky-500/25 bg-sky-500/10 text-sky-800 dark:text-sky-300',
    dot: 'bg-sky-700 dark:bg-sky-400',
  },
  cyan: {
    wrap: 'border-cyan-500/25 bg-cyan-500/10 text-cyan-800 dark:text-cyan-300',
    dot: 'bg-cyan-700 dark:bg-cyan-400',
  },
  green: {
    wrap: 'border-green-500/25 bg-green-500/10 text-green-800 dark:text-green-300',
    dot: 'bg-green-700 dark:bg-green-400',
  },
  emerald: {
    wrap: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-900 dark:text-emerald-300',
    dot: 'bg-emerald-800 dark:bg-emerald-400',
  },
  red: {
    wrap: 'border-red-500/25 bg-red-500/10 text-red-800 dark:text-red-300',
    dot: 'bg-red-700 dark:bg-red-400',
  },
  orange: {
    wrap: 'border-orange-500/25 bg-orange-500/10 text-orange-800 dark:text-orange-300',
    dot: 'bg-orange-700 dark:bg-orange-400',
  },
  rose: {
    wrap: 'border-rose-500/25 bg-rose-500/10 text-rose-800 dark:text-rose-300',
    dot: 'bg-rose-700 dark:bg-rose-400',
  },
  slate: {
    wrap: 'border-slate-500/25 bg-slate-500/10 text-slate-700 dark:text-slate-300',
    dot: 'bg-slate-600 dark:bg-slate-400',
  },
  stone: {
    wrap: 'border-stone-500/25 bg-stone-500/10 text-stone-700 dark:text-stone-300',
    dot: 'bg-stone-600 dark:bg-stone-400',
  },
  teal: {
    wrap: 'border-teal-500/25 bg-teal-500/10 text-teal-800 dark:text-teal-300',
    dot: 'bg-teal-700 dark:bg-teal-400',
  },
  neutral: {
    wrap: 'border-neutral-500/25 bg-neutral-500/10 text-neutral-700 dark:text-neutral-300',
    dot: 'bg-neutral-600 dark:bg-neutral-400',
  },
}

/** Map registre lifecycle → soft tone (source unique). */
export const LIFECYCLE_SOFT_TONE: Record<string, SoftTone> = {
  PENDING: 'amber',
  POSTPONED: 'orange',
  CONFIRMED: 'green',
  AWAITING_STOCK: 'amber',
  PACKING: 'blue',
  PREPARING: 'blue',
  READY: 'violet',
  READY_TO_SHIP: 'violet',
  SHIPPED: 'blue',
  OUT_FOR_DELIVERY: 'sky',
  DELIVERY_FAILED: 'red',
  DELIVERED: 'emerald',
  PAID: 'emerald',
  CANCELLED: 'red',
  RETURN_IN_TRANSIT: 'orange',
  RETURNED: 'red',
  UNREACHABLE: 'rose',
  AT_FULFILLMENT: 'indigo',
  ON_HOLD: 'stone',
  ACTIVE: 'green',
  DISABLED: 'neutral',
  CONNECTED: 'green',
  ERROR: 'red',
  OPEN: 'blue',
  CLOSED: 'slate',
  HANDED_OVER: 'violet',
  DONE: 'emerald',
}
