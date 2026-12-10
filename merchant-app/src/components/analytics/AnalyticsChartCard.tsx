import { ChartCard, type ChartCardProps } from '@/components/charts/ChartCard'
import { useI18n } from '@/lib/i18n'

/**
 * Analytics chart chrome — same ChartCard as Accueil (line reveal, toggle legend,
 * grid rgba(0,0,0,.06), axis 11px secondary). Defaults empty copy for analytics.
 */
export function AnalyticsChartCard(props: ChartCardProps) {
  const { t } = useI18n()
  return (
    <ChartCard
      legendBelow
      emptyMessage={props.emptyMessage ?? t('analyticsUi.empty.title')}
      {...props}
    />
  )
}

export type { ChartCardProps as AnalyticsChartCardProps }
