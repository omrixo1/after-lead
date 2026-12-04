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
  nums: 'tabular-nums [font-feature-settings:"tnum"]',
  nowrap: 'whitespace-nowrap',
  truncate: 'truncate whitespace-nowrap',
  primary: 'text-foreground',
  secondary: 'text-muted-foreground',
  tertiary: 'text-muted-foreground',
  meta: 'text-muted-foreground',
  /** Header: 12px 500 — no uppercase tracking (§7) */
  header: 'text-[12px] leading-4 font-medium tracking-[-0.12px] text-[color:var(--dt-header-fg,#4a4a4a)]',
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
  amber: 'border-transparent bg-[#ffbf80] text-[#6f2e01] dark:bg-[#5c2d08] dark:text-[#ffbf80]',
  blue: 'border-transparent bg-[#8ce1f8] text-[#01596f] dark:bg-[#0b4a5c] dark:text-[#8ce1f8]',
  violet: 'border-transparent bg-[#8ce1f8] text-[#01596f] dark:bg-[#0b4a5c] dark:text-[#8ce1f8]',
  indigo: 'border-transparent bg-[#8ce1f8] text-[#01596f] dark:bg-[#0b4a5c] dark:text-[#8ce1f8]',
  sky: 'border-transparent bg-[#8ce1f8] text-[#01596f] dark:bg-[#0b4a5c] dark:text-[#8ce1f8]',
  cyan: 'border-transparent bg-[#8ce1f8] text-[#01596f] dark:bg-[#0b4a5c] dark:text-[#8ce1f8]',
  green: 'border-transparent bg-[#b3f782] text-[#214b03] dark:bg-[#24470b] dark:text-[#b3f782]',
  emerald: 'border-transparent bg-[#b3f782] text-[#214b03] dark:bg-[#24470b] dark:text-[#b3f782]',
  red: 'border-transparent bg-[#ffd0cc] text-[#7e100c] dark:bg-[#5c1512] dark:text-[#ffd0cc]',
  orange: 'border-transparent bg-[#ffbf80] text-[#6f2e01] dark:bg-[#5c2d08] dark:text-[#ffbf80]',
  rose: 'border-transparent bg-[#ffe45c] text-[#574100] dark:bg-[#4d3d00] dark:text-[#ffe45c]',
  warning: 'border-transparent bg-[#ffbf80] text-[#6f2e01] dark:bg-[#5c2d08] dark:text-[#ffbf80]',
  caution: 'border-transparent bg-[#ffe45c] text-[#574100] dark:bg-[#4d3d00] dark:text-[#ffe45c]',
  slate: 'border-transparent bg-black/[0.08] text-[#4a4a4a] dark:bg-white/10 dark:text-[#d4d4d4]',
  stone: 'border-transparent bg-black/[0.08] text-[#4a4a4a] dark:bg-white/10 dark:text-[#d4d4d4]',
  teal: 'border-transparent bg-[#8ce1f8] text-[#01596f] dark:bg-[#0b4a5c] dark:text-[#8ce1f8]',
  neutral: 'border-transparent bg-black/[0.08] text-[#4a4a4a] dark:bg-white/10 dark:text-[#d4d4d4]',
  attention: 'border-transparent bg-[#ffbf80] text-[#6f2e01] dark:bg-[#5c2d08] dark:text-[#ffbf80]',
  info: 'border-transparent bg-[#8ce1f8] text-[#01596f] dark:bg-[#0b4a5c] dark:text-[#8ce1f8]',
  success: 'border-transparent bg-[#b3f782] text-[#214b03] dark:bg-[#24470b] dark:text-[#b3f782]',
  critical: 'border-transparent bg-[#ffd0cc] text-[#7e100c] dark:bg-[#5c1512] dark:text-[#ffd0cc]',
} as const

/** @deprecated Prefer softStatusTone / StatusPill — kept for callers still using solid fills. */
export const statusTone = softStatusTone

export type StatusTone = keyof typeof softStatusTone