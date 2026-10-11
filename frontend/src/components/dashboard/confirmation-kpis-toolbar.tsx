import { Filter } from 'lucide-react'

import { CodPeriodRangePicker } from '@/components/cod-period-range-picker'
import { Button } from '@/components/ui/button'
import { academyCard } from '@/lib/academy-ui'
import type { AnalyticsFulfillmentBreakdownRow } from '@/lib/analytics-api'
import { FULFILLMENT_TYPE_FILTER_LABELS } from '@/lib/analytics-api'
import { cn } from '@/lib/utils'

const TOOLBAR_SELECT_CLASS =
  'h-7 max-w-[10rem] rounded-md border border-input bg-background px-2 text-xs text-foreground'

export type ConfirmationKpisPeriodPreset = 'today' | '2d' | '7d' | '30d' | 'custom'

type AgentOption = { userId: string; name: string; leadCount: number }

type FulfillmentOption = {
  value: AnalyticsFulfillmentBreakdownRow['type']
  label: string
}

type ConfirmationKpisToolbarProps = {
  periodFrom: string
  periodTo: string
  onPeriodApply: (from: string, to: string) => void
  preset: ConfirmationKpisPeriodPreset
  onPresetApply: (key: Exclude<ConfirmationKpisPeriodPreset, 'custom'>) => void
  agents: AgentOption[]
  agentUserId: string
  onAgentChange: (id: string) => void
  agentsLoading?: boolean
  fulfillmentOptions: FulfillmentOption[]
  fulfillmentType: AnalyticsFulfillmentBreakdownRow['type'] | ''
  onFulfillmentChange: (type: AnalyticsFulfillmentBreakdownRow['type'] | '') => void
}

const PERIOD_PRESETS: { key: Exclude<ConfirmationKpisPeriodPreset, 'custom'>; label: string }[] =
  [
    { key: 'today', label: 'Auj.' },
    { key: '2d', label: '2 j.' },
    { key: '7d', label: '7 j.' },
    { key: '30d', label: '30 j.' },
  ]

export function ConfirmationKpisToolbar({
  periodFrom,
  periodTo,
  onPeriodApply,
  preset,
  onPresetApply,
  agents,
  agentUserId,
  onAgentChange,
  agentsLoading,
  fulfillmentOptions,
  fulfillmentType,
  onFulfillmentChange,
}: ConfirmationKpisToolbarProps) {
  return (
    <header
      className={cn(
        academyCard,
        'overflow-hidden border-[#E2E8F0] p-0',
        'bg-[color-mix(in_srgb,var(--brand-orange)_4%,white)] dark:bg-[var(--brand-black)]',
      )}
    >
      <div className="flex items-center gap-1.5 overflow-x-auto px-3 py-2 sm:px-4 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex shrink-0 items-center gap-1.5">
          <CodPeriodRangePicker
            size="sm"
            periodFrom={periodFrom}
            periodTo={periodTo}
            onApply={onPeriodApply}
            ariaSummaryPrefix="Période KPIs confirmation"
          />
          <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            <Filter className="size-3" aria-hidden />
            <span className="hidden sm:inline">Filtres</span>
          </span>
          <div
            className="flex shrink-0 rounded-md border border-input bg-background p-0.5"
            role="group"
            aria-label="Raccourcis de période"
          >
            {PERIOD_PRESETS.map(({ key, label }) => (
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

        <div className="mx-0.5 h-5 w-px shrink-0 bg-border/60" aria-hidden />

        <label className="inline-flex shrink-0 items-center">
          <span className="sr-only">Agent de confirmation</span>
          <select
            className={TOOLBAR_SELECT_CLASS}
            value={agentUserId}
            onChange={(e) => onAgentChange(e.target.value)}
            disabled={agentsLoading}
            aria-label="Agent de confirmation"
          >
            <option value="">Agent : tous</option>
            {agents.map((a) => (
              <option key={a.userId} value={a.userId}>
                {a.name} ({a.leadCount})
              </option>
            ))}
          </select>
        </label>

        <label className="inline-flex shrink-0 items-center">
          <span className="sr-only">Mode de livraison</span>
          <select
            className={TOOLBAR_SELECT_CLASS}
            value={fulfillmentType}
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
      </div>
    </header>
  )
}

export function buildConfirmationFulfillmentOptions(
  modes: string[],
): FulfillmentOption[] {
  const order: AnalyticsFulfillmentBreakdownRow['type'][] = [
    'LIVRAISON_INTERNE',
    'LIVRAISON_EXTERNE',
    'FULFILLMENT_CENTER',
  ]
  return order
    .filter((t) => modes.includes(t))
    .map((value) => ({
      value,
      label: FULFILLMENT_TYPE_FILTER_LABELS[value],
    }))
}
