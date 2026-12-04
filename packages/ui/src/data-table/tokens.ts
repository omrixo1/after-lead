/** Shared table type scale. Weights stay at 400 / 500 / 600. */
export const dtFont = {
  fontFamily: '"Inter Variable", Inter, ui-sans-serif, system-ui, sans-serif',
  fontSynthesis: 'none',
} as const

export type TableDensity = 'compact' | 'comfortable' | 'relaxed'

/**
 * Table density §3:
 * header strip 30px, body rows 33px (compact = default Polaris-feel).
 * comfortable/relaxed keep two-line room without zebra striping.
 */
export const dtDensity = {
  /** 33px rows / 30px header — default */
  compact: { row: 'h-[33px]', cell: 'h-[33px]', header: 'h-[30px]' },
  /** Slightly taller for single-line + badge comfort */
  comfortable: { row: 'h-10', cell: 'h-10', header: 'h-[30px]' },
  /** Two-line cells (name + phone) without crowding. */
  relaxed: { row: 'h-14', cell: 'h-14', header: 'h-[30px]' },
} as const

export const dt = {
  nums: 'tabular-nums [font-feature-settings:"tnum"]',
  nowrap: 'whitespace-nowrap',
  truncate: 'truncate whitespace-nowrap',
  primary: 'text-[#101010] dark:text-[#f1f1f1]',
  secondary: 'text-[#4a4a4a] dark:text-[#a8a8a8]',
  tertiary: 'text-[#8a8a8a] dark:text-[#a8a8a8]',
  meta: 'text-[#4a4a4a] dark:text-[#a8a8a8]',
  /** Header: 12px 500 #4a4a4a — no uppercase tracking (§3) */
  header: 'text-[12px] leading-4 font-medium text-[#4a4a4a] dark:text-[#a8a8a8]',
  /** Row divider #ebebeb — NO zebra */
  line: 'border-[#ebebeb] dark:border-white/[0.08]',
  headerLine: 'border-[#ebebeb] dark:border-white/[0.08]',
  hover: 'hover:bg-[#f7f7f7] dark:hover:bg-[#212121]',
  selected: 'bg-[#f2f2f2] dark:bg-white/[0.06]',
  surface: 'bg-surface-2',
  /** Header strip bg #f7f7f7, 8px radius on the strip via parent */
  headerBg: 'bg-[#f7f7f7] dark:bg-[#212121]',
  count: 'bg-[#f2f2f2] text-[#4a4a4a] dark:bg-[#212121] dark:text-[#a8a8a8]',
  /**
   * Fond opaque obligatoire (pas bg-inherit) : sinon le scroll horizontal
   * fait apparaître le texte des colonnes sous les sticky.
   * group-* aligne hover / sélection / focus avec la ligne.
   * Pas de divider vertical (ombre) — la sticky reste invisible.
   */
  stickyCell:
    'sticky z-[2] bg-surface-2 group-hover:bg-[#f7f7f7] group-data-[state=selected]:bg-[#f2f2f2] dark:group-hover:bg-[#212121] dark:group-data-[state=selected]:bg-white/[0.06] group-focus-visible:bg-[#f7f7f7]',
} as const

/** Soft status map — préférer StatusPill / softTone (§6). */
export const softStatusTone = {
  amber: 'border-transparent bg-[#ffd6a4] text-[#5e4200]',
  blue: 'border-transparent bg-[#a8e8f9] text-[#00425f]',
  violet: 'border-transparent bg-[#a8e8f9] text-[#00425f]',
  indigo: 'border-transparent bg-[#a8e8f9] text-[#00425f]',
  sky: 'border-transparent bg-[#a8e8f9] text-[#00425f]',
  cyan: 'border-transparent bg-[#7ce3ff] text-[#00425f]',
  green: 'border-transparent bg-[#cdfee1] text-[#0c5132]',
  emerald: 'border-transparent bg-[#cdfee1] text-[#0c5132]',
  red: 'border-transparent bg-[#fed1d7] text-[#8e0b21]',
  orange: 'border-transparent bg-[#ffd6a4] text-[#5e4200]',
  rose: 'border-transparent bg-[#ffeb78] text-[#4f4700]',
  slate: 'border-transparent bg-[#e3e3e3] text-[#303030]',
  stone: 'border-transparent bg-[#e3e3e3] text-[#303030]',
  teal: 'border-transparent bg-[#a8e8f9] text-[#00425f]',
} as const

/** @deprecated Prefer softStatusTone / StatusPill — kept for callers still using solid fills. */
export const statusTone = softStatusTone

export type StatusTone = keyof typeof softStatusTone
