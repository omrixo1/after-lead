import {
  cleanShippingCity,
  joinCustomerName,
  normalizeTnPhone,
  type NormalizedOrder,
  typedAddress,
} from '../../core/normalized-order'
import { detectTnZone } from '@afterlead/shared'
import { parseUtmFromLandingSite } from '../../../analytics/sell-delta'
import { resolveShippingGov } from '../../../orders/tn-governorates'
import { minimizeShopifyRaw } from './shopify-raw-minimize'

type ShopifyMoney = {
  amount?: string
  shop_money?: { amount?: string }
  /** GraphQL Admin API (camelCase). */
  shopMoney?: { amount?: string }
}

function money(value: unknown): number {
  if (typeof value === 'number') return value
  if (typeof value === 'string') return Number(value) || 0
  if (value && typeof value === 'object') {
    const m = value as ShopifyMoney
    if (m.amount) return Number(m.amount) || 0
    if (m.shop_money?.amount) return Number(m.shop_money.amount) || 0
    if (m.shopMoney?.amount) return Number(m.shopMoney.amount) || 0
  }
  return 0
}

/** Channel name of the discount on a line (REST webhook: discount_applications[index].title / code), or undefined. */
function lineDiscountLabel(order: Record<string, unknown>, row: Record<string, unknown>): string | undefined {
  const apps = Array.isArray(order.discount_applications)
    ? (order.discount_applications as Array<Record<string, unknown>>)
    : []
  const nameOf = (a?: Record<string, unknown>) => {
    const v = a?.title ?? a?.code ?? a?.description
    return typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : undefined
  }
  const allocations = Array.isArray(row.discount_allocations)
    ? (row.discount_allocations as Array<Record<string, unknown>>)
    : []
  for (const a of allocations) {
    const label = nameOf(apps[Number(a.discount_application_index)])
    if (label) return label
  }
  const codes = Array.isArray(order.discount_codes) ? (order.discount_codes as Array<Record<string, unknown>>) : []
  return nameOf(apps[0]) ?? (typeof codes[0]?.code === 'string' ? String(codes[0].code).slice(0, 80) : undefined)
}

