/** Shared table type scale. Weights stay at 400 / 500 / 600. */
export const dtFont = {
  fontFamily: '"Inter Variable", Inter, ui-sans-serif, system-ui, sans-serif',
  fontSynthesis: 'none',
} as const

export type TableDensity = 'compact' | 'comfortable' | 'relaxed' | 'list'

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
  /** Orders list mockup: 40px rows, 32px header. */
  list: { row: 'h-10', cell: 'h-10', header: 'h-8' },
} as const

export const dt = {
  nums: 'tabular-nums [font-feature-settings:"tnum"]',
  nowrap: 'whitespace-nowrap',
  truncate: 'truncate whitespace-nowrap',
  primary: 'text-foreground',
  secondary: 'text-muted-foreground',
  tertiary: 'text-muted-foreground',
  meta: 'text-muted-foreground',
  /** Header: 12px 550 — no uppercase tracking (§3 / orders mockup) */
  header: 'text-[12px] leading-4 font-medium text-[color:var(--dt-header-fg,var(--muted-foreground))]',
  /** Row divider — NO zebra */
  line: 'border-surface-border-subtle',
  headerLine: 'border-surface-border-subtle',
  hover: 'hover:bg-surface-hover',
  /** Orders Polaris mockup selection tint */
  selected: 'bg-[var(--dt-selected,#fff4ec)] dark:bg-[var(--dt-selected,#2b211b)]',
  surface: 'bg-card',
  /** Header strip — light #f7f7f7 / dark surface-2 (opaque for sticky thead). */
  headerBg: 'bg-[var(--dt-header-bg,#f7f7f7)] dark:bg-surface-2',
  count: 'bg-surface-fill text-muted-foreground',
  /**
   * Fond opaque obligatoire (pas bg-inherit) : sinon le scroll horizontal
   * fait apparaître le texte des colonnes sous les sticky.
   * group-* aligne hover / sélection / focus avec la ligne.
   * Pas de divider vertical (ombre) — la sticky reste invisible.
   */
  stickyCell:
    'sticky z-[2] bg-card group-hover:bg-surface-hover group-data-[state=selected]:bg-[var(--dt-selected)] group-focus-visible:bg-surface-hover',
  /** Sticky select / ⋯ cells in the header row — same fill as the header strip. */
  stickyHeaderCell: 'sticky z-[2] bg-[var(--dt-header-bg,#f7f7f7)] dark:bg-surface-2',
} as const

/** Soft status map — filled Polaris pills (§6 / orders mockup). Prefer StatusPill / softTone. */
export const softStatusTone = {
  amber: 'border-transparent bg-[#ffd6a4] text-[#5e4200] dark:bg-[#5e4200] dark:text-[#ffd6a4]',
  blue: 'border-transparent bg-[#c8f0ff] text-[#00425f] dark:bg-[#00425f] dark:text-[#c8f0ff]',
  violet: 'border-transparent bg-[#c8f0ff] text-[#00425f] dark:bg-[#00425f] dark:text-[#c8f0ff]',
  indigo: 'border-transparent bg-[#c8f0ff] text-[#00425f] dark:bg-[#00425f] dark:text-[#c8f0ff]',
  sky: 'border-transparent bg-[#c8f0ff] text-[#00425f] dark:bg-[#00425f] dark:text-[#c8f0ff]',
  cyan: 'border-transparent bg-[#c8f0ff] text-[#00425f] dark:bg-[#00425f] dark:text-[#c8f0ff]',
  green: 'border-transparent bg-[#cdfee1] text-[#0c5132] dark:bg-[#0c5132] dark:text-[#cdfee1]',
  emerald: 'border-transparent bg-[#cdfee1] text-[#0c5132] dark:bg-[#0c5132] dark:text-[#cdfee1]',
  red: 'border-transparent bg-[#fed1d7] text-[#8e0b21] dark:bg-[#6b0a1a] dark:text-[#fed1d7]',
  orange: 'border-transparent bg-[#ffd6a4] text-[#5e4200] dark:bg-[#5e4200] dark:text-[#ffd6a4]',
  rose: 'border-transparent bg-[#ffeb78] text-[#4f4700] dark:bg-[#4f4700] dark:text-[#ffeb78]',
  warning: 'border-transparent bg-[#ffeb78] text-[#4f4700] dark:bg-[#4f4700] dark:text-[#ffeb78]',
  slate: 'border-transparent bg-[#e3e3e3] text-[#303030] dark:bg-[#3a3a3a] dark:text-[#e3e3e3]',
  stone: 'border-transparent bg-[#e3e3e3] text-[#303030] dark:bg-[#3a3a3a] dark:text-[#e3e3e3]',
  teal: 'border-transparent bg-[#c8f0ff] text-[#00425f] dark:bg-[#00425f] dark:text-[#c8f0ff]',
  /** Semantic aliases (StatusPill / mockup). */
  neutral: 'border-transparent bg-[#e3e3e3] text-[#303030] dark:bg-[#3a3a3a] dark:text-[#e3e3e3]',
  attention: 'border-transparent bg-[#ffd6a4] text-[#5e4200] dark:bg-[#5e4200] dark:text-[#ffd6a4]',
  info: 'border-transparent bg-[#c8f0ff] text-[#00425f] dark:bg-[#00425f] dark:text-[#c8f0ff]',
  success: 'border-transparent bg-[#cdfee1] text-[#0c5132] dark:bg-[#0c5132] dark:text-[#cdfee1]',
  critical: 'border-transparent bg-[#fed1d7] text-[#8e0b21] dark:bg-[#6b0a1a] dark:text-[#fed1d7]',
} as const

/** @deprecated Prefer softStatusTone / StatusPill — kept for callers still using solid fills. */
export const statusTone = softStatusTone

export type StatusTone = keyof typeof softStatusTone
