import { formatMoney, formatMoneyCompact } from '@afterlead/shared'

/** Compact axis number: « 300 k » · « 1,2 M » · « 420 » (unit in the axis title). */
export function formatChartCompact(
  value: number,
  opts: { money?: boolean; locale?: string } = {},
): string {
  const n = Number.isFinite(value) ? value : 0
  if (opts.money) {
    // Drop the currency — ChartCard / YAxis title carries « TND ».
    return formatMoneyCompact(n, 'TND').replace(/\s*TND\s*$/, '').trim()
  }
  const abs = Math.abs(n)
  const locale = opts.locale ?? 'fr-TN'
  const fmt = (v: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(v)
  if (abs >= 1_000_000) return `${fmt(n / 1_000_000)} M`
  if (abs >= 1_000) return `${fmt(n / 1_000)} k`
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(n)
}

/** Full TND (3 decimals) for tooltips. */
export function formatChartMoneyFull(value: number): string {
  return formatMoney(value, 'TND')
}

export function formatChartCount(value: number, locale = 'fr-TN'): string {
  return new Intl.NumberFormat(locale).format(Number.isFinite(value) ? value : 0)
}

/**
 * Sparse X labels: "2 déc., 08:00" when the range is ≤ 2 days, else "2 déc.".
 * `day` may be ISO date (`YYYY-MM-DD`) or datetime.
 */
export function formatChartXLabel(
  day: string,
  opts: { rangeDays?: number; locale?: string; withTime?: boolean } = {},
): string {
  const locale = opts.locale ?? 'fr-TN'
  const raw = day.includes('T') ? day : `${day}T12:00:00`
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return day.slice(5)
  const rangeDays = opts.rangeDays ?? 30
  const withTime = opts.withTime ?? rangeDays <= 2
  if (withTime) {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d)
  }
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(d)
}

/** Tooltip header date. */
export function formatChartTooltipDate(day: string, locale = 'fr-TN'): string {
  const raw = day.includes('T') ? day : `${day}T12:00:00`
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return day
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d)
}

/** Pick ~maxLabels evenly spaced indices (always include first + last). */
export function sparseTickIndices(length: number, maxLabels = 7): number[] {
  if (length <= 0) return []
  if (length <= maxLabels) return Array.from({ length }, (_, i) => i)
  const out = new Set<number>([0, length - 1])
  const step = (length - 1) / (maxLabels - 1)
  for (let i = 1; i < maxLabels - 1; i++) out.add(Math.round(i * step))
  return [...out].sort((a, b) => a - b)
}

/**
 * X-axis ticks for Analytique line charts: weekly (~7d step) when the range is
 * ≥ 14 days, else sparse evenly spaced labels. Pass `plotWidth` to drop labels
 * on narrow cards (~1 label per 72 px, min 3 / max 9).
 */
export function chartXTickIndices(
  length: number,
  rangeDays?: number,
  plotWidth?: number,
): number[] {
  if (length <= 0) return []
  const maxFromWidth =
    plotWidth != null && plotWidth > 0
      ? Math.max(3, Math.min(9, Math.floor(plotWidth / 72)))
      : 7
  const days = rangeDays ?? length
  if (days >= 14 && length >= 14) {
    const step = maxFromWidth <= 4 ? 14 : 7
    const out: number[] = [0]
    for (let i = step; i < length - 1; i += step) out.push(i)
    if (out[out.length - 1] !== length - 1) out.push(length - 1)
    if (out.length > maxFromWidth) return sparseTickIndices(length, maxFromWidth)
    return out
  }
  return sparseTickIndices(length, Math.min(maxFromWidth, length))
}

/** Short date for spark tooltips (« 1 déc. »); caller wraps week/month with i18n. */
export function formatSparkBucketDate(
  day: string,
  aggregate: 'day' | 'week' | 'month',
  locale = 'fr-TN',
): string {
  const raw = day.includes('T') ? day : `${day}T12:00:00`
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return day
  if (aggregate === 'month') {
    return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(d)
  }
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(d)
}
