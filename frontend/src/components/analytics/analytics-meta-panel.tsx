import { Loader2, Pencil } from 'lucide-react'
import { Link } from 'react-router-dom'

import { PASTEL } from '@/components/analytics/analytics-dashboard-shared'
import {
  AnalyticsCard,
  SectionDesc,
  SectionTitle,
  formatRoas,
} from '@/components/analytics/analytics-dashboard-ui'
import { DualMoney } from '@/components/analytics/dual-money'
import { Button } from '@/components/ui/button'
import type { AnalyticsSummaryMetrics } from '@/lib/analytics-api'
import { cn } from '@/lib/utils'

export default function AnalyticsMetaPanel({
  summary,
  effectiveAdSpend,
  metaLiveConnected,
  metaMetricsLoading,
  periodFrom,
  periodTo,
  fxRate,
  fxRateDate,
  utmCoverageRate = 0,
  onEditAdSpend,
}: {
  summary: AnalyticsSummaryMetrics
  effectiveAdSpend: number
  metaLiveConnected: boolean
  metaMetricsLoading: boolean
  periodFrom: string
  periodTo: string
  fxRate: number | null
  fxRateDate: string
  utmCoverageRate?: number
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
          <DualMoney value={effectiveAdSpend} fxRate={fxRate} />
        )}
      </p>
      <p className="text-xs text-[#6B7280]">
        {metaLiveConnected
          ? `Période ${periodFrom} → ${periodTo} (Meta live)`
          : 'Budget ce mois (saisie manuelle, USD)'}
      </p>
      {fxRate != null && fxRate > 0 ? (
        <p className="mt-1 text-[10px] text-muted-foreground">
          Taux USD→TND {fxRate} · {fxRateDate}
        </p>
      ) : null}
      <div className={cn('mt-6 grid grid-cols-2 gap-4 rounded-xl p-4', PASTEL.indigo)}>
        <div>
          <p className="text-xs opacity-80">ROAS</p>
          <p className="text-xl font-bold">{formatRoas(summary.roas ?? 0)}</p>
        </div>
        <div>
          <p className="text-xs opacity-80">Coût / lead</p>
          <p className="text-xl font-bold tabular-nums">
            <DualMoney value={summary.costPerLead} fxRate={fxRate} />
          </p>
        </div>
      </div>
      {metaLiveConnected && utmCoverageRate < 0.1 ? (
        <div
          className="mt-4 rounded-lg border border-[#C7D2FE] bg-[#EEF2FF]/80 px-3 py-2.5 dark:border-indigo-900/50 dark:bg-indigo-950/30"
          role="status"
        >
          <p className="text-xs text-[#4338CA] dark:text-indigo-200">
            Activez le tracking UTM sur vos publicités Meta pour voir le ROAS par campagne.{' '}
            <a
              href="https://developers.facebook.com/docs/marketing-api/tracking-specs"
              target="_blank"
              rel="noreferrer"
              className="font-medium underline underline-offset-2"
            >
              Guide d&apos;installation UTM
            </a>
          </p>
        </div>
      ) : null}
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
