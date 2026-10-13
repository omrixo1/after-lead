import { normalizeTnPhone, type NormalizedOrder } from '../../core/normalized-order'
import { minimizeShopifyRaw } from './shopify-raw-minimize'

type ShopifyMoney = { amount?: string; shop_money?: { amount?: string } }

function money(value: unknown): number {
  if (typeof value === 'number') return value
  if (typeof value === 'string') return Number(value) || 0
  if (value && typeof value === 'object') {
    const m = value as ShopifyMoney
    if (m.amount) return Number(m.amount) || 0
    if (m.shop_money?.amount) return Number(m.shop_money.amount) || 0
  }
  return 0
}

export function mapShopifyOrder(payload: unknown): NormalizedOrder {
  const order = (payload ?? {}) as Record<string, unknown>
  const shipping = (order.shipping_address ?? order.billing_address ?? {}) as Record<string, unknown>
  const customer = (order.customer ?? {}) as Record<string, unknown>
  const lineItems = Array.isArray(order.line_items) ? order.line_items : []

  const firstName = String(shipping.first_name ?? customer.first_name ?? '')
  const lastName = String(shipping.last_name ?? customer.last_name ?? '')
  const name =
    [firstName, lastName].filter(Boolean).join(' ').trim() ||
    String(order.email ?? order.name ?? 'Client Shopify')

  const phone = normalizeTnPhone(
    String(shipping.phone ?? customer.phone ?? order.phone ?? ''),
  )

  const gateways = Array.isArray(order.payment_gateway_names) ? order.payment_gateway_names : []
  const gateway = String(order.gateway ?? gateways[0] ?? '')
  const financial = String(order.financial_status ?? '')
  const isCod =
    /cod|cash/i.test(gateway) ||
    /cod|cash/i.test(gateways.map(String).join(',')) ||
    financial === 'pending'

  const total = money(order.total_price ?? order.current_total_price)
  const shippingFee = money(
    order.total_shipping_price_set ??
      (Array.isArray(order.shipping_lines)
        ? (order.shipping_lines as Array<{ price?: string }>).reduce((sum, line) => sum + Number(line.price ?? 0), 0)
        : 0),
  )

  return {
    externalId: String(order.id ?? order.admin_graphql_api_id ?? ''),
    externalNumber: String(order.name ?? order.order_number ?? ''),
    createdAt: new Date(String(order.created_at ?? Date.now())),
    currency: String(order.currency ?? order.presentment_currency ?? 'TND'),
    total,
    shippingFee,
    isCod,
    paymentMethod: gateway || financial || undefined,
    customer: {
      name,
      phone,
      email: order.email ? String(order.email) : customer.email ? String(customer.email) : undefined,
    },
    shipping: {
      city: String(shipping.city ?? ''),
      address: [shipping.address1, shipping.address2].filter(Boolean).map(String).join(', '),
      governorate: shipping.province ? String(shipping.province) : undefined,
      notes: order.note ? String(order.note) : undefined,
    },
    lines: lineItems.map((item) => {
      const row = item as Record<string, unknown>
      return {
        externalProductId: row.product_id != null ? String(row.product_id) : undefined,
        externalVariantId: row.variant_id != null ? String(row.variant_id) : undefined,
        sku: row.sku ? String(row.sku) : undefined,
        title: String(row.title ?? row.name ?? 'Article'),
        quantity: Number(row.quantity ?? 1) || 1,
        unitPrice: money(row.price),
      }
    }),
    externalStatus: String(order.fulfilment_status ?? order.financial_status ?? ''),
    cancelled: Boolean(order.cancelled_at),
    raw: minimizeShopifyRaw(payload),
  }
}
