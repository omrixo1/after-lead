/** Shared table type scale. Weights stay at 400 / 500 / 600. */
export const dtFont = {
  fontFamily: '"Inter Variable", Inter, ui-sans-serif, system-ui, sans-serif',
  fontSynthesis: 'none',
} as const

export const dt = {
  nums: 'tabular-nums [font-feature-settings:"tnum"]',
  primary: 'text-neutral-900 dark:text-neutral-100',
  secondary: 'text-neutral-500 dark:text-neutral-400',
  tertiary: 'text-neutral-400 dark:text-neutral-500',
  meta: 'text-neutral-700 dark:text-neutral-300',
  header:
    'text-[11px] leading-4 font-medium tracking-[0.04em] text-neutral-500 uppercase dark:text-neutral-400',
  line: 'border-neutral-100 dark:border-neutral-800',
  headerLine: 'border-neutral-200 dark:border-neutral-800',
  hover: 'hover:bg-neutral-50 dark:hover:bg-neutral-900',
  selected: 'bg-neutral-100 dark:bg-neutral-900',
  surface: 'bg-white dark:bg-[#242424]',
  count: 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300',
} as const

export const statusTone = {
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  blue: 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
  violet: 'bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300',
  indigo: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300',
  sky: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
  cyan: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-300',
  green: 'bg-green-50 text-green-700 dark:bg-green-950/50 dark:text-green-300',
  red: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300',
  orange: 'bg-orange-50 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300',
  rose: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
  slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800/80 dark:text-slate-300',
  stone: 'bg-stone-100 text-stone-600 dark:bg-stone-800/80 dark:text-stone-300',
  teal: 'bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300',
} as const

export type StatusTone = keyof typeof statusTone
