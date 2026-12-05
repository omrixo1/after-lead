import { useMemo, useState } from 'react'
import { Calendar } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { KPI_PERIODS, type KpiPeriod } from '@/components/charts/use-kpi-period'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const LABEL_KEY = {
  today: 'period.today',
  '7d': 'period.7d',
  '30d': 'period.30d',
  month: 'period.month',
} as const

const HINT_KEY = {
  today: 'period.today.hint',
  '7d': 'period.7d.hint',
  '30d': 'period.30d.hint',
  month: 'period.month.hint',
} as const

/**
 * Shopify-style period selector: secondary button + popover radio list (title + grey subtitle).
 */
export function PeriodSelect({
  value,
  onChange,
  className,
}: {
  value: KpiPeriod
  onChange: (next: KpiPeriod) => void
  className?: string
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)

  const options = useMemo(
    () =>
      KPI_PERIODS.map((key) => ({
        key,
        label: t(LABEL_KEY[key]),
        hint: t(HINT_KEY[key]),
      })),
    [t],
  )

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          aria-label={t('period.select')}
          className={cn(
            'h-auto min-h-10 self-stretch shrink-0 gap-2 rounded-[20px] bg-surface shadow-card border-0-secondary px-4 font-medium text-foreground shadow-none hover:bg-surface-fill',
            className,
          )}
        >
          <Calendar className="size-3.5 opacity-70" aria-hidden />
          <span className="whitespace-nowrap">{t(LABEL_KEY[value])}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 rounded-xl p-1 shadow-pop" sideOffset={6}>
        <div role="radiogroup" aria-label={t('period.select')} className="flex flex-col">
          {options.map((opt) => {
            const selected = opt.key === value
            return (
              <Button
                key={opt.key}
                type="button"
                variant="tertiary"
                size="sm"
                role="radio"
                aria-checked={selected}
                data-al-item=""
                onClick={() => {
                  onChange(opt.key)
                  setOpen(false)
                }}
                className={cn(
                  'h-auto flex-col items-start gap-0.5 rounded-lg px-3 py-2.5 text-start font-normal',
                  selected ? 'bg-surface-secondary' : 'hover:bg-surface-secondary/70',
                )}
              >
                <span className="text-sm font-medium leading-5 text-foreground">{opt.label}</span>
                <span className="text-xs font-normal leading-4 text-muted-foreground">{opt.hint}</span>
              </Button>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}
