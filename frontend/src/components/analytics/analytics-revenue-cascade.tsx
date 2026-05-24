import type { AnalyticsSummaryMetrics } from '@/lib/analytics-api'
import { formatMoney, type DisplayCurrency } from '@/lib/format-money'
import { academySuccessText } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

import { AnalyticsCard, SectionDesc, SectionTitle } from '@/components/analytics/analytics-dashboard-ui'

export default function AnalyticsRevenueCascade({
  summary,
  reportingCurrency,
}: {
  summary: AnalyticsSummaryMetrics
  reportingCurrency: DisplayCurrency
}) {
  return (
    <AnalyticsCard accent="mint">
      <SectionTitle>Cascade revenus</SectionTitle>
      <SectionDesc>De la valeur leads à la marge contributive</SectionDesc>
      <ul className="mt-5 space-y-3 text-sm text-[#1F2937] dark:text-foreground">
        <li className="flex justify-between">
          <span>Valeur leads</span>
          <span className="font-semibold tabular-nums">
            {formatMoney(summary.leadsValue, reportingCurrency)}
          </span>
        </li>
        <li className="flex justify-between text-[#BE123C]">
          <span>▼ Non livrés</span>
          <span className="tabular-nums">-{formatMoney(summary.notDeliveredRevenue, reportingCurrency)}</span>
        </li>
        <li className="flex justify-between border-t border-[#E5E7EB] pt-3 font-semibold dark:border-border">
          <span>Revenu livré</span>
          <span className="tabular-nums">{formatMoney(summary.deliveredRevenue, reportingCurrency)}</span>
        </li>
        <li className="flex justify-between text-[#B45309]">
          <span>▼ Retours</span>
          <span className="tabular-nums">-{formatMoney(summary.returnsRevenue, reportingCurrency)}</span>
        </li>
        {(summary.returnCost ?? 0) > 0 ? (
          <li className="flex justify-between text-[#B45309]">
            <span>▼ Coût retours</span>
            <span className="tabular-nums">-{formatMoney(summary.returnCost, reportingCurrency)}</span>
          </li>
        ) : null}
        <li className="flex justify-between border-t border-[#E5E7EB] pt-3 font-semibold dark:border-border">
          <span>Revenu net</span>
          <span className={cn('tabular-nums', academySuccessText)}>
            {formatMoney(summary.netRevenue ?? summary.deliveredRevenue, reportingCurrency)}
          </span>
        </li>
        <li className="flex justify-between text-[#6B7280]">
          <span>▼ COGS produit</span>
          <span className="tabular-nums">-{formatMoney(summary.cogs, reportingCurrency)}</span>
        </li>
        {(summary.fulfillmentCost ?? 0) > 0 ? (
          <li className="flex justify-between text-[#6B7280]">
            <span>▼ Coût fulfillment</span>
            <span className="tabular-nums">-{formatMoney(summary.fulfillmentCost, reportingCurrency)}</span>
          </li>
        ) : null}
        <li className="flex justify-between border-t border-[#E5E7EB] pt-3 font-semibold dark:border-border">
          <span>COGS total</span>
          <span className="tabular-nums">-{formatMoney(summary.totalCogs, reportingCurrency)}</span>
        </li>
        <li className="flex justify-between border-t border-[#E5E7EB] pt-3 font-semibold dark:border-border">
          <span>Marge brute</span>
          <span className="tabular-nums text-[#4338CA]">
            {formatMoney(summary.grossMargin, reportingCurrency)}
            {summary.cogsReliable && summary.grossMarginPct != null ? (
              <span className="ml-1 text-xs font-normal text-[#6B7280]">
                ({(summary.grossMarginPct * 100).toFixed(1)} %)
              </span>
            ) : null}
          </span>
        </li>
        <li className="flex justify-between text-[#6B7280]">
          <span>▼ Pub Meta</span>
          <span className="tabular-nums">-{formatMoney(summary.adSpend, reportingCurrency)}</span>
        </li>
        <li className="flex justify-between border-t border-[#E5E7EB] pt-3 text-lg font-bold dark:border-border">
          <span>Marge contributive</span>
          <span className="tabular-nums text-[#4338CA]">
            {formatMoney(summary.contributionMargin, reportingCurrency)}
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
