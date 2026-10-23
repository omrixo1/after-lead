import { cn } from '@/lib/utils'
import { useI18n } from '@/lib/i18n'
import type { AnalyticsDateBase, AnalyticsFilters, AnalyticsPreset } from '@/lib/analytics-api'

type FiltersData = {
  members?: Array<{ id: string; name: string }>
  shops?: Array<{ id: string; name: string; provider: string }>
  channels?: string[]
}

const PRESETS: AnalyticsPreset[] = ['today', '7d', '30d', 'month', 'lastMonth', 'custom']

export function AnalyticsFilterBar({
  filters,
  onChange,
  filtersData,
  restricted,
}: {
  filters: AnalyticsFilters
  onChange: (next: AnalyticsFilters) => void
  filtersData?: FiltersData | null
  restricted?: boolean
}) {
  const { t } = useI18n()
  const members = filtersData?.members ?? []
  const shops = filtersData?.shops ?? []
  const channels = filtersData?.channels ?? []

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900">
      <label className="flex items-center gap-1.5 text-[12px] text-neutral-500">
        <span>{t('analytics.filter.period')}</span>
        <select
          className="h-9 rounded-lg border border-neutral-200 bg-transparent px-2 text-[13px] dark:border-neutral-700"
          value={filters.preset}
          onChange={(e) => onChange({ ...filters, preset: e.target.value as AnalyticsPreset })}
        >
          {PRESETS.map((p) => (
            <option key={p} value={p}>
              {t(`home.preset.${p}` as never)}
            </option>
          ))}
        </select>
      </label>

      {filters.preset === 'custom' ? (
        <>
          <input
            type="date"
            className="h-9 rounded-lg border border-neutral-200 px-2 text-[13px] dark:border-neutral-700 dark:bg-neutral-950"
            value={filters.from?.slice(0, 10) ?? ''}
            onChange={(e) => onChange({ ...filters, from: e.target.value })}
          />
          <input
            type="date"
            className="h-9 rounded-lg border border-neutral-200 px-2 text-[13px] dark:border-neutral-700 dark:bg-neutral-950"
            value={filters.to?.slice(0, 10) ?? ''}
            onChange={(e) => onChange({ ...filters, to: e.target.value })}
          />
        </>
      ) : null}

      <div
        className="inline-flex rounded-lg border border-neutral-200 p-0.5 dark:border-neutral-700"
        role="group"
        aria-label={t('home.dateBase')}
      >
        {(['created', 'action'] as AnalyticsDateBase[]).map((id) => (
          <button
            key={id}
            type="button"
            className={cn(
              'h-8 rounded-md px-2.5 text-[12px] font-medium',
              filters.dateBase === id
                ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                : 'text-neutral-600 dark:text-neutral-300',
            )}
            onClick={() => onChange({ ...filters, dateBase: id })}
          >
            {id === 'created' ? t('home.dateBase.createdShort') : t('home.dateBase.actionShort')}
          </button>
        ))}
      </div>

      {!restricted ? (
        <select
          className="h-9 min-w-[140px] rounded-lg border border-neutral-200 bg-transparent px-2 text-[13px] dark:border-neutral-700"
          value={filters.memberIds[0] ?? ''}
          onChange={(e) =>
            onChange({
              ...filters,
              memberIds: e.target.value ? [e.target.value] : [],
            })
          }
        >
          <option value="">{t('home.members')}</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      ) : null}

      <select
        className="h-9 min-w-[140px] rounded-lg border border-neutral-200 bg-transparent px-2 text-[13px] dark:border-neutral-700"
        value={filters.connectionId ?? ''}
        onChange={(e) => onChange({ ...filters, connectionId: e.target.value || null })}
      >
        <option value="">{t('analytics.filter.shop')}</option>
        {shops.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>

      <select
        className="h-9 min-w-[120px] rounded-lg border border-neutral-200 bg-transparent px-2 text-[13px] dark:border-neutral-700"
        value={filters.provider ?? ''}
        onChange={(e) => onChange({ ...filters, provider: e.target.value || null })}
      >
        <option value="">{t('analytics.filter.channel')}</option>
        {channels.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
    </div>
  )
}

export function formatDelta(delta: number | null | undefined, current?: number): string {
  if (delta == null) {
    if (current != null && current > 0) return 'Nouveau'
    return '—'
  }
  const sign = delta > 0 ? '+' : ''
  return `${sign}${delta}%`
}
