import type { OrderListItem } from '@/lib/orders-api'
import { displayProductTitle } from '@/lib/variant-display'

export type OrderListProductLine = {
  name: string
  variant?: string
  qty: number
  price: string
  unitPrice?: number
  imageUrl?: string
  variantId?: string
  nonPhysical?: boolean
  unitsPerItem?: number
  discountPct?: number
}

/** Empty carts (imported leads with no product) stay empty so Articles shows « — ». */
export function productsFromLinesSummary(
  item: Pick<OrderListItem, 'currency' | 'linesSummary'>,
  moneyLabel: (amount: number, currency: string) => string,
): OrderListProductLine[] {
  const products: OrderListProductLine[] = []
  const lineItems = item.linesSummary.items ?? []
  if (lineItems.length > 0) {
    for (const [index, line] of lineItems.entries()) {
      products.push({
        name: displayProductTitle(line.title) || '—',
        variant: line.variantTitle ?? undefined,
        qty: line.qty || 1,
        price: line.unitPrice != null ? moneyLabel(line.unitPrice, item.currency) : '',
        unitPrice: line.unitPrice,
        imageUrl: line.imageUrl ?? undefined,
        variantId: line.variantId ?? (index === 0 ? item.linesSummary.variantId ?? undefined : undefined),
        nonPhysical: Boolean(line.nonPhysical),
        unitsPerItem: line.unitsPerItem,
        discountPct: line.discountPct,
      })
    }
    for (let i = lineItems.length; i < item.linesSummary.count; i++) {
      products.push({ name: '…', qty: 1, price: '' })
    }
    return products
  }
  if (item.linesSummary.count <= 0) return products
  products.push({
    name: displayProductTitle(item.linesSummary.title) || '—',
    qty: item.linesSummary.qty || 1,
    price: '',
    imageUrl: item.linesSummary.imageUrl ?? undefined,
    variantId: item.linesSummary.variantId ?? undefined,
    nonPhysical: Boolean(item.linesSummary.nonPhysicalOnly),
  })
  for (let i = 1; i < item.linesSummary.count; i++) {
    products.push({ name: '…', qty: 1, price: '' })
  }
  return products
}
