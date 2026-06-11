import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { ShopifyOrder } from '@/lib/shopify-api'
import { dtf, formatOrderTotal } from '@/pages/cod-confirmations/lib/cod-labels'
import { cn } from '@/lib/utils'

import type { CodRowActions } from './cod-row-actions'

export type CodOrderColumnProps = {
  order: ShopifyOrder
  doublonGroupOrders: ShopifyOrder[] | null
  rowActions: CodRowActions
}

export function CodOrderColumn({ order, doublonGroupOrders, rowActions }: CodOrderColumnProps) {
  const popoverOrders = doublonGroupOrders ? doublonGroupOrders : order.is_doublon ? [order] : null
  const offPageOnly = !doublonGroupOrders && !!order.is_doublon
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5">
      <span className="min-w-0 font-mono tabular-nums">{order.name}</span>
      {order.id < 0 ? (
        <Badge
          variant="secondary"
          className="h-5 shrink-0 border-sky-500/40 bg-sky-50 text-[10px] font-medium text-sky-900 dark:border-sky-500/30 dark:bg-sky-950/50 dark:text-sky-200"
        >
          {(order.manual_source_label ?? '').trim() || 'Manuel'}
        </Badge>
      ) : null}
      {order.isCod === true ? (
        <Badge
          variant="secondary"
          className="h-5 shrink-0 border-amber-500/40 bg-amber-50 text-[10px] font-semibold text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-200"
        >
          COD
        </Badge>
      ) : null}
      {popoverOrders ? (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              title="Même numéro qu’une autre commande récente (7 j.) — cliquer pour la liste"
              aria-label={
                doublonGroupOrders
                  ? `Doublon : ${doublonGroupOrders.length} commandes liées`
                  : 'Doublon : voir le détail'
              }
              className={cn(
                'inline-flex h-5 shrink-0 items-center justify-center rounded-md border px-1.5 text-[10px] font-semibold leading-none',
                'border-amber-500/60 bg-amber-50 text-amber-800',
                'cursor-pointer transition-colors hover:bg-amber-100/90',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/45',
                'dark:border-amber-500/50 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-950/70',
              )}
            >
              {doublonGroupOrders ? `Doublon (${doublonGroupOrders.length})` : 'Doublon'}
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            side="bottom"
            className="w-[min(22rem,calc(100vw-2rem))] p-3 text-xs"
          >
            <p className="mb-2 font-medium text-foreground">Commandes avec le même numéro</p>
            {offPageOnly ? (
              <p className="mb-2 text-[11px] leading-snug text-muted-foreground">
                Une autre commande du groupe peut être hors de cette page (filtre / pagination).
              </p>
            ) : null}
            <ul className="max-h-[min(260px,44vh)] space-y-2 overflow-y-auto pr-0.5">
              {popoverOrders.map((o) => (
                <li
                  key={o.id}
                  className="flex flex-wrap items-start justify-between gap-2 border-b border-border/70 pb-2 last:border-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-[11px] font-semibold tabular-nums text-foreground">
                      {o.name}
                    </p>
                    <p className="mt-0.5 text-[10px] tabular-nums text-muted-foreground">
                      {dtf.format(new Date(o.created_at))} · {formatOrderTotal(o)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 shrink-0 px-2 text-[11px]"
                    onClick={() => rowActions.openOrderDetails(o)}
                  >
                    Détails
                  </Button>
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      ) : null}
    </span>
  )
}
