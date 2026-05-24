import type { AnalyticsSummaryMetrics } from '@/lib/analytics-api'
import { formatMoney, type DisplayCurrency } from '@/lib/format-money'
import { academySuccessText, academyTrendDown } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

import { AnalyticsCard, SectionDesc, SectionTitle, formatRoas } from '@/components/analytics/analytics-dashboard-ui'

export default function AnalyticsBeRoasPanel({
  summary,
  reportingCurrency,
  animateReady,
  beRoasDisplay,
}: {
  summary: AnalyticsSummaryMetrics
  reportingCurrency: DisplayCurrency
  animateReady: boolean
  beRoasDisplay: number | null
}) {
  const roasPct =
    beRoasDisplay != null
      ? Math.min(
          100,
          Math.round(((summary.roas ?? 0) / Math.max(summary.roas ?? 0, beRoasDisplay, 0.01)) * 100),
        )
      : 0
  const beMarkerPct =
    beRoasDisplay != null
      ? Math.min(
          95,
          Math.round((beRoasDisplay / Math.max(summary.roas ?? 0, beRoasDisplay, 0.01)) * 100),
        )
      : 0

  return (
    <AnalyticsCard accent="amber">
      <SectionTitle>Analyse seuil de rentabilité</SectionTitle>
      <SectionDesc>ROAS actuel vs point mort</SectionDesc>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <div>
          <p className="text-xs text-[#6B7280]">BE ROAS</p>
          <p className="text-2xl font-bold tabular-nums">
            {beRoasDisplay != null ? formatRoas(beRoasDisplay) : '—'}
          </p>
          <p className="text-xs text-[#6B7280]/80">
            {beRoasDisplay != null ? 'seuil minimum (COGS + pub)' : 'COGS requis'}
          </p>
        </div>
        <RoasActualBlock summary={summary} beRoasDisplay={beRoasDisplay} />
      </div>
      <div className="mt-6">
        <div className="relative h-3 rounded-full bg-[#F3F4F6] dark:bg-muted">
          <div
            className={cn(
              'absolute top-0 h-full rounded-full bg-gradient-to-r from-[#FCD34D] via-[#A7F3D0] to-[#6EE7B7] transition-all duration-700',
              animateReady && beRoasDisplay != null ? `w-[${roasPct}%]` : 'w-0',
            )}
          />
          {beRoasDisplay != null ? (
            <div
              className={cn(
                'absolute top-1/2 size-3 -translate-y-1/2 rounded-full border-2 border-white bg-[#F59E0B] shadow transition-all duration-700',
                animateReady ? `left-[${beMarkerPct}%]` : 'left-0',
              )}
              title="Seuil BE"
            />
          ) : null}
        </div>
        <div className="mt-2 flex justify-between text-xs text-[#6B7280]">
          <span>BE {beRoasDisplay != null ? formatRoas(beRoasDisplay) : '—'}</span>
          <span>Actuel {formatRoas(summary.roas ?? 0)}</span>
        </div>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-4 text-sm">
        <div>
          <p className="text-[#6B7280]">COGS / commande</p>
          <p className="font-semibold tabular-nums">{formatMoney(summary.cogsPerOrder, reportingCurrency)}</p>
        </div>
        <TotalCostBlock summary={summary} reportingCurrency={reportingCurrency} />
      </div>
    </AnalyticsCard>
  )
}

function RoasActualBlock({
  summary,
  beRoasDisplay,
}: {
  summary: AnalyticsSummaryMetrics
  beRoasDisplay: number | null
}) {
  return (
    <div>
      <p className="text-xs text-[#6B7280]">ROAS actuel</p>
      <p
        className={cn(
          'text-2xl font-bold tabular-nums',
          beRoasDisplay != null && (summary.roas ?? 0) >= beRoasDisplay
            ? academySuccessText
            : academyTrendDown,
        )}
      >
        {formatRoas(summary.roas ?? 0)}
      </p>
      {beRoasDisplay != null && beRoasDisplay > 0 && (summary.roas ?? 0) >= beRoasDisplay ? (
        <p className={cn('text-xs', academySuccessText)}>
          ✅ {((summary.roas ?? 0) / beRoasDisplay).toFixed(1)}× au-dessus du seuil
        </p>
      ) : null}
    </div>
  )
}

function TotalCostBlock({
  summary,
  reportingCurrency,
}: {
  summary: AnalyticsSummaryMetrics
  reportingCurrency: DisplayCurrency
}) {
  return (
    <div>
      <p className="text-[#6B7280]">Coût total / cmd</p>
      <p className="font-semibold tabular-nums">
        {formatMoney(summary.totalCostPerOrder, reportingCurrency)}
      </p>
    </div>
  )
}
