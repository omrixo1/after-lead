import type { CalendarTone } from '@/lib/calendar-api'

/** Mockup tone → CSS class suffix (t- / b-). */
export const TONE_CLASS: Record<CalendarTone, string> = {
  info: 'info',
  warning: 'warn',
  success: 'ok',
  caution: 'cau',
  critical: 'cri',
  neutral: 'neu',
  violet: 'vio',
}

export function toneBgClass(tone: CalendarTone): string {
  return `t-${TONE_CLASS[tone] ?? 'info'}`
}

export function toneBarClass(tone: CalendarTone): string {
  return `b-${TONE_CLASS[tone] ?? 'info'}`
}

/** Legacy class maps kept for any leftover consumers. */
export const TONE_STYLE: Record<CalendarTone, { bar: string; bg: string; title: string }> = {
  info: { bar: 'b-info', bg: 't-info', title: '' },
  warning: { bar: 'b-warn', bg: 't-warn', title: '' },
  success: { bar: 'b-ok', bg: 't-ok', title: '' },
  caution: { bar: 'b-cau', bg: 't-cau', title: '' },
  critical: { bar: 'b-cri', bg: 't-cri', title: '' },
  neutral: { bar: 'b-neu', bg: 't-neu', title: '' },
  violet: { bar: 'b-vio', bg: 't-vio', title: '' },
}

export const TONE_DOT: Record<CalendarTone, string> = {
  info: 'b-info',
  warning: 'b-warn',
  success: 'b-ok',
  caution: 'b-cau',
  critical: 'b-cri',
  neutral: 'b-neu',
  violet: 'b-vio',
}
