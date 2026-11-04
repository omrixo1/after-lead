/** Shared table type scale. Weights stay at 400 / 500 / 600. */
export const dtFont = {
  fontFamily: '"Inter Variable", Inter, ui-sans-serif, system-ui, sans-serif',
  fontSynthesis: 'none',
} as const

export type TableDensity = 'compact' | 'comfortable'

export const dtDensity = {
  /** 44px compact */
  compact: { row: 'h-11', cell: 'h-11', header: 'h-9' },
  /** 60px comfortable */
  comfortable: { row: 'h-[60px]', cell: 'h-[60px]', header: 'h-10' },
} as const

export const dt = {
  nums: 'tabular-nums [font-feature-settings:"tnum"]',
  nowrap: 'whitespace-nowrap',
  truncate: 'truncate whitespace-nowrap',
  primary: 'text-neutral-900 dark:text-neutral-50',
  secondary: 'text-neutral-500 dark:text-neutral-400',
  tertiary: 'text-neutral-400 dark:text-neutral-500',
  meta: 'text-neutral-700 dark:text-neutral-300',
  header:
    'text-[11px] leading-4 font-medium tracking-[0.04em] text-neutral-500 uppercase dark:text-neutral-400',
  line: 'border-neutral-100 dark:border-white/[0.06]',
  headerLine: 'border-neutral-200 dark:border-white/[0.08]',
  hover: 'hover:bg-neutral-50 dark:hover:bg-neutral-900/60',
  /** Teinte opaque (color-mix) — évite le trou blanc / le bleed sous sticky. */
  selected:
    'bg-[color-mix(in_srgb,#3b82f6_6%,white)] dark:bg-[color-mix(in_srgb,#60a5fa_8%,#171717)]',
  selectedHover:
    'hover:bg-[color-mix(in_srgb,#3b82f6_9%,white)] dark:hover:bg-[color-mix(in_srgb,#60a5fa_12%,#171717)]',
  surface: 'bg-white dark:bg-neutral-900',
  headerBg:
    'bg-white/85 backdrop-blur-md dark:bg-neutral-900/85 supports-[backdrop-filter]:bg-white/75 dark:supports-[backdrop-filter]:bg-neutral-900/75',
  count: 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300',
  /**
   * Fond opaque obligatoire (pas bg-inherit / pas d’alpha seul) : sinon le
   * scroll horizontal fait apparaître le texte des colonnes sous les sticky.
   * group-* aligne hover / sélection / focus avec la ligne.
   * selected doit gagner sur hover (sinon case sticky grise ≠ reste de ligne bleue).
   */
  stickyCell:
    'sticky z-[2] bg-white dark:bg-neutral-900 group-hover:bg-neutral-50 dark:group-hover:bg-neutral-900/60 group-focus-visible:bg-neutral-50 dark:group-focus-visible:bg-neutral-900/60 group-data-[state=selected]:bg-[color-mix(in_srgb,#3b82f6_6%,white)] dark:group-data-[state=selected]:bg-[color-mix(in_srgb,#60a5fa_8%,#171717)] group-data-[state=selected]:group-hover:bg-[color-mix(in_srgb,#3b82f6_9%,white)] dark:group-data-[state=selected]:group-hover:bg-[color-mix(in_srgb,#60a5fa_12%,#171717)] group-data-[state=selected]:group-focus-visible:bg-[color-mix(in_srgb,#3b82f6_6%,white)] dark:group-data-[state=selected]:group-focus-visible:bg-[color-mix(in_srgb,#60a5fa_8%,#171717)]',
} as const

/** Soft status map (10% bg / 25% border) — préférer StatusPill. */
export const softStatusTone = {
  amber: 'border-amber-500/25 bg-amber-500/10 text-amber-800 dark:text-amber-300',
  blue: 'border-blue-500/25 bg-blue-500/10 text-blue-800 dark:text-blue-300',
  violet: 'border-violet-500/25 bg-violet-500/10 text-violet-800 dark:text-violet-300',
  indigo: 'border-indigo-500/25 bg-indigo-500/10 text-indigo-800 dark:text-indigo-300',
  sky: 'border-sky-500/25 bg-sky-500/10 text-sky-800 dark:text-sky-300',
  cyan: 'border-cyan-500/25 bg-cyan-500/10 text-cyan-800 dark:text-cyan-300',
  green: 'border-green-500/25 bg-green-500/10 text-green-800 dark:text-green-300',
  emerald: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-900 dark:text-emerald-300',
  red: 'border-red-500/25 bg-red-500/10 text-red-800 dark:text-red-300',
  orange: 'border-orange-500/25 bg-orange-500/10 text-orange-800 dark:text-orange-300',
  rose: 'border-rose-500/25 bg-rose-500/10 text-rose-800 dark:text-rose-300',
  slate: 'border-slate-500/25 bg-slate-500/10 text-slate-700 dark:text-slate-300',
  stone: 'border-stone-500/25 bg-stone-500/10 text-stone-700 dark:text-stone-300',
  teal: 'border-teal-500/25 bg-teal-500/10 text-teal-800 dark:text-teal-300',
} as const

/** @deprecated Prefer softStatusTone / StatusPill — kept for callers still using solid fills. */
export const statusTone = softStatusTone

export type StatusTone = keyof typeof softStatusTone
