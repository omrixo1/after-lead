import {
  codOrderPrimaryPhoneForDoublon,
  normalizeCodPhone1ForDoublon,
  type CodOrderConfirmation,
  type ShopifyOrder,
} from '@/lib/shopify-api'

export function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

/** Rappel COD planifié : jour J ou en retard (toujours en tête tant que le statut reste `callback_scheduled`). */
export function isCodScheduledCallbackDueOrOverdue(scheduledIso: string): boolean {
  const d = new Date(scheduledIso.trim())
  const t = d.getTime()
  if (!Number.isFinite(t)) return false
  return startOfLocalDay(d).getTime() <= startOfLocalDay(new Date()).getTime()
}

export function codTableRowPinnedForDueCallback(
  row: CodTableRow,
  confirmationsByOrderId: Record<string, CodOrderConfirmation>,
): boolean {
  const orders = row.type === 'doublon_group' ? row.orders : [row.order]
  for (const o of orders) {
    const c = confirmationsByOrderId[String(o.id)]
    if (
      c?.status === 'callback_scheduled' &&
      typeof c.scheduledCallAt === 'string' &&
      c.scheduledCallAt.trim() !== '' &&
      isCodScheduledCallbackDueOrOverdue(c.scheduledCallAt)
    ) {
      return true
    }
  }
  return false
}

export type CodTableRow =
  | { type: 'single'; order: ShopifyOrder }
  | { type: 'doublon_group'; orders: ShopifyOrder[]; representative: ShopifyOrder }

export function buildCodTableRows(
  pagedOrders: ShopifyOrder[],
  confirmationsByOrderId: Record<string, CodOrderConfirmation>,
): CodTableRow[] {
  const normToOrders = new Map<string, ShopifyOrder[]>()
  for (const o of pagedOrders) {
    const conf = confirmationsByOrderId[String(o.id)]
    const norm = normalizeCodPhone1ForDoublon(codOrderPrimaryPhoneForDoublon(o, conf))
    if (!norm) continue
    const list = normToOrders.get(norm) ?? []
    list.push(o)
    normToOrders.set(norm, list)
  }

  const mergeNorms = new Set<string>()
  for (const [norm, orders] of normToOrders) {
    if (orders.length >= 2 && orders.some((x) => x.is_doublon)) {
      mergeNorms.add(norm)
    }
  }

  const seenOrderIds = new Set<number>()
  const rows: CodTableRow[] = []

  for (const o of pagedOrders) {
    if (seenOrderIds.has(o.id)) continue
    const conf = confirmationsByOrderId[String(o.id)]
    const norm = normalizeCodPhone1ForDoublon(codOrderPrimaryPhoneForDoublon(o, conf))
    if (!norm || !mergeNorms.has(norm)) {
      rows.push({ type: 'single', order: o })
      continue
    }
    const group = normToOrders.get(norm) ?? [o]
    const sortedOldestFirst = [...group].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
    )
    for (const x of group) seenOrderIds.add(x.id)
    rows.push({
      type: 'doublon_group',
      orders: sortedOldestFirst,
      representative: sortedOldestFirst[0]!,
    })
  }
  const indexed = rows.map((row, i) => ({ row, i }))
  indexed.sort((a, b) => {
    const pa = codTableRowPinnedForDueCallback(a.row, confirmationsByOrderId) ? 0 : 1
    const pb = codTableRowPinnedForDueCallback(b.row, confirmationsByOrderId) ? 0 : 1
    if (pa !== pb) return pa - pb
    return a.i - b.i
  })
  return indexed.map((x) => x.row)
}
