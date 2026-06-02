function str(v: unknown): string {
  if (v == null) return ''
  return String(v).trim()
}

function num(v: unknown): number | undefined {
  const n = Number.parseFloat(String(v ?? '').replace(',', '.'))
  return Number.isFinite(n) ? n : undefined
}

/** Accepte le format Shipper-like (address, items, external_order_id…) et le format AfterLead historique. */
export function normalizeConnectOrderBody(body: Record<string, unknown>): Record<string, unknown> {
  const b = { ...body }

  const orderId = str(b.id) || str(b.external_order_id)
  if (orderId) b.id = orderId

  const addressRaw = b.address ?? b.shippingAddress
  if (addressRaw && typeof addressRaw === 'object' && !Array.isArray(addressRaw)) {
    const a = addressRaw as Record<string, unknown>
    const division1 = str(a.division_1) || str(a.division1)
    const division2 = str(a.division_2) || str(a.division2)
    b.shippingAddress = {
      name: str(a.name) || str(b.customerName),
      address1: str(a.address1),
      address2: str(a.address2) || undefined,
      city: division2 || str(a.city),
      zip: str(a.zip) || undefined,
      country: str(a.country),
      phone: str(a.phone1) || str(a.phone) || str(b.customerPhone),
      division1: division1 || undefined,
      division2: division2 || undefined,
    }
    if (str(a.name) && !str(b.customerName)) b.customerName = str(a.name)
    if (str(a.phone1) && !str(b.customerPhone)) b.customerPhone = str(a.phone1)
  }

  const itemsRaw = Array.isArray(b.items)
    ? b.items
    : Array.isArray(b.lineItems)
      ? b.lineItems
      : null
  if (itemsRaw) {
    b.lineItems = itemsRaw.map((item) => {
      const row = item as Record<string, unknown>
      const qty = Math.max(1, Math.trunc(num(row.quantity) ?? 1))
      const totalLine = num(row.total_price)
      const unitPrice =
        num(row.price) ??
        (totalLine != null && qty > 0 ? totalLine / qty : undefined)
      const variantId =
        str(row.sourceVariantId) || str(row.id) || str(row.variantId)
      return {
        name: str(row.name) || str(row.title) || 'Article',
        quantity: qty,
        sourceVariantId: variantId || undefined,
        sourceProductId: str(row.sourceProductId) || str(row.productId) || undefined,
        sku: str(row.sku) || undefined,
        price: unitPrice,
      }
    })
  }

  if (b.is_cod !== undefined && b.isCod === undefined) b.isCod = Boolean(b.is_cod)
  if (b.shipping_total != null && b.shippingTotal === undefined) {
    b.shippingTotal = num(b.shipping_total)
  }
  if (b.auto_fulfill !== undefined && b.autoFulfill === undefined) {
    b.autoFulfill = Boolean(b.auto_fulfill)
  }
  if (b.with_confirmation !== undefined && b.withConfirmation === undefined) {
    b.withConfirmation = Boolean(b.with_confirmation)
  }
  if (str(b.store_name) && !str(b.storeName)) b.storeName = str(b.store_name)
  if (str(b.external_order_url) && !str(b.externalOrderUrl)) {
    b.externalOrderUrl = str(b.external_order_url)
  }

  return b
}
