import { useMemo } from 'react'

import type { CodOrderConfirmation, ShopifyOrder } from '@/lib/shopify-api'
import { buildCodTableRows } from '@/pages/cod-confirmations/lib/cod-table-rows'

export function useCodTableRows(
  pagedOrders: ShopifyOrder[],
  confirmationsByOrderId: Record<string, CodOrderConfirmation>,
) {
  return useMemo(
    () => buildCodTableRows(pagedOrders, confirmationsByOrderId),
    [pagedOrders, confirmationsByOrderId],
  )
}
