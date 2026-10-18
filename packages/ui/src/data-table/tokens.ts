/** Shared table type scale. Weights stay at 400 / 500 / 600. */
export const dtFont = {
  fontFamily: '"Inter Variable", Inter, ui-sans-serif, system-ui, sans-serif',
  fontSynthesis: 'none',
} as const

export type TableDensity = 'compact' | 'comfortable'

export const dtDensity = {
  compact: { row: 'h-10', cell: 'h-10', header: 'h-9' },
  comfortable: { row: 'h-[52px]', cell: 'h-[52px]', header: 'h-10' },
} as const

export const dt = {
  nums: 'tabular-nums [font-feature-settings:"tnum"]',
  nowrap: 'whitespace-nowrap',
  truncate: 'truncate whitespace-nowrap',
  primary: 'text-neutral-900 dark:text-neutral-100',
  secondary: 'text-neutral-500 dark:text-neutral-400',
  tertiary: 'text-neutral-400 dark:text-neutral-500',
  meta: 'text-neutral-700 dark:text-neutral-300',
  header:
    'text-[11px] leading-4 font-medium tracking-[0.06em] text-neutral-500 uppercase dark:text-neutral-400',
  line: 'border-neutral-100 dark:border-white/[0.06]',
  headerLine: 'border-neutral-200 dark:border-white/[0.08]',
  hover: 'hover:bg-neutral-50 dark:hover:bg-white/[0.03]',
  selected: 'bg-blue-50 dark:bg-blue-950/40',
  surface: 'bg-white dark:bg-[#242424]',
  headerBg: 'bg-[#fafafa] dark:bg-[#2a2a2a]',
  count: 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300',
  /**
   * Fond opaque obligatoire (pas bg-inherit) : sinon le scroll horizontal
   * fait apparaître le texte des colonnes sous les sticky.
   * group-* aligne hover / sélection / focus avec la ligne.
   */
  stickyCell:
    'sticky z-[2] bg-white dark:bg-[#242424] group-hover:bg-neutral-50 dark:group-hover:bg-white/[0.03] group-data-[state=selected]:bg-blue-50 dark:group-data-[state=selected]:bg-blue-950/40 group-focus-visible:bg-neutral-50 dark:group-focus-visible:bg-white/[0.04] shadow-[1px_0_0_0_rgba(0,0,0,0.06)] dark:shadow-[1px_0_0_0_rgba(255,255,255,0.08)]',
} as const

export const statusTone = {
  amber: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
  blue: 'bg-blue-50 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300',
  violet: 'bg-violet-50 text-violet-800 dark:bg-violet-950/50 dark:text-violet-300',
  indigo: 'bg-indigo-50 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300',
  sky: 'bg-sky-50 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300',
  cyan: 'bg-cyan-50 text-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-300',
  green: 'bg-green-50 text-green-800 dark:bg-green-950/50 dark:text-green-300',
  emerald: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300',
  red: 'bg-red-50 text-red-800 dark:bg-red-950/50 dark:text-red-300',
  orange: 'bg-orange-50 text-orange-800 dark:bg-orange-950/50 dark:text-orange-300',
  rose: 'bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300',
  slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800/80 dark:text-slate-300',
  stone: 'bg-stone-100 text-stone-700 dark:bg-stone-800/80 dark:text-stone-300',
  teal: 'bg-teal-50 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300',
} as const

export type StatusTone = keyof typeof statusTone
