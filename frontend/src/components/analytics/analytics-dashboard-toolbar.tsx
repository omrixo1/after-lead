import { FileDown, Filter, Pencil } from 'lucide-react'

import { AnalyticsMultiFilter, type AnalyticsMultiFilterOption } from '@/components/analytics/analytics-multi-filter'
import { AnalyticsToolbarPubSkeleton } from '@/components/analytics/analytics-dashboard-skeleton'
import { DualMoney } from '@/components/analytics/dual-money'
import { academyCard } from '@/lib/academy-ui'
import { CodPeriodRangePicker } from '@/components/cod-period-range-picker'
import { Button } from '@/components/ui/button'
import type { AnalyticsFulfillmentBreakdownRow } from '@/lib/analytics-api'
import { cn } from '@/lib/utils'

const TOOLBAR_SELECT_CLASS =
  'h-7 max-w-[9.5rem] rounded-md border border-input bg-background px-2 text-xs text-foreground'

export type PeriodPresetKey = 'today' | '2d' | '7d' | '30d' | 'custom'

type ChannelOption = { id: string; name: string }

type FulfillmentOption = { value: AnalyticsFulfillmentBreakdownRow['type']; label: string }

export function AnalyticsDashboardToolbar({
  periodFrom,
  periodTo,
  onPeriodApply,
  preset,
  onPresetApply,
  onExportPdf,
  exportDisabled,
  channels,
  channelIntegrationId,
  onChannelChange,
  campaignOptions,
  selectedCampaignIds,
  onCampaignChange,
  campaignsLoading,
  metaLiveConnected,
  productOptions,
  selectedSkus,
  onProductChange,
  productsLoading,
  fulfillmentOptions,
  selectedFulfillmentType,
  onFulfillmentChange,
  showPubSkeleton,
  effectiveAdSpend,
  editingAdSpend,
  adSpendInput,
  onAdSpendInputChange,
  onCommitAdSpend,
  onStartEditAdSpend,
  onCancelEditAdSpend,
  manualAdSpend,
  fxRate,
}: {
  periodFrom: string
  periodTo: string
  onPeriodApply: (from: string, to: string) => void
  preset: PeriodPresetKey
  onPresetApply: (key: 'today' | '2d' | '7d' | '30d') => void
  onExportPdf: () => void
  exportDisabled: boolean
  channels: ChannelOption[]
  channelIntegrationId: string
  onChannelChange: (id: string) => void
  campaignOptions: AnalyticsMultiFilterOption[]
  selectedCampaignIds: string[]
  onCampaignChange: (ids: string[]) => void
  campaignsLoading: boolean
  metaLiveConnected: boolean
  productOptions: AnalyticsMultiFilterOption[]
  selectedSkus: string[]
  onProductChange: (skus: string[]) => void
  productsLoading: boolean
  fulfillmentOptions: FulfillmentOption[]
  selectedFulfillmentType: AnalyticsFulfillmentBreakdownRow['type'] | ''
  onFulfillmentChange: (type: AnalyticsFulfillmentBreakdownRow['type'] | '') => void
  showPubSkeleton: boolean
  effectiveAdSpend: number
  editingAdSpend: boolean
  adSpendInput: string
  onAdSpendInputChange: (value: string) => void
  onCommitAdSpend: () => void
  onStartEditAdSpend: () => void
  onCancelEditAdSpend: () => void
  manualAdSpend: number
  fxRate: number | null
}) {
  const periodPresets = [
    ['today', 'Auj.'] as const,
    ['2d', '2 j.'] as const,
    ['7d', '7 j.'] as const,
    ['30d', '30 j.'] as const,
  ]

  return (
    <header
      className={cn(
        academyCard,
        'overflow-hidden border-[#E2E8F0] p-0',
        'bg-[color-mix(in_srgb,var(--brand-orange)_4%,white)] dark:bg-[var(--brand-black)]',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <CodPeriodRangePicker
            size="sm"
            periodFrom={periodFrom}
            periodTo={periodTo}
            onApply={onPeriodApply}
            ariaSummaryPrefix="Période analytics"
          />
          <div
            className="flex rounded-md border border-input bg-background p-0.5"
            role="group"
            aria-label="Raccourcis de période"
          >
            {periodPresets.map(([key, label]) => (
              <Button
                key={key}
                type="button"
                size="sm"
                variant="ghost"
                title={key === 'today' ? "Aujourd'hui" : undefined}
                className={cn(
                  'h-6 rounded px-2 text-[11px] font-medium',
                  preset === key &&
                    'bg-[var(--brand-orange)] text-white hover:bg-[var(--brand-orange)]/90 hover:text-white',
                )}
                onClick={() => onPresetApply(key)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 rounded-md px-2.5 text-xs"
            disabled={exportDisabled}
            onClick={onExportPdf}
          >
            <FileDown className="mr-1 size-3.5" aria-hidden />
            <span className="hidden sm:inline">Exporter</span>
            <span className="sm:hidden">PDF</span>
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto border-t border-border/50 px-3 py-1.5 sm:px-4 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <span className="inline-flex shrink-0 items-center gap-1 pr-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          <Filter className="size-3" aria-hidden />
          Filtres
        </span>

        {channels.length > 1 ? (
          <label className="inline-flex shrink-0 items-center">
            <span className="sr-only">Boutique</span>
            <select
              className={TOOLBAR_SELECT_CLASS}
              value={channelIntegrationId}
              onChange={(e) => onChannelChange(e.target.value)}
              aria-label="Boutique"
            >
              <option value="">Toutes les boutiques</option>
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <AnalyticsMultiFilter
          compact
          label="Campagnes"
          options={campaignOptions}
          selected={selectedCampaignIds}
          onChange={onCampaignChange}
          disabled={!metaLiveConnected}
          disabledTooltip="Connectez Meta Ads pour filtrer par campagne"
          emptyLabel="Toutes"
          loading={campaignsLoading}
        />

        <AnalyticsMultiFilter
          compact
          label="Produits"
          options={productOptions}
          selected={selectedSkus}
          onChange={onProductChange}
          emptyLabel="Tous"
          loading={productsLoading}
        />

        <label className="inline-flex shrink-0 items-center">
          <span className="sr-only">Mode de livraison</span>
          <select
            className={TOOLBAR_SELECT_CLASS}
            value={selectedFulfillmentType}
            onChange={(e) =>
              onFulfillmentChange(e.target.value as AnalyticsFulfillmentBreakdownRow['type'] | '')
            }
            disabled={fulfillmentOptions.length === 0}
            aria-label="Mode de livraison"
          >
            <option value="">Livraison : tous</option>
            {fulfillmentOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <div className="ml-auto flex shrink-0 items-center gap-1.5 pl-1">
          <span className="hidden text-[10px] font-medium text-muted-foreground lg:inline">
            Dépenses pub
          </span>
          {showPubSkeleton ? (
            <AnalyticsToolbarPubSkeleton />
          ) : metaLiveConnected ? (
            <span className="inline-flex h-7 items-center gap-1 rounded-md border border-[#DDD6FE] bg-[#EDE9FE] px-2 text-xs font-semibold tabular-nums text-[#6D28D9]">
              <DualMoney value={effectiveAdSpend} fxRate={fxRate} />
              <span className="font-normal opacity-70">Meta</span>
            </span>
          ) : editingAdSpend ? (
            <input
              type="number"
              min={0}
              step={1}
              autoFocus
              className="h-7 w-24 rounded-md border border-input bg-background px-2 text-xs"
              value={adSpendInput}
              onChange={(e) => onAdSpendInputChange(e.target.value)}
              onBlur={onCommitAdSpend}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onCommitAdSpend()
                if (e.key === 'Escape') onCancelEditAdSpend()
              }}
              aria-label="Dépenses publicitaires manuelles"
            />
          ) : (
            <button
              type="button"
              className="inline-flex h-7 items-center gap-1 rounded-md border border-[#DDD6FE] bg-[#EDE9FE] px-2 text-xs font-semibold tabular-nums text-[#6D28D9] hover:bg-[#DDD6FE]/80"
              onClick={onStartEditAdSpend}
              aria-label="Modifier les dépenses publicitaires"
            >
              <DualMoney value={manualAdSpend} fxRate={fxRate} />
              <Pencil className="size-3 opacity-70" aria-hidden />
            </button>
          )}
        </div>
      </div>
    </header>
  )
}
