import type { DateRangePickerValue } from '@afterlead/ui'

import { AppDateRangePicker } from '@/components/ui/app-date-range-picker'

const KPI_PRESETS = ['today', 'yesterday', '7d', '30d', 'month', 'lastMonth'] as const

/** Commandes KPI period — shared DateRangePicker. */
export function PeriodSelect({
  value,
  onChange,
  className,
}: {
  value: DateRangePickerValue
  onChange: (next: DateRangePickerValue) => void
  className?: string
}) {
  return (
    <AppDateRangePicker
      presets={KPI_PRESETS}
      allowCustom
      value={value}
      onChange={onChange}
      className={className}
    />
  )
}
