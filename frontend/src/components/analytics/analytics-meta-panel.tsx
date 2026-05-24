import { Loader2, Pencil } from 'lucide-react'
import { Link } from 'react-router-dom'

import { PASTEL } from '@/components/analytics/analytics-dashboard-shared'
import {
  AnalyticsCard,
  SectionDesc,
  SectionTitle,
  formatRoas,
} from '@/components/analytics/analytics-dashboard-ui'
import { Button } from '@/components/ui/button'
import type { AnalyticsSummaryMetrics } from '@/lib/analytics-api'
import { formatMoney, type DisplayCurrency } from '@/lib/format-money'
import { cn } from '@/lib/utils'

export default function AnalyticsMetaPanel({
  summary,
  reportingCurrency,
  effectiveAdSpend,
  metaLiveConnected,
  metaMetricsLoading,
  periodFrom,
  periodTo,
  fxRate,
  fxRateDate,
  onEditAdSpend,
}: {
  summary: AnalyticsSummaryMetrics
  reportingCurrency: DisplayCurrency
  effectiveAdSpend: number
  metaLiveConnected: boolean
  metaMetricsLoading: boolean
  periodFrom: string
  periodTo: string
  fxRate: number
  fxRateDate: string
  onEditAdSpend: () => void
}) {
  return (
    <AnalyticsCard accent="indigo">
      <div className="flex items-center justify-between">
        <div>
          <SectionTitle>Publicité Meta</SectionTitle>
          <SectionDesc>
            {metaLiveConnected
              ? 'Dépenses synchronisées depuis Meta Ads'
              : 'Saisie manuelle du budget'}
          </SectionDesc>
        </div>
        {!metaLiveConnected ? (
          <Button type="button" size="icon" variant="ghost" className="size-8" onClick={onEditAdSpend}>
            <Pencil className="size-4" />
          </Button>
        ) : null}
      </div>
      <p className="mt-4 text-3xl font-bold tabular-nums text-[#1F2937] dark:text-foreground">
        {metaLiveConnected && metaMetricsLoading ? (
          <Loader2 className="inline size-8 animate-spin text-[#6D28D9]" />
        ) : (
          formatMoney(effectiveAdSpend, reportingCurrency)
        )}
      </p>
      <p className="text-xs text-[#6B7280]">
        {metaLiveConnected
          ? `Période ${periodFrom} → ${periodTo} (Meta live)`
          : 'Budget ce mois (saisie manuelle)'}
      </p>
      <p className="mt-1 text-[10px] text-muted-foreground">
        Taux USD→TND {fxRate} · {fxRateDate}
      </p>
      <div className={cn('mt-6 grid grid-cols-2 gap-4 rounded-xl p-4', PASTEL.indigo)}>
        <div>
          <p className="text-xs opacity-80">ROAS</p>
          <p className="text-xl font-bold">{formatRoas(summary.roas ?? 0)}</p>
        </div>
        <div>
          <p className="text-xs opacity-80">Coût / lead</p>
          <p className="text-xl font-bold tabular-nums">
            {formatMoney(summary.costPerLead ?? summary.cac, reportingCurrency)}
          </p>
        </div>
      </div>
      {metaLiveConnected ? (
        <Button
          type="button"
          variant="outline"
          className="mt-6 w-full border-[#C7D2FE] bg-[#EEF2FF]/50 hover:bg-[#EEF2FF]"
          asChild
        >
          <Link to="/meta-ads">Voir le détail Meta Ads →</Link>
        </Button>
      ) : (
        <>
          <p className="mt-6 text-center text-xs text-[#6B7280]">— Meta API non connectée —</p>
          <Button
            type="button"
            variant="outline"
            className="mt-3 w-full border-[#C7D2FE] bg-[#EEF2FF]/50 hover:bg-[#EEF2FF]"
            asChild
          >
            <Link to="/integrations/meta">Connecter Meta Ads pour données live →</Link>
          </Button>
        </>
      )}
    </AnalyticsCard>
  )
}
