export const PASTEL = {
  sky: 'bg-[color-mix(in_srgb,var(--brand-navy)_8%,white)] text-[var(--brand-navy)] ring-1 ring-[color-mix(in_srgb,var(--brand-navy)_15%,white)]',
  violet: 'bg-[color-mix(in_srgb,var(--brand-navy)_12%,white)] text-[var(--brand-navy)] ring-1 ring-[color-mix(in_srgb,var(--brand-navy)_18%,white)]',
  mint: 'bg-[color-mix(in_srgb,var(--brand-green)_14%,white)] text-[#1f7a4f] ring-1 ring-[color-mix(in_srgb,var(--brand-green)_22%,white)]',
  amber: 'bg-[color-mix(in_srgb,var(--brand-orange)_14%,white)] text-[var(--brand-orange)] ring-1 ring-[color-mix(in_srgb,var(--brand-orange)_22%,white)]',
  rose: 'bg-[color-mix(in_srgb,var(--brand-red)_12%,white)] text-[var(--brand-red)] ring-1 ring-[color-mix(in_srgb,var(--brand-red)_20%,white)]',
  indigo: 'bg-[color-mix(in_srgb,var(--brand-orange)_10%,white)] text-[var(--brand-navy)] ring-1 ring-[color-mix(in_srgb,var(--brand-orange)_18%,white)]',
  peach: 'bg-[color-mix(in_srgb,var(--brand-orange-light)_18%,white)] text-[var(--brand-orange)] ring-1 ring-[color-mix(in_srgb,var(--brand-orange-light)_28%,white)]',
} as const

/** Shared glass surface tokens for analytics KPI cards (layered over pastel fills). */
export const KPI_GLASS_CARD_BASE =
  'relative overflow-hidden backdrop-blur-md backdrop-saturate-[1.12] before:pointer-events-none before:absolute before:inset-0 before:rounded-[inherit] before:bg-gradient-to-br before:from-white/35 before:via-white/5 before:to-transparent before:opacity-70 dark:before:from-white/[0.07] dark:before:via-transparent dark:before:to-transparent dark:before:opacity-100'

/** Pastel theme applied to all KPI cards in one analytics grid row. */
export const KPI_ROW_THEMES = [
  {
    card: [
      KPI_GLASS_CARD_BASE,
      'border-[#DDD6FE] bg-[#F5F3FF] dark:border-indigo-900/45 dark:bg-indigo-950/30',
      'ring-1 ring-violet-100/80 dark:ring-indigo-400/12',
      'shadow-[0_1px_2px_rgba(99,102,241,0.08),0_8px_22px_rgba(99,102,241,0.12),inset_0_1px_0_rgba(255,255,255,0.85)]',
      'dark:shadow-[0_1px_2px_rgba(0,0,0,0.22),0_10px_28px_rgba(0,0,0,0.38),inset_0_1px_0_rgba(255,255,255,0.06)]',
    ].join(' '),
    label: 'text-[#6D5BD0] dark:text-indigo-300',
    iconWrap: 'bg-[#EDE9FE] ring-1 ring-violet-200/70 dark:bg-indigo-900/55 dark:ring-indigo-400/20',
    iconColor: 'text-[#6366F1] dark:text-indigo-400',
    chartStroke: '#6366F1',
    insight: 'text-[#5B51C8] dark:text-indigo-300',
  },
  {
    card: [
      KPI_GLASS_CARD_BASE,
      'border-[#A7F3D0] bg-[#ECFDF5] dark:border-emerald-900/45 dark:bg-emerald-950/30',
      'ring-1 ring-emerald-100/80 dark:ring-emerald-400/12',
      'shadow-[0_1px_2px_rgba(16,185,129,0.08),0_8px_22px_rgba(16,185,129,0.12),inset_0_1px_0_rgba(255,255,255,0.85)]',
      'dark:shadow-[0_1px_2px_rgba(0,0,0,0.22),0_10px_28px_rgba(0,0,0,0.38),inset_0_1px_0_rgba(255,255,255,0.06)]',
    ].join(' '),
    label: 'text-[#059669] dark:text-emerald-300',
    iconWrap: 'bg-[#D1FAE5] ring-1 ring-emerald-200/70 dark:bg-emerald-900/55 dark:ring-emerald-400/20',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    chartStroke: '#059669',
    insight: 'text-[#047857] dark:text-emerald-300',
  },
  {
    card: [
      KPI_GLASS_CARD_BASE,
      'border-[#BFDBFE] bg-[#EFF6FF] dark:border-sky-900/45 dark:bg-sky-950/30',
      'ring-1 ring-sky-100/80 dark:ring-sky-400/12',
      'shadow-[0_1px_2px_rgba(59,130,246,0.08),0_8px_22px_rgba(59,130,246,0.12),inset_0_1px_0_rgba(255,255,255,0.85)]',
      'dark:shadow-[0_1px_2px_rgba(0,0,0,0.22),0_10px_28px_rgba(0,0,0,0.38),inset_0_1px_0_rgba(255,255,255,0.06)]',
    ].join(' '),
    label: 'text-[#2563EB] dark:text-sky-300',
    iconWrap: 'bg-[#DBEAFE] ring-1 ring-sky-200/70 dark:bg-sky-900/55 dark:ring-sky-400/20',
    iconColor: 'text-sky-600 dark:text-sky-400',
    chartStroke: '#2563EB',
    insight: 'text-[#1D4ED8] dark:text-sky-300',
  },
  {
    card: [
      KPI_GLASS_CARD_BASE,
      'border-[#A5F3FC] bg-[#ECFEFF] dark:border-cyan-900/45 dark:bg-cyan-950/30',
      'ring-1 ring-cyan-100/80 dark:ring-cyan-400/12',
      'shadow-[0_1px_2px_rgba(6,182,212,0.08),0_8px_22px_rgba(6,182,212,0.12),inset_0_1px_0_rgba(255,255,255,0.85)]',
      'dark:shadow-[0_1px_2px_rgba(0,0,0,0.22),0_10px_28px_rgba(0,0,0,0.38),inset_0_1px_0_rgba(255,255,255,0.06)]',
    ].join(' '),
    label: 'text-[#0891B2] dark:text-cyan-300',
    iconWrap: 'bg-[#CFFAFE] ring-1 ring-cyan-200/70 dark:bg-cyan-900/55 dark:ring-cyan-400/20',
    iconColor: 'text-cyan-600 dark:text-cyan-400',
    chartStroke: '#0891B2',
    insight: 'text-[#0E7490] dark:text-cyan-300',
  },
] as const

/** Outer shell: transform + drop-shadow only — never combine with backdrop-blur on same node. */
export const KPI_CARD_HOVER_SHELL = [
  'rounded-2xl',
  'transform-gpu transition-[transform,filter] duration-[420ms] ease-[cubic-bezier(0.16,1,0.3,1)]',
  'motion-safe:hover:-translate-y-1',
  'motion-safe:hover:drop-shadow-[0_14px_32px_rgba(15,23,42,0.14)]',
  'dark:motion-safe:hover:drop-shadow-[0_14px_36px_rgba(0,0,0,0.42)]',
  'motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:hover:drop-shadow-none',
].join(' ')

/** @deprecated Use KPI_CARD_HOVER_SHELL on wrapper + static glass on inner article. */
export const KPI_CARD_HOVER_INTERACTION = KPI_CARD_HOVER_SHELL

export type KpiRowTheme = (typeof KPI_ROW_THEMES)[number]
