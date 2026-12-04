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
  primary: 'text-foreground',
  secondary: 'text-muted-foreground',
  tertiary: 'text-muted-foreground',
  meta: 'text-muted-foreground',
  /** Header: 12px 500 — no uppercase tracking (§3) */
  header: 'text-[12px] leading-4 font-medium text-muted-foreground',
  /** Row divider — NO zebra */
  line: 'border-surface-border-subtle',
  headerLine: 'border-surface-border-subtle',
  hover: 'hover:bg-surface-secondary',
  selected: 'bg-surface-fill',
  surface: 'bg-card',
  /** Header strip, 8px radius on the strip via parent */
  headerBg: 'bg-surface-secondary',
  count: 'bg-surface-fill text-muted-foreground',
  /**
   * Fond opaque obligatoire (pas bg-inherit) : sinon le scroll horizontal
   * fait apparaître le texte des colonnes sous les sticky.
   * group-* aligne hover / sélection / focus avec la ligne.
   * Pas de divider vertical (ombre) — la sticky reste invisible.
   */
  stickyCell:
    'sticky z-[2] bg-card group-hover:bg-surface-secondary group-data-[state=selected]:bg-surface-fill group-focus-visible:bg-surface-secondary',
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
