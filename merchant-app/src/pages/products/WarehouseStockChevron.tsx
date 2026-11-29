import { useState } from 'react'
import { ChevronDown } from 'lucide-react'

import { dt } from '@/components/data-table'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { WarehouseStockBreakdown } from '@/lib/inventory-api'
import { cn } from '@/lib/utils'

function availTone(available: number, reorderPoint: number) {
  if (available <= 0) return 'text-red-600 dark:text-red-400'
  if (available <= reorderPoint) return 'text-amber-600 dark:text-amber-400'
  return 'text-emerald-700 dark:text-emerald-400'
}

/** Disponible total + ▾ breakdown par entrepôt. Corrections go through « Compter », never through this number. */
export function WarehouseStockChevron({
  total,
  byWarehouse,
  reorderPoint = 0,
  size = 'sm',
  singleWarehouseId,
  className,
}: {
  total: number
  byWarehouse?: WarehouseStockBreakdown[]
  reorderPoint?: number
  size?: 'sm' | 'lg'
  singleWarehouseId?: string | null
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const rows = byWarehouse?.filter((w) => w.warehouseId) ?? []
  const value = singleWarehouseId ? (rows.find((r) => r.warehouseId === singleWarehouseId)?.available ?? total) : total
  const number = (
    <span
      className={cn(
        'font-semibold tabular-nums',
        size === 'lg' ? 'text-[40px] leading-none tracking-tight' : 'text-[13px]',
        availTone(value, reorderPoint),
        dt.nums,
      )}
    >
      {value}
    </span>
  )

  if (singleWarehouseId || rows.length <= 1) return <span className={cn('px-1', className)}>{number}</span>

  return (
    <div className={cn('relative', className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-md px-1 py-0.5 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
            title={rows.map((r) => `${r.warehouseName} ${r.available}`).join(' · ')}
          >
            {number}
            <ChevronDown className={cn('size-3.5 text-neutral-400 transition-transform', open && 'rotate-180')} />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="min-w-[200px] p-2">
          <ul className="space-y-1.5">
            {rows.map((r) => (
              <li key={r.warehouseId} className="flex items-center justify-between gap-3 text-[12px]">
                <span className="truncate text-neutral-600 dark:text-neutral-300">{r.warehouseName}</span>
                <span className={cn('font-semibold tabular-nums', availTone(r.available, r.reorderPoint), dt.nums)}>
                  {r.available}
                </span>
              </li>
            ))}
          </ul>
        </PopoverContent>
      </Popover>
    </div>
  )
}
