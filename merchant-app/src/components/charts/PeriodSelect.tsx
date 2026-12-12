import { KPI_PERIODS, type KpiPeriod } from '@/components/charts/use-kpi-period'
import { PeriodPicker } from '@/components/ui/period-picker'

/**
 * Commandes KPI period — thin wrapper around the shared PeriodPicker.
 * @deprecated Prefer PeriodPicker directly; kept for existing Commandes imports.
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
  return (
    <PeriodPicker
      presets={KPI_PERIODS}
      value={{ preset: value }}
      onChange={(next) => onChange(next.preset as KpiPeriod)}
      size="md"
      className={className}
    />
  )
}
