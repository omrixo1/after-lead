import type { AnalyticsSummaryMetrics } from '@/lib/analytics-api'
import { academySuccessText } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

import { DualMoney } from '@/components/analytics/dual-money'
import { AnalyticsCard, SectionDesc, SectionTitle } from '@/components/analytics/analytics-dashboard-ui'

export default function AnalyticsRevenueCascade({
  summary,
  fxRate,
}: {
  summary: AnalyticsSummaryMetrics
  fxRate: number | null
}) {
  return (
    <AnalyticsCard accent="mint">
      <SectionTitle>Cascade revenus</SectionTitle>
      <SectionDesc>De la valeur leads à la marge contributive</SectionDesc>
      <ul className="mt-5 space-y-3 text-sm text-[#1F2937] dark:text-foreground">
        <li className="flex justify-between gap-3">
          <span>Valeur leads</span>
          <DualMoney
            value={summary.leadsValue}
            fxRate={fxRate}
            className="font-semibold tabular-nums"
          />
        </li>
        <li className="flex justify-between gap-3 text-[#BE123C]">
          <span>▼ Non livrés</span>
          <DualMoney
            value={summary.notDeliveredRevenue}
            fxRate={fxRate}
            prefix="-"
            className="tabular-nums"
          />
        </li>
        <li className="flex justify-between gap-3 border-t border-[#E5E7EB] pt-3 font-semibold dark:border-border">
          <span>Revenu livré</span>
          <DualMoney value={summary.deliveredRevenue} fxRate={fxRate} className="tabular-nums" />
        </li>
        <li className="flex justify-between gap-3 text-[#B45309]">
          <span>▼ Retours</span>
          <DualMoney
            value={summary.returnsRevenue}
            fxRate={fxRate}
            prefix="-"
            className="tabular-nums"
          />
        </li>
        {(summary.returnCost ?? 0) > 0 ? (
          <li className="flex justify-between gap-3 text-[#B45309]">
            <span>▼ Coût retours</span>
            <DualMoney
              value={summary.returnCost}
              fxRate={fxRate}
              prefix="-"
              className="tabular-nums"
            />
          </li>
        ) : null}
        <li className="flex justify-between gap-3 border-t border-[#E5E7EB] pt-3 font-semibold dark:border-border">
          <span>Revenu net</span>
          <DualMoney
            value={summary.netRevenue ?? summary.deliveredRevenue}
            fxRate={fxRate}
            className={cn('tabular-nums', academySuccessText)}
          />
        </li>
        <li className="flex justify-between gap-3 text-[#6B7280]">
          <span>▼ COGS produit</span>
          <DualMoney value={summary.cogs} fxRate={fxRate} prefix="-" className="tabular-nums" />
        </li>
        {(summary.fulfillmentCost ?? 0) > 0 ? (
          <li className="flex justify-between gap-3 text-[#6B7280]">
            <span>▼ Coût fulfillment</span>
            <DualMoney
              value={summary.fulfillmentCost}
              fxRate={fxRate}
              prefix="-"
              className="tabular-nums"
            />
          </li>
        ) : null}
        <li className="flex justify-between gap-3 border-t border-[#E5E7EB] pt-3 font-semibold dark:border-border">
          <span>COGS total</span>
          <DualMoney value={summary.totalCogs} fxRate={fxRate} prefix="-" className="tabular-nums" />
        </li>
        <li className="flex justify-between gap-3 border-t border-[#E5E7EB] pt-3 font-semibold dark:border-border">
          <span>Marge brute</span>
          <span className="tabular-nums text-[#4338CA]">
            <DualMoney value={summary.grossMargin} fxRate={fxRate} />
            {summary.cogsReliable && summary.grossMarginPct != null ? (
              <span className="ml-1 text-xs font-normal text-[#6B7280]">
                ({(summary.grossMarginPct * 100).toFixed(1)} %)
              </span>
            ) : null}
          </span>
        </li>
        <li className="flex justify-between gap-3 text-[#6B7280]">
          <span>▼ Pub Meta</span>
          <DualMoney value={summary.adSpend} fxRate={fxRate} prefix="-" className="tabular-nums" />
        </li>
        <li className="flex justify-between gap-3 border-t border-[#E5E7EB] pt-3 text-lg font-bold dark:border-border">
          <span>Marge contributive</span>
          <span className="tabular-nums text-[#4338CA]">
            <DualMoney value={summary.contributionMargin} fxRate={fxRate} />
            {summary.contributionMarginPct != null ? (
              <span className="ml-1 text-xs font-normal text-[#6B7280]">
                ({(summary.contributionMarginPct * 100).toFixed(1)} %)
              </span>
            ) : null}
          </span>
        </li>
      </ul>
    </AnalyticsCard>
  )
}
