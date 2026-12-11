import { useMemo, useState, type ReactNode } from 'react'
import { Calendar, Download, Filter, GitCompareArrows, Store } from 'lucide-react'
import { Button, FilterSelect, FilterSelectItem, IconButton } from '@afterlead/ui'

import {
  ANALYTICS_PERIODS,
  type AnalyticsUrlFilters,
} from '@/components/analytics/use-analytics-filters'
import { useBelowMd } from '@/components/layout/use-breakpoint'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import type { AnalyticsCompareMode, AnalyticsPreset } from '@/lib/analytics-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const PERIOD_LABEL: Record<AnalyticsPreset, MessageKey> = {
  today: 'period.today',
  yesterday: 'period.yesterday',
  '7d': 'period.7d',
  '30d': 'period.30d',
  '90d': 'period.90d',
  month: 'period.month',
  lastMonth: 'period.lastMonth',
  custom: 'period.custom',
}

const PERIOD_HINT: Partial<Record<AnalyticsPreset, MessageKey>> = {
  today: 'period.today.hint',
  yesterday: 'period.yesterday.hint',
  '7d': 'period.7d.hint',
  '30d': 'period.30d.hint',
  '90d': 'period.90d.hint',
  month: 'period.month.hint',
  lastMonth: 'period.lastMonth.hint',
  custom: 'period.custom.hint',
}

const COMPARE_LABEL: Record<AnalyticsCompareMode, MessageKey> = {
  previous: 'analyticsUi.compare.previous',
  year: 'analyticsUi.compare.year',
  none: 'analyticsUi.compare.none',
}

type ShopOption = { id: string; name: string }

const PILL =
  'h-7 gap-1.5 rounded-full px-3 text-button font-medium shadow-none'

