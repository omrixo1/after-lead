import { Info } from 'lucide-react'

import { Button } from '@/components/ui/button'
import type { ShopifyOrder } from '@/lib/shopify-api'

import type { CodRowActions } from './cod-row-actions'

export type CodDetailsColumnProps = {
  order: ShopifyOrder
  rowActions: CodRowActions
}

export function CodDetailsColumn({ order, rowActions }: CodDetailsColumnProps) {
  return (
    <div className="flex justify-center py-0.5">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-8 gap-1 px-2 text-[11px]"
        aria-label={`Détails de la commande ${order.name}`}
        onClick={() => rowActions.openOrderDetails(order)}
      >
        <Info className="size-3.5 shrink-0 opacity-90" aria-hidden />
        Détails
      </Button>
    </div>
  )
}
