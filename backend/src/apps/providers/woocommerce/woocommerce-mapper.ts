import {
  cleanShippingCity,
  joinCustomerName,
  normalizeTnPhone,
  type NormalizedOrder,
  typedAddress,
} from '../../core/normalized-order'
import { parseUtmFromWooMeta } from '../../../analytics/sell-delta'

function money(value: unknown): number {
  if (typeof value === 'number') return value
  if (typeof value === 'string') return Number(value) || 0
  return 0
}

export function mapWooOrder(payload: unknown): NormalizedOrder {
  const order = (payload ?? {}) as Record<string, unknown>
  const billing = (order.billing ?? {}) as Record<string, unknown>
  const shipping = (order.shipping ?? billing) as Record<string, unknown>
  const lineItems = Array.isArray(order.line_items) ? order.line_items : []

  const name =
    joinCustomerName(
      String(shipping.first_name ?? billing.first_name ?? ''),
      String(shipping.last_name ?? billing.last_name ?? ''),
    ) || String(billing.email ?? `Woo #${order.id ?? ''}`)

  const paymentMethod = String(order.payment_method ?? '')
  // COD uniquement : toute commande est traitée en contre-remboursement.
  // Un autre moyen de paiement chez Woo est signalé pour revue.
  const onlinePaymentDetected = paymentMethod !== '' && paymentMethod !== 'cod'
  const meta = Array.isArray(order.meta_data)
    ? (order.meta_data as Array<{ key?: string; value?: unknown }>)
    : []
  const utm = parseUtmFromWooMeta(meta)

  return {
    externalId: String(order.id ?? ''),
    externalNumber: String(order.number ?? order.id ?? ''),
    createdAt: new Date(String(order.date_created_gmt ?? order.date_created ?? Date.now())),
    currency: String(order.currency ?? 'TND'),
    total: money(order.total),
    shippingFee: money(order.shipping_total),
    isCod: true,
    paymentMethod: 'COD',
    onlinePaymentDetected,
    customer: {
      name,
      phone: normalizeTnPhone(String(billing.phone ?? shipping.phone ?? '')),
      email: billing.email ? String(billing.email) : undefined,
    },
    shipping: {
      city: cleanShippingCity(String(shipping.city ?? billing.city ?? '')),
      address: [shipping.address_1 ?? billing.address_1, shipping.address_2 ?? billing.address_2]
        .filter(Boolean)
        .map(String)
        .join(', '),
      governorate: shipping.state ? String(shipping.state) : billing.state ? String(billing.state) : undefined,
      zip: (shipping.postcode ?? billing.postcode) != null ? String(shipping.postcode ?? billing.postcode) : undefined,
      raw: typedAddress(
        shipping.address_1
          ? [shipping.address_1, shipping.address_2, shipping.city, shipping.state, shipping.postcode]
          : [billing.address_1, billing.address_2, billing.city, billing.state, billing.postcode],
      ),
      notes: order.customer_note ? String(order.customer_note) : undefined,
    },
    lines: lineItems.map((item) => {
      const row = item as Record<string, unknown>
      return {
        externalProductId: row.product_id != null ? String(row.product_id) : undefined,
        externalVariantId: row.variation_id != null && Number(row.variation_id) > 0 ? String(row.variation_id) : undefined,
        sku: row.sku ? String(row.sku) : undefined,
        title: String(row.name ?? 'Article'),
        quantity: Number(row.quantity ?? 1) || 1,
        unitPrice: money(row.price ?? row.total),
      }
    }),
    externalStatus: String(order.status ?? ''),
    cancelled: String(order.status ?? '').toLowerCase() === 'cancelled' || String(order.status ?? '').toLowerCase() === 'trash',
    raw: payload,
    utmSource: utm.utmSource,
    utmMedium: utm.utmMedium,
    utmCampaign: utm.utmCampaign,
  }
}
