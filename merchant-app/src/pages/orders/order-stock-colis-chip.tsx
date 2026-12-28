import type { MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import type { OrderPrepack } from '@/lib/wms-handout-api'
import { dt } from '@/components/data-table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

export type ColisChipModel = {
  tone: 'green' | 'amber' | 'violet' | 'neutral'
  label: string
  detail?: string | null
}

type ChipT = (key: MessageKey, vars?: Record<string, string | number>) => string

export function buildColisChip(args: {
  parcelOnly: boolean
  status: string
  parcelWait?: Array<{ name: string; qty: number; reason?: string | null }> | null
  shortages?: Array<{ title: string; need: number; available: number }> | null
  stockHoldReason?: string | null
  prepack?: OrderPrepack | null
  t: ChipT
}): ColisChipModel | null {
  const { parcelOnly, status, parcelWait, shortages, stockHoldReason, prepack, t } = args

  if (parcelOnly) {
    if (parcelWait?.some((w) => w.reason === 'NO_TEMPLATE')) {
      return { tone: 'neutral', label: t('orders.chip.noPackTemplate') }
    }
    if (status === 'parcel' || (parcelWait?.length ?? 0) > 0) {
      // « Colis à préparer » (orange): confirmed without a ready bag, a packer makes it. What is missing stays in the tooltip.
      const detail = parcelWait?.length
        ? t('orders.chip.parcelMissing', {
            detail: parcelWait.map((w) => t('orders.chip.parcelMissingItem', { count: w.qty, name: w.name })).join(', '),
          })
        : null
      return { tone: 'amber', label: t('orders.chip.parcelToPrepare'), detail }
    }
    if (prepack?.status === 'RESERVED' || prepack?.status === 'USED') {
      const n = prepack.packQty
      // « Pack ×2 réservé » / « Unité réservée » (green). Bag codes are internal: never shown.
      return {
        tone: 'green',
        label: n == null ? t('orders.chip.parcelReserved') : n === 1 ? t('orders.chip.unitReserved') : t('orders.chip.packReserved', { n }),
        detail: prepack.name,
      }
    }
    if (prepack?.status === 'AVAILABLE') {
      return { tone: 'violet', label: t('orders.chip.parcelAvailable'), detail: prepack.name }
    }
    if (status === 'confirmed' || status === 'packing' || status === 'ready') {
      return { tone: 'neutral', label: t('orders.chip.noPackTemplate') }
    }
    return null
  }

  if (status === 'stock' || (shortages?.length ?? 0) > 0 || stockHoldReason) {
    if (shortages?.length) {
      const detail = shortages.map((s) => `${s.title} (${s.available}/${s.need})`).join(', ')
      return { tone: 'amber', label: t('orders.chip.stockShort'), detail: stockHoldReason || detail }
    }
    return {
      tone: 'amber',
      label: stockHoldReason?.trim() || t('orders.chip.stockShort'),
      detail: stockHoldReason,
    }
  }
  return null
}

const TONE: Record<ColisChipModel['tone'], string> = {
  green: 'bg-success-soft text-success-strong',
  amber: 'bg-warning-soft text-warning-strong',
  violet: 'bg-caution-soft text-caution-strong',
  neutral: 'bg-fill text-content',
}

export function OrderColisStockChip({ chip }: { chip: ColisChipModel | null }) {
  if (!chip) return <span className={cn('text-body-sm', dt.tertiary)}>—</span>
  const body = (
    <span
      className={cn(
        'inline-flex max-w-[12rem] truncate rounded-md px-1.5 py-0.5 text-body-xs',
        TONE[chip.tone],
      )}
    >
      {chip.label}
    </span>
  )
  if (!chip.detail || chip.detail === chip.label) return body
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} className="inline-flex outline-none">
          {body}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">{chip.detail}</TooltipContent>
    </Tooltip>
  )
}
