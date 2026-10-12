/** Shape unique acceptée par OrderIngestService — aucun payload provider brut. */
export type NormalizedOrderLine = {
  externalProductId?: string
  externalVariantId?: string
  sku?: string
  title: string
  quantity: number
  unitPrice: number
}

export type NormalizedOrder = {
  externalId: string
  externalNumber?: string
  createdAt: Date
  currency: string
  total: number
  shippingFee: number
  isCod: boolean
  paymentMethod?: string
  customer: {
    name: string
    /** E.164-ish, préférer +216… */
    phone: string
    email?: string
  }
  shipping: {
    city: string
    address: string
    governorate?: string
    notes?: string
  }
  lines: NormalizedOrderLine[]
  externalStatus?: string
  cancelled: boolean
  raw?: unknown
}

export function normalizeTnPhone(raw: string | null | undefined): string {
  const digits = String(raw ?? '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('216') && digits.length >= 11) return `+${digits}`
  if (digits.length === 8) return `+216${digits}`
  if (digits.startsWith('0') && digits.length === 9) return `+216${digits.slice(1)}`
  return digits.startsWith('+') ? digits : `+${digits}`
}
