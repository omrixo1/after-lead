import type { ChartSeriesDef } from '@/components/charts/chart-export'
import {
  formatChartCount,
  formatChartMoneyFull,
  formatChartTooltipDate,
} from '@/components/charts/chart-format'
import { CHART_CSS_VARS } from '@/components/charts/chart-tokens'
import { useI18n } from '@/lib/i18n'

type TipPayload = {
  dataKey?: string | number
  value?: number | string
  color?: string
  name?: string
}

/**
 * Dark tooltip §8: #1b1b1b, radius 8, title 13/650, rows with colour dot + chip value.
 * No arrow (Recharts default arrow omitted by custom content).
 */
export function ChartTooltipContent({
  active,
  label,
  payload,
  series,
  money = false,
  locale = 'fr-TN',
  showTotal = true,
  /** White card tooltip (Analytique 2026); default stays dark Accueil style. */
  light = false,
}: {
  active?: boolean
  label?: string | number
  payload?: TipPayload[]
  series: ChartSeriesDef[]
  money?: boolean
  locale?: string
  showTotal?: boolean
  light?: boolean
}) {
  const { t, locale: i18nLocale } = useI18n()
  const loc = locale || i18nLocale
  if (!active || !payload?.length) return null
  const byKey = new Map(payload.map((p) => [String(p.dataKey), p]))
  const rows = series
    .map((s) => {
      const p = byKey.get(s.key)
      const raw = p?.value
      const value = typeof raw === 'number' ? raw : Number(raw ?? 0)
      return { ...s, value: Number.isFinite(value) ? value : 0 }
    })
    .filter((r) => byKey.has(r.key))
  const primary = rows.find((r) => !r.comparison)
  const compare = rows.find((r) => r.comparison)
  const delta =
    primary && compare && compare.value !== 0
      ? Math.round(((primary.value - compare.value) / Math.abs(compare.value)) * 1000) / 10
      : primary && compare && compare.value === 0
        ? null
        : null
  const total = rows.reduce((s, r) => s + r.value, 0)
  const fmt = (v: number) => (money ? formatChartMoneyFull(v) : formatChartCount(v, loc))
  // Different meanings (e.g. Commandes vs compare) → never a Total row.
  const allowTotal = showTotal && rows.length > 1 && !rows.some((r) => r.comparison)

  if (light) {
    return (
      <div className="min-w-[180px] rounded-xl bg-card px-3 py-2.5 text-content shadow-pop">
        <p className="text-label mb-2">{formatChartTooltipDate(String(label ?? ''), loc)}</p>
        <ul className="space-y-1.5">
          {rows.map((r) => (
            <li key={r.key} className="text-body-sm flex items-center justify-between gap-3">
              <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                <span className="size-2 shrink-0 rounded-full" style={{ background: r.color }} aria-hidden />
                <span className="truncate text-content-secondary">{r.label}</span>
              </span>
              <span className="text-label tabular-nums">{fmt(r.value)}</span>
            </li>
          ))}
        </ul>
        {delta != null && Number.isFinite(delta) ? (
          <p className="text-details mt-2 border-t border-surface-border pt-2 text-content-secondary">
            {delta > 0 ? '↑' : delta < 0 ? '↓' : '—'} {Math.abs(delta)} %
          </p>
        ) : null}
      </div>
    )
  }

  return (
    <div
      className="min-w-[180px] rounded-lg px-3 py-2.5 shadow-pop"
      style={{
        background: CHART_CSS_VARS.tooltipBg,
        color: CHART_CSS_VARS.tooltipFg,
      }}
    >
      <p className="mb-2 text-body-md leading-4" style={{ color: CHART_CSS_VARS.tooltipFg }}>
        {formatChartTooltipDate(String(label ?? ''), loc)}
      </p>
      <ul className="space-y-1.5">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center justify-between gap-3 text-body-sm">
            <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
              <span className="size-2 shrink-0 rounded-full" style={{ background: r.color }} aria-hidden />
              <span className="truncate" style={{ color: CHART_CSS_VARS.tooltipMuted }}>
                {r.label}
              </span>
            </span>
            <span
              className="shrink-0 rounded px-1.5 py-0.5 text-body-md font-semibold tabular-nums"
              style={{ background: CHART_CSS_VARS.tooltipChip, color: CHART_CSS_VARS.tooltipFg }}
            >
              {fmt(r.value)}
            </span>
          </li>
        ))}
      </ul>
      {allowTotal ? (
        <div
          className="mt-2 flex items-center justify-between border-t pt-2 text-body-sm"
          style={{ borderColor: '#ffffff1f' }}
        >
          <span style={{ color: CHART_CSS_VARS.tooltipMuted }}>{t('chart.total')}</span>
          <span
            className="rounded px-1.5 py-0.5 text-body-md font-semibold tabular-nums"
            style={{ background: CHART_CSS_VARS.tooltipChip }}
          >
            {fmt(total)}
          </span>
        </div>
      ) : null}
    </div>
  )
}
