/** Shared table type scale. Weights stay at 400 / 500 / 600. */
export const dtFont = {
  fontFamily: '"Inter Variable", Inter, ui-sans-serif, system-ui, sans-serif',
  fontSynthesis: 'none',
} as const

export type TableDensity = 'compact' | 'comfortable' | 'relaxed' | 'list'

/**
 * Table density §7:
 * header 31px, body rows 33px (compact / list = Commandes).
 */
export const dtDensity = {
  /** 33px rows / 31px header — default */
  compact: { row: 'h-[33px]', cell: 'h-[33px]', header: 'h-[31px]' },
  /** Slightly taller for single-line + badge comfort */
  comfortable: { row: 'h-10', cell: 'h-10', header: 'h-[31px]' },
  /** Two-line cells (name + phone) without crowding. */
  relaxed: { row: 'h-14', cell: 'h-14', header: 'h-[31px]' },
  /** Orders list — same chrome as compact (33/31). */
  list: { row: 'h-[33px]', cell: 'h-[33px]', header: 'h-[31px]' },
} as const

export const dt = {
  nums: 'nums',
  nowrap: 'whitespace-nowrap',
  truncate: 'truncate whitespace-nowrap',
  primary: 'text-foreground',
  secondary: 'text-muted-foreground',
  tertiary: 'text-muted-foreground',
  meta: 'text-muted-foreground',
  /** Header: 12px 500 — no uppercase tracking (§7) */
  header: 'text-th text-[color:var(--dt-header-fg,#4a4a4a)]',
  /** Row divider — Shopify tables use no body dividers */
  line: 'border-transparent',
  headerLine: 'border-transparent',
  hover: 'group-hover:bg-surface-hover',
  /** Orders selection tint */
  selected: 'bg-[var(--dt-selected,#fff4ec)] dark:bg-[var(--dt-selected,#2b211b)]',
  surface: 'bg-card',
  /** Header strip — light #f7f7f7 / dark surface-2 (opaque for sticky thead). */
  headerBg: 'bg-[var(--dt-header-bg,#f7f7f7)] dark:bg-surface-2',
  count: 'bg-surface-fill text-muted-foreground',
  /**
   * Fond opaque obligatoire (pas bg-inherit) : sinon le scroll horizontal
   * fait apparaître le texte des colonnes sous les sticky.
   * group-* aligne hover / sélection / focus avec la ligne.
   */
  stickyCell:
    'sticky z-[2] bg-card group-hover:bg-surface-hover group-data-[state=selected]:bg-[var(--dt-selected)] group-focus-visible:bg-surface-hover',
  /** Sticky select / ⋯ cells in the header row — same fill as the header strip. */
  stickyHeaderCell: 'sticky z-[2] bg-[var(--dt-header-bg,#f7f7f7)] dark:bg-surface-2',
} as const

/** Soft status map — Shopify 2026 §4 (filled pills in cells). */
export const softStatusTone = {
  amber: 'border-transparent bg-tone-warning text-tone-warning-fg',
  blue: 'border-transparent bg-tone-info text-tone-info-fg',
  violet: 'border-transparent bg-tone-caution text-tone-caution-fg',
  indigo: 'border-transparent bg-tone-info text-tone-info-fg',
  sky: 'border-transparent bg-tone-info text-tone-info-fg',
  cyan: 'border-transparent bg-tone-info text-tone-info-fg',
  green: 'border-transparent bg-tone-success text-tone-success-fg',
  emerald: 'border-transparent bg-tone-success text-tone-success-fg',
  red: 'border-transparent bg-tone-critical text-tone-critical-fg',
  orange: 'border-transparent bg-tone-warning text-tone-warning-fg',
  rose: 'border-transparent bg-tone-critical text-tone-critical-fg',
  warning: 'border-transparent bg-tone-warning text-tone-warning-fg',
  caution: 'border-transparent bg-tone-caution text-tone-caution-fg',
  slate: 'border-transparent bg-tone-neutral text-tone-neutral-fg',
  stone: 'border-transparent bg-tone-neutral text-tone-neutral-fg',
  teal: 'border-transparent bg-tone-info text-tone-info-fg',
  neutral: 'border-transparent bg-tone-neutral text-tone-neutral-fg',
  attention: 'border-transparent bg-tone-warning text-tone-warning-fg',
  info: 'border-transparent bg-tone-info text-tone-info-fg',
  success: 'border-transparent bg-tone-success text-tone-success-fg',
  critical: 'border-transparent bg-tone-critical text-tone-critical-fg',
} as const

/** @deprecated Prefer softStatusTone / StatusPill — kept for callers still using solid fills. */
export const statusTone = softStatusTone

export type StatusTone = keyof typeof softStatusTone