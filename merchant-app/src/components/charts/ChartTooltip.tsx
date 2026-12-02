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

export function ChartTooltipContent({
  active,
  label,
  payload,
  series,
  money = false,
  locale = 'fr-TN',
  showTotal = true,
}: {
  active?: boolean
  label?: string | number
  payload?: TipPayload[]
  series: ChartSeriesDef[]
  money?: boolean
  locale?: string
  showTotal?: boolean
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
  const total = rows.reduce((s, r) => s + r.value, 0)
  const fmt = (v: number) => (money ? formatChartMoneyFull(v) : formatChartCount(v, loc))

  return (
    <div
      className="min-w-[180px] rounded-[10px] border px-3 py-2 shadow-pop"
      style={{
        background: CHART_CSS_VARS.tooltipBg,
        borderColor: CHART_CSS_VARS.tooltipBorder,
        color: CHART_CSS_VARS.tooltipFg,
      }}
    >
      <p className="mb-1.5 text-[12px] font-medium text-neutral-500 dark:text-neutral-400">
        {formatChartTooltipDate(String(label ?? ''), loc)}
      </p>
      <ul className="space-y-1">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center justify-between gap-4 text-[12.5px]">
            <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
              <span className="size-2 shrink-0 rounded-full" style={{ background: r.color }} aria-hidden />
              <span className="truncate text-neutral-600 dark:text-neutral-300">{r.label}</span>
            </span>
            <span className="shrink-0 font-medium tabular-nums">{fmt(r.value)}</span>
          </li>
        ))}
      </ul>
      {showTotal && rows.length > 1 ? (
        <div className="mt-1.5 flex items-center justify-between border-t border-neutral-100 pt-1.5 text-[12.5px] dark:border-neutral-800">
          <span className="text-neutral-500">{t('chart.total')}</span>
          <span className="font-semibold tabular-nums">{fmt(total)}</span>
        </div>
      ) : null}
    </div>
  )
}