export function mapShopifyOrder(payload: unknown): NormalizedOrder {
  const order = (payload ?? {}) as Record<string, unknown>
  const shipping = (order.shipping_address ?? order.billing_address ?? {}) as Record<string, unknown>
  const customer = (order.customer ?? {}) as Record<string, unknown>
  const lineItems = Array.isArray(order.line_items) ? order.line_items : []

  const name =
    joinCustomerName(
      String(shipping.first_name ?? customer.first_name ?? ''),
      String(shipping.last_name ?? customer.last_name ?? ''),
    ) || String(order.email ?? order.name ?? 'Client Shopify')

  const phone = normalizeTnPhone(
    String(shipping.phone ?? customer.phone ?? order.phone ?? ''),
  )
  const otherRaw = String(customer.phone && shipping.phone && customer.phone !== shipping.phone ? customer.phone : '')
  const phone2 = otherRaw ? normalizeTnPhone(otherRaw) : ''

  const gateways = Array.isArray(order.payment_gateway_names) ? order.payment_gateway_names : []
  const gateway = String(order.gateway ?? gateways[0] ?? '')
  const financial = String(order.financial_status ?? '')
  // COD uniquement : le statut financier du canal est ignoré pour notre cycle
  // de vie. Un paiement en ligne détecté est seulement signalé pour revue.
  const gatewayText = [gateway, ...gateways.map(String)].join(',')
  const onlinePaymentDetected =
    (financial === 'paid' || financial === 'partially_paid') && !/cod|cash/i.test(gatewayText)

  const total = money(order.total_price ?? order.current_total_price)
  const shippingFee = money(
    order.total_shipping_price_set ??
      (Array.isArray(order.shipping_lines)
        ? (order.shipping_lines as Array<{ price?: string }>).reduce((sum, line) => sum + Number(line.price ?? 0), 0)
        : 0),
  )

  const landing =
    order.landing_site != null
      ? String(order.landing_site)
      : order.landingSite != null
        ? String(order.landingSite)
        : ''
  const journey = order.customerJourneySummary as
    | { firstVisit?: { landingPage?: string; utmParameters?: Record<string, string> } }
    | undefined
  const journeyUtm = journey?.firstVisit?.utmParameters ?? {}
  const fromLanding = parseUtmFromLandingSite(
    landing || journey?.firstVisit?.landingPage || undefined,
  )
  const utmSource = journeyUtm.source || journeyUtm.utm_source || fromLanding.utmSource
  const utmMedium = journeyUtm.medium || journeyUtm.utm_medium || fromLanding.utmMedium
  const utmCampaign = journeyUtm.campaign || journeyUtm.utm_campaign || fromLanding.utmCampaign

  const zone = detectTnZone({
    city: cleanShippingCity(shipping.city != null ? String(shipping.city) : ''),
    province: shipping.province ? String(shipping.province) : null,
    address1: shipping.address1 != null ? String(shipping.address1) : null,
    address2: shipping.address2 != null ? String(shipping.address2) : null,
  })

  return {
    externalId: String(order.id ?? order.admin_graphql_api_id ?? ''),
    externalNumber: String(order.name ?? order.order_number ?? ''),
    createdAt: new Date(String(order.created_at ?? Date.now())),
    currency: String(order.currency ?? order.presentment_currency ?? 'TND'),
    total,
    shippingFee,
    isCod: true,
    paymentMethod: 'COD',
    onlinePaymentDetected,
    customer: {
      name,
      phone,
      ...(phone2 && phone2 !== phone ? { phone2 } : {}),
      email: order.email ? String(order.email) : customer.email ? String(customer.email) : undefined,
    },
    shipping: {
      // Gouvernorat + délégation are read against the official list (accents / case ignored). Only a certain match is
      // prefilled; otherwise the délégation stays empty for the agent (the typed address is kept in `raw`).
      city: zone.delegation ?? '',
      address: [shipping.address1, shipping.address2].filter(Boolean).map(String).join(', '),
      governorate:
        zone.governorate ??
        resolveShippingGov(
          shipping.province ? String(shipping.province) : null,
          shipping.city ? String(shipping.city) : null,
        ) ??
        undefined,
      zip: shipping.zip != null ? String(shipping.zip) : undefined,
      raw: typedAddress([shipping.address1, shipping.address2, shipping.city, shipping.province, shipping.zip]),
      notes: order.note ? String(order.note) : undefined,
    },
    lines: lineItems.map((item) => {
      const row = item as Record<string, unknown>
      const variantTitle = row.variant_title ? String(row.variant_title) : undefined
      const titleBase = String(row.title ?? row.name ?? 'Article')
      const image =
        (row.image as { src?: string } | undefined)?.src ||
        (typeof row.image_url === 'string' ? row.image_url : undefined) ||
        (Array.isArray(row.properties)
          ? undefined
          : undefined)
      const quantity = Number(row.quantity ?? 1) || 1
      const unitPrice = money(row.price)
      // Line-level discount (discount_allocations, or total_discount) as a % of the gross line.
      const allocations = Array.isArray(row.discount_allocations) ? (row.discount_allocations as ShopifyMoney[]) : null
      const lineDiscount = allocations
        ? allocations.reduce((sum, a) => sum + money(a), 0)
        : row.total_discount != null
          ? money(row.total_discount)
          : null
      const gross = quantity * unitPrice
      const discountLabel = lineDiscountLabel(order, row)
      const channelDiscountPct =
        lineDiscount != null && gross > 0 ? Math.min(100, Math.round((lineDiscount / gross) * 1_000_000) / 10_000) : undefined
      return {
        externalProductId: row.product_id != null ? String(row.product_id) : undefined,
        externalVariantId: row.variant_id != null ? String(row.variant_id) : undefined,
        sku: row.sku ? String(row.sku) : undefined,
        title: variantTitle && variantTitle !== 'Default Title' ? `${titleBase} — ${variantTitle}` : titleBase,
        variantTitle,
        quantity,
        unitPrice,
        ...(channelDiscountPct != null ? { channelDiscountPct } : {}),
        ...(channelDiscountPct && discountLabel ? { channelDiscountLabel: discountLabel } : {}),
        imageUrl: image ? String(image) : undefined,
        // Carte cadeau Shopify (gift_card) ou ligne sans expédition : non physique.
        ...(row.gift_card === true || row.requires_shipping === false
          ? { requiresShipping: false }
          : row.requires_shipping === true
            ? { requiresShipping: true }
            : {}),
      }
    }),
    externalStatus: String(order.fulfilment_status ?? order.financial_status ?? ''),
    cancelled: Boolean(order.cancelled_at),
    raw: minimizeShopifyRaw(payload),
    utmSource,
    utmMedium,
    utmCampaign,
  }
}
