import { useState, type ReactNode } from 'react'
import { Download, Filter, GitCompareArrows, Store } from 'lucide-react'
import { Button, FilterSelect, FilterSelectItem, IconButton } from '@afterlead/ui'

import {
  ANALYTICS_PERIODS,
  type AnalyticsUrlFilters,
} from '@/components/analytics/use-analytics-filters'
import { useBelowMd } from '@/components/layout/use-breakpoint'
import {
  PeriodPicker,
  PERIOD_TRIGGER_SM,
  type PeriodPresetKey,
  type PeriodValue,
} from '@/components/ui/period-picker'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import type { AnalyticsCompareMode } from '@/lib/analytics-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const COMPARE_LABEL: Record<AnalyticsCompareMode, MessageKey> = {
  previous: 'analyticsUi.compare.previous',
  year: 'analyticsUi.compare.year',
  none: 'analyticsUi.compare.none',
}

const ANALYTICS_PRESETS = ANALYTICS_PERIODS.filter((k) => k !== 'custom') as PeriodPresetKey[]

type ShopOption = { id: string; name: string }

function FilterControls({
  filters,
  onChange,
  shops,
  onExport,
  t,
  className,
}: {
  filters: AnalyticsUrlFilters
  onChange: (next: Partial<AnalyticsUrlFilters>) => void
  shops?: ShopOption[]
  onExport?: () => void
  t: (key: MessageKey, vars?: Record<string, string | number>) => string
  className?: string
}) {
  const periodValue: PeriodValue = {
    preset: filters.preset,
    from: filters.from,
    to: filters.to,
  }

  return (
    <div className={cn('flex min-w-0 flex-wrap items-center gap-1.5', className)}>
      <PeriodPicker
        presets={ANALYTICS_PRESETS}
        value={periodValue}
        allowCustom
        align="end"
        size="sm"
        onChange={(next) => {
          if (next.preset === 'custom') {
            onChange({ preset: 'custom', from: next.from, to: next.to })
          } else {
            onChange({ preset: next.preset, from: undefined, to: undefined })
          }
        }}
      />
      <FilterSelect
        value={filters.compare}
        onValueChange={(v) => onChange({ compare: v as AnalyticsCompareMode })}
        aria-label={t('analyticsUi.compare')}
        className={cn(PERIOD_TRIGGER_SM, 'min-w-[10.5rem]')}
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
          className={cn(PERIOD_TRIGGER_SM, 'min-w-[8rem]')}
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
          className="size-8 rounded-lg border-0 bg-surface-secondary shadow-none hover:bg-surface-fill"
        />
      ) : null}
    </div>
  )
}

/**
 * Analytique chrome (filters only — module title lives in the nav):
 * ≥768 — period · compare · boutique · export on one row;
 * <768 — controls collapse into « Filtres » bottom sheet.
 */
export function AnalyticsPageHeader({
  filters,
  onChange,
  shops,
  onExport,
  className,
}: {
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

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-3',
        phone ? 'justify-start' : 'justify-end',
        className,
      )}
    >
      {phone ? (
        <>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className={cn(PERIOD_TRIGGER_SM, 'self-start')}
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
          t={t}
          className="min-[1100px]:justify-end"
        />
      )}
    </div>
  )
}
