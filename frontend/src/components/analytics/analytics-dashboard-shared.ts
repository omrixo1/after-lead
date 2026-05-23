export const PASTEL = {
  sky: 'bg-[color-mix(in_srgb,var(--brand-navy)_8%,white)] text-[var(--brand-navy)] ring-1 ring-[color-mix(in_srgb,var(--brand-navy)_15%,white)]',
  violet: 'bg-[color-mix(in_srgb,var(--brand-navy)_12%,white)] text-[var(--brand-navy)] ring-1 ring-[color-mix(in_srgb,var(--brand-navy)_18%,white)]',
  mint: 'bg-[color-mix(in_srgb,var(--brand-green)_14%,white)] text-[#1f7a4f] ring-1 ring-[color-mix(in_srgb,var(--brand-green)_22%,white)]',
  amber: 'bg-[color-mix(in_srgb,var(--brand-orange)_14%,white)] text-[var(--brand-orange)] ring-1 ring-[color-mix(in_srgb,var(--brand-orange)_22%,white)]',
  rose: 'bg-[color-mix(in_srgb,var(--brand-red)_12%,white)] text-[var(--brand-red)] ring-1 ring-[color-mix(in_srgb,var(--brand-red)_20%,white)]',
  indigo: 'bg-[color-mix(in_srgb,var(--brand-orange)_10%,white)] text-[var(--brand-navy)] ring-1 ring-[color-mix(in_srgb,var(--brand-orange)_18%,white)]',
  peach: 'bg-[color-mix(in_srgb,var(--brand-orange-light)_18%,white)] text-[var(--brand-orange)] ring-1 ring-[color-mix(in_srgb,var(--brand-orange-light)_28%,white)]',
} as const

/** Pastel theme applied to all KPI cards in one analytics grid row. */
export const KPI_ROW_THEMES = [
  {
    card: 'border-[#DDD6FE] bg-[#F5F3FF] dark:border-indigo-900/45 dark:bg-indigo-950/30',
    label: 'text-[#6D5BD0] dark:text-indigo-300',
    iconWrap: 'bg-[#EDE9FE] dark:bg-indigo-900/55',
    iconColor: 'text-[#6366F1] dark:text-indigo-400',
    insight: 'text-[#5B51C8] dark:text-indigo-300',
  },
  {
    card: 'border-[#A7F3D0] bg-[#ECFDF5] dark:border-emerald-900/45 dark:bg-emerald-950/30',
    label: 'text-[#059669] dark:text-emerald-300',
    iconWrap: 'bg-[#D1FAE5] dark:bg-emerald-900/55',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    insight: 'text-[#047857] dark:text-emerald-300',
  },
  {
    card: 'border-[#BFDBFE] bg-[#EFF6FF] dark:border-sky-900/45 dark:bg-sky-950/30',
    label: 'text-[#2563EB] dark:text-sky-300',
    iconWrap: 'bg-[#DBEAFE] dark:bg-sky-900/55',
    iconColor: 'text-sky-600 dark:text-sky-400',
    insight: 'text-[#1D4ED8] dark:text-sky-300',
  },
  {
    card: 'border-[#A5F3FC] bg-[#ECFEFF] dark:border-cyan-900/45 dark:bg-cyan-950/30',
    label: 'text-[#0891B2] dark:text-cyan-300',
    iconWrap: 'bg-[#CFFAFE] dark:bg-cyan-900/55',
    iconColor: 'text-cyan-600 dark:text-cyan-400',
    insight: 'text-[#0E7490] dark:text-cyan-300',
  },
] as const

export type KpiRowTheme = (typeof KPI_ROW_THEMES)[number]
