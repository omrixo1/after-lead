import type { CalendarTone } from '@/lib/calendar-api'

/** Soft tinted block + 3 px left bar tokens. */
export const TONE_STYLE: Record<
  CalendarTone,
  { bar: string; bg: string; title: string }
> = {
  info: {
    bar: 'bg-[color:var(--status-info)]',
    bg: 'bg-[color-mix(in_srgb,var(--status-info)_12%,transparent)]',
    title: 'text-content',
  },
  warning: {
    bar: 'bg-[color:var(--status-warning)]',
    bg: 'bg-[color-mix(in_srgb,var(--status-warning)_12%,transparent)]',
    title: 'text-content',
  },
  success: {
    bar: 'bg-[color:var(--status-success)]',
    bg: 'bg-[color-mix(in_srgb,var(--status-success)_12%,transparent)]',
    title: 'text-content',
  },
  caution: {
    bar: 'bg-[color:var(--status-caution,var(--chart-orange))]',
    bg: 'bg-[color-mix(in_srgb,var(--chart-orange)_12%,transparent)]',
    title: 'text-content',
  },
  critical: {
    bar: 'bg-[color:var(--status-critical)]',
    bg: 'bg-[color-mix(in_srgb,var(--status-critical)_12%,transparent)]',
    title: 'text-content',
  },
  neutral: {
    bar: 'bg-content-secondary',
    bg: 'bg-surface-secondary',
    title: 'text-content',
  },
  violet: {
    bar: 'bg-[color:var(--chart-indigo,#6366f1)]',
    bg: 'bg-[color-mix(in_srgb,var(--chart-indigo,#6366f1)_12%,transparent)]',
    title: 'text-content',
  },
}

export const TONE_DOT: Record<CalendarTone, string> = {
  info: 'bg-[color:var(--status-info)]',
  warning: 'bg-[color:var(--status-warning)]',
  success: 'bg-[color:var(--status-success)]',
  caution: 'bg-[color:var(--chart-orange)]',
  critical: 'bg-[color:var(--status-critical)]',
  neutral: 'bg-content-secondary',
  violet: 'bg-[color:var(--chart-indigo,#6366f1)]',
}