function PeriodControl({
  filters,
  onChange,
  periodOptions,
  t,
}: {
  filters: AnalyticsUrlFilters
  onChange: (next: Partial<AnalyticsUrlFilters>) => void
  periodOptions: Array<{ key: AnalyticsPreset; label: string; hint: string }>
  t: (key: MessageKey, vars?: Record<string, string | number>) => string
}) {
  const [periodOpen, setPeriodOpen] = useState(false)
  return (
    <Popover open={periodOpen} onOpenChange={setPeriodOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          aria-label={t('period.select')}
          className={PILL}
        >
          <Calendar className="size-3.5 opacity-70" aria-hidden />
          <span className="whitespace-nowrap">{t(PERIOD_LABEL[filters.preset])}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 rounded-xl p-1 shadow-pop" sideOffset={6}>
        <div role="radiogroup" aria-label={t('period.select')} className="flex flex-col">
          {periodOptions.map((opt) => {
            const selected = opt.key === filters.preset
            return (
              <Button
                key={opt.key}
                type="button"
                variant="tertiary"
                size="sm"
                role="radio"
                aria-checked={selected}
                onClick={() => {
                  onChange({ preset: opt.key })
                  setPeriodOpen(false)
                }}
                className={cn(
                  'h-auto flex-col items-start gap-0.5 rounded-lg px-3 py-2.5 text-start font-normal',
                  selected ? 'bg-surface-secondary' : 'hover:bg-surface-secondary/70',
                )}
              >
                <span className="text-label text-content">{opt.label}</span>
                {opt.hint ? (
                  <span className="text-details text-content-secondary">{opt.hint}</span>
                ) : null}
              </Button>
            )
          })}
        </div>
        {filters.preset === 'custom' ? (
          <div className="flex flex-col gap-1.5 border-t border-surface-border px-3 py-2">
            <label className="text-label-sm flex items-center gap-2 text-content-secondary">
              {t('home.customFrom')}
              <input
                type="date"
                value={filters.from ?? ''}
                onChange={(e) => onChange({ from: e.target.value || undefined })}
                className="h-8 flex-1 rounded-lg border border-surface-border bg-surface-2 px-2 text-content"
              />
            </label>
            <label className="text-label-sm flex items-center gap-2 text-content-secondary">
              {t('home.customTo')}
              <input
                type="date"
                value={filters.to ?? ''}
                onChange={(e) => onChange({ to: e.target.value || undefined })}
                className="h-8 flex-1 rounded-lg border border-surface-border bg-surface-2 px-2 text-content"
              />
            </label>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}

function FilterControls({
  filters,
  onChange,
  shops,
  onExport,
  periodOptions,
  t,
  className,
}: {
  filters: AnalyticsUrlFilters
  onChange: (next: Partial<AnalyticsUrlFilters>) => void
  shops?: ShopOption[]
  onExport?: () => void
  periodOptions: Array<{ key: AnalyticsPreset; label: string; hint: string }>
  t: (key: MessageKey, vars?: Record<string, string | number>) => string
  className?: string
}) {
  return (
    <div className={cn('flex min-w-0 flex-wrap items-center gap-1.5', className)}>
      <PeriodControl filters={filters} onChange={onChange} periodOptions={periodOptions} t={t} />
      <FilterSelect
        value={filters.compare}
        onValueChange={(v) => onChange({ compare: v as AnalyticsCompareMode })}
        aria-label={t('analyticsUi.compare')}
        className={cn(PILL, 'min-w-[10.5rem]')}
      >
        {(['previous', 'year', 'none'] as const).map((mode) => (
          <FilterSelectItem key={mode} value={mode}>
            <span className="inline-flex items-center gap-1.5">
              {mode !== 'none' ? <GitCompareArrows className="size-3.5 opacity-70" aria-hidden /> : null}
              {t(COMPARE_LABEL[mode])}
            </span>
          </FilterSelectItem>
        ))}
      </FilterSelect>

      {shops && shops.length > 0 ? (
        <FilterSelect
          value={filters.boutiqueId ?? ''}
          onValueChange={(v) => onChange({ boutiqueId: v || null })}
          aria-label={t('analyticsUi.shop')}
          className={cn(PILL, 'min-w-[8rem]')}
        >
          <FilterSelectItem value="">
            <span className="inline-flex items-center gap-1.5">
              <Store className="size-3.5 opacity-70" aria-hidden />
              {t('analyticsUi.shopAll')}
            </span>
          </FilterSelectItem>
          {shops.map((s) => (
            <FilterSelectItem key={s.id} value={s.id}>
              {s.name}
            </FilterSelectItem>
          ))}
        </FilterSelect>
      ) : null}

      {onExport ? (
        <IconButton
          type="button"
          variant="secondary"
          size="icon-sm"
          label={t('analyticsUi.export')}
          icon={<Download className="size-3.5" aria-hidden />}
          onClick={onExport}
          className="size-7 rounded-full shadow-none"
        />
      ) : null}
    </div>
  )
}

/**
 * Analytique chrome:
 * ≥1100 — one line (title · period · compare · boutique · export);
 * <1100 — title on its own line, controls wrap under;
 * <768 — controls collapse into « Filtres » bottom sheet.
 */
export function AnalyticsPageHeader({
  title,
  filters,
  onChange,
  shops,
  onExport,
  className,
}: {
  title: string
  filters: AnalyticsUrlFilters
  onChange: (next: Partial<AnalyticsUrlFilters>) => void
  shops?: ShopOption[]
  onExport?: () => void
  exportLabel?: string
  trailing?: ReactNode
  className?: string
}) {
  const { t } = useI18n()
  const phone = useBelowMd()
  const [filtersOpen, setFiltersOpen] = useState(false)

  const periodOptions = useMemo(
    () =>
      ANALYTICS_PERIODS.map((key) => ({
        key,
        label: t(PERIOD_LABEL[key]),
        hint: PERIOD_HINT[key] ? t(PERIOD_HINT[key]!) : '',
      })),
    [t],
  )

  return (
    <div
      className={cn(
        'flex gap-3',
        // ≥1100: single row; below: title alone, controls under
        'max-[1099px]:flex-col max-[1099px]:items-stretch',
        'min-[1100px]:flex-row min-[1100px]:flex-nowrap min-[1100px]:items-center min-[1100px]:justify-between',
        className,
      )}
    >
      <h1 className="text-chart-value shrink-0 text-content">{title}</h1>

      {phone ? (
        <>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className={cn(PILL, 'self-start')}
            onClick={() => setFiltersOpen(true)}
          >
            <Filter className="size-3.5 opacity-70" aria-hidden />
            {t('analyticsUi.filters')}
          </Button>
          <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
            <SheetContent side="bottom" className="flex max-h-[85vh] flex-col gap-0 overflow-hidden rounded-t-2xl p-0">
              <SheetHeader className="border-b border-surface-border px-4 py-3">
                <SheetTitle>{t('analyticsUi.filters')}</SheetTitle>
              </SheetHeader>
              <div className="overflow-auto px-4 py-4">
                <FilterControls
                  filters={filters}
                  onChange={onChange}
                  shops={shops}
                  onExport={
                    onExport
                      ? () => {
                          setFiltersOpen(false)
                          onExport()
                        }
                      : undefined
                  }
                  periodOptions={periodOptions}
                  t={t}
                  className="flex-col items-stretch sm:flex-row sm:flex-wrap"
                />
              </div>
            </SheetContent>
          </Sheet>
        </>
      ) : (
        <FilterControls
          filters={filters}
          onChange={onChange}
          shops={shops}
          onExport={onExport}
          periodOptions={periodOptions}
          t={t}
          className="min-[1100px]:justify-end"
        />
      )}
    </div>
  )
}
