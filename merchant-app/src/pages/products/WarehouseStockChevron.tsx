import { useState } from 'react'
import { ChevronDown } from 'lucide-react'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { AvailableInlineEdit } from '@/pages/products/AvailableInlineEdit'
import type { WarehouseStockBreakdown } from '@/lib/inventory-api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

/** Total + ▾ breakdown par entrepôt ; édition inline par ligne si multi-WH. */
export function WarehouseStockChevron({
  total,
  byWarehouse,
  sellWithoutStock,
  reorderPoint = 0,
  size = 'sm',
  /** Filtre un seul entrepôt → édition directe du total (pas de breakdown). */
  singleWarehouseId,
  onSaveWarehouse,
  className,
}: {
  total: number
  byWarehouse?: WarehouseStockBreakdown[]
  sellWithoutStock: boolean
  reorderPoint?: number
  size?: 'sm' | 'lg'
  singleWarehouseId?: string | null
  onSaveWarehouse: (warehouseId: string, nextAvailable: number) => void
  className?: string
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const rows = byWarehouse?.filter((w) => w.warehouseId) ?? []
  const multi = !singleWarehouseId && rows.length > 1

  if (singleWarehouseId || rows.length <= 1) {
    const whId = singleWarehouseId || rows[0]?.warehouseId
    const value = singleWarehouseId
      ? (rows.find((r) => r.warehouseId === singleWarehouseId)?.available ?? total)
      : total
    if (!whId) {
      return <span className={cn('tabular-nums font-semibold', className)}>{total}</span>
    }
    return (
      <AvailableInlineEdit
        value={value}
        size={size}
        sellWithoutStock={sellWithoutStock}
        reorderPoint={reorderPoint}
        className={className}
        onSave={(next) => onSaveWarehouse(whId, next)}
      />
    )
  }

  return (
    <div className={cn('relative', className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-md px-1 py-0.5 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
            title={rows.map((r) => `${r.warehouseName} ${r.available}`).join(' · ')}
          >
            <span
              className={cn(
                'font-semibold tabular-nums',
                size === 'lg' ? 'text-[40px] leading-none' : 'text-[13px]',
              )}
            >
              {total}
            </span>
            <ChevronDown
              className={cn(
                'size-3.5 text-neutral-400 transition-transform',
                open && 'rotate-180',
              )}
            />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="min-w-[200px] p-2">
          <ul className="space-y-1.5">
            {rows.map((r) => (
              <li
                key={r.warehouseId}
                className="flex items-center justify-between gap-3 text-[12px]"
              >
                <span className="truncate text-neutral-600 dark:text-neutral-300">
                  {r.warehouseName}
                </span>
                <AvailableInlineEdit
                  value={r.available}
                  sellWithoutStock={sellWithoutStock}
                  reorderPoint={r.reorderPoint}
                  onSave={(next) => onSaveWarehouse(r.warehouseId, next)}
                />
              </li>
            ))}
          </ul>
          {multi ? (
            <p className="mt-2 border-t border-neutral-100 pt-1.5 text-[10px] text-neutral-400 dark:border-white/10">
              {t('productsUi.stockChevron.readOnly')}
            </p>
          ) : null}
        </PopoverContent>
      </Popover>
    </div>
  )
}
