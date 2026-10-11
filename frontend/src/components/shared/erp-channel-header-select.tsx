import { ChevronDown } from 'lucide-react'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { ChannelIntegrationSummary } from '@/lib/inventory-api'
import { cn } from '@/lib/utils'

export const ERP_CHANNEL_HEADER_ALL = '__erp_channel_all__' as const

const MENU_CONTENT_CLASS =
  'min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[300px] rounded-xl border border-slate-200/80 bg-white/95 p-1.5 text-popover-foreground shadow-xl backdrop-blur-sm dark:border-border dark:bg-popover dark:shadow-2xl'

const RADIO_ITEM_CLASS =
  'mb-1 rounded-lg border border-transparent px-2 py-2 transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10'

export function erpChannelHeaderTriggerClass(disabled?: boolean): string {
  return cn(
    'inline-flex h-9 min-w-[180px] max-w-[260px] items-center justify-between gap-1.5 rounded-lg border px-2.5 text-left text-sm font-medium leading-none shadow-xs outline-none transition-all duration-200',
    'border-[#E5E7EB] bg-white text-[#1F2937] hover:border-[#1F2937]/25 hover:shadow-sm',
    'focus-visible:border-[#1F2937]/35 focus-visible:ring-2 focus-visible:ring-[#1F2937]/20',
    'dark:border-border dark:bg-card dark:text-foreground dark:hover:border-primary/30',
    disabled && 'pointer-events-none opacity-50',
  )
}

export function channelIntegrationDisplayLabel(
  channelIntegrationId: string,
  channels: ChannelIntegrationSummary[],
  allLabel = 'Tout',
): string {
  if (!channelIntegrationId) {
    return allLabel
  }
  const row = channels.find((c) => c.id === channelIntegrationId)
  if (!row) return 'Choisir…'
  return row.name?.trim() || row.shopDomain?.split('.')[0] || 'Boutique'
}

type ErpChannelHeaderSelectProps = {
  id?: string
  channels: ChannelIntegrationSummary[]
  value: string
  onChange: (channelIntegrationId: string) => void
  loading?: boolean
  allowAll?: boolean
  allLabel?: string
  ariaLabel?: string
}

export function ErpChannelHeaderSelect({
  id = 'erp-channel-header-select',
  channels,
  value,
  onChange,
  loading,
  allowAll = true,
  allLabel = 'Tout',
  ariaLabel = 'Choisir la boutique',
}: ErpChannelHeaderSelectProps) {
  const disabled = loading || channels.length === 0
  const radioValue = value || ERP_CHANNEL_HEADER_ALL

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          id={id}
          disabled={disabled}
          className={erpChannelHeaderTriggerClass(disabled)}
          aria-label={ariaLabel}
        >
          <span className="min-w-0 truncate">
            {channelIntegrationDisplayLabel(value, channels, allLabel)}
          </span>
          <ChevronDown className="size-3.5 shrink-0 opacity-70" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={MENU_CONTENT_CLASS}>
        <DropdownMenuRadioGroup
          value={radioValue}
          onValueChange={(v) => onChange(v === ERP_CHANNEL_HEADER_ALL ? '' : v)}
        >
          {allowAll ? (
            <DropdownMenuRadioItem value={ERP_CHANNEL_HEADER_ALL} className={RADIO_ITEM_CLASS}>
              {allLabel}
            </DropdownMenuRadioItem>
          ) : null}
          {channels.map((c) => (
            <DropdownMenuRadioItem key={c.id} value={c.id} className={RADIO_ITEM_CLASS}>
              {channelIntegrationDisplayLabel(c.id, [c])}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
