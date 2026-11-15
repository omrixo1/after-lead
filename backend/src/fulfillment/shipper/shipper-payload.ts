import { createHmac, randomBytes, timingSafeEqual } from 'crypto'

export const SHIPPER_BASE = 'https://server.shipper.network/api/v1'

export function localTnPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  if (digits.startsWith('216') && digits.length >= 11) return digits.slice(-8)
  if (digits.length >= 8) return digits.slice(-8)
  return digits
}

/** phone1 = 8 chiffres locaux. phone2 seulement si un second numéro distinct existe. */
export function shipperPhones(primary: string, secondary?: string | null): { phone1: string; phone2?: string } {
  const chunks = String(primary ?? '')
    .split(/[/|,;]+/)
    .map((part) => part.trim())
    .filter(Boolean)
  const phone1 = localTnPhone(chunks[0] || primary || '')
  const extras = [secondary, ...chunks.slice(1)].filter((value): value is string => Boolean(value?.trim()))
  const phone2 = extras.map((value) => localTnPhone(value)).find((value) => value.length === 8 && value !== phone1)
  return phone2 ? { phone1, phone2 } : { phone1 }
}

/** Our reference on the Shipper order; also the key to find it again (no idempotency key in the API). */
export function shipperExternalOrderId(order: { id: string; externalNumber?: string | null }): string {
  return order.externalNumber || order.id
}

export type ShipperOrderItem = { id: string; quantity: number; total_price: number }

export function buildShipperOrderBody(args: {
  name: string
  phone: string
  phone2?: string | null
  address1: string
  address2?: string | null
  division1: string
  division2: string
  items: ShipperOrderItem[]
  shippingTotal: number
  isCod: boolean
  storeName: string
  autoFulfill: boolean
  /** When true, Shipper calls the customer before shipping. */
  withConfirmation?: boolean
  externalOrderId: string
  externalOrderUrl: string
}) {
  const phones = shipperPhones(args.phone, args.phone2)
  return {
    address: {
      name: args.name,
      phone1: phones.phone1,
      ...(phones.phone2 ? { phone2: phones.phone2 } : {}),
      address1: args.address1,
      ...(args.address2 ? { address2: args.address2 } : {}),
      division_1: args.division1,
      division_2: args.division2,
      country: 'TN',
    },
    items: args.items,
    shipping_total: args.shippingTotal,
    is_cod: true,
    auto_fulfill: args.autoFulfill,
    with_confirmation: args.withConfirmation === true,
    store_name: args.storeName,
    external_order_id: args.externalOrderId,
    external_order_url: args.externalOrderUrl,
  }
}

/** Catalog product used as a single COD line for delivery-only parcels. */
export const SHIPPER_DELIVERY_PRODUCT_SKU = 'AL-PARCEL'
export const SHIPPER_DELIVERY_PRODUCT_NAME = 'Colis After Lead'
/** Order tag: confirmation is handled by Shipper (skip our call queue). */
export const SHIPPER_CONFIRMATION_TAG = 'confirmation:shipper'

export function newWebhookSecret(): string {
  return randomBytes(32).toString('hex')
}

export function shipperSignature(secret: string, rawBody: Buffer | string): string {
  return createHmac('sha256', secret).update(rawBody).digest('hex')
}

export function verifyShipperSignature(secret: string, rawBody: Buffer | string, header: string | undefined): boolean {
  if (!header?.trim()) return false
  const expected = shipperSignature(secret, rawBody)
  const a = Buffer.from(expected)
  const b = Buffer.from(header.trim())
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

export function frenchShipperError(status: number, body: unknown): string {
  const text = JSON.stringify(body ?? '')
  if (status === 422 && /no shipments available to cancel/i.test(text)) {
    return 'Déjà expédiée par Shipper, annulation impossible'
  }
  if (status === 422 && /division/i.test(text)) return 'Délégation invalide'
  if (status === 422 && /product|variant|item/i.test(text)) return 'Produit non lié à Shipper'
  if (status === 401 || status === 403) return 'Clé API Shipper refusée'
  if (status === 429) return 'Shipper limite le débit, réessayez dans un instant'
  if (typeof body === 'object' && body && 'error' in body && typeof (body as { error: unknown }).error === 'string') {
    return (body as { error: string }).error
  }
  return `Shipper a refusé la demande (${status})`
}

export type RateClass = 'read' | 'write' | 'reference' | 'dashboard' | 'destructive'

export const RATE_LIMITS: Record<RateClass, number> = {
  read: 120,
  write: 30,
  reference: 60,
  dashboard: 12,
  destructive: 20,
}

export function rateClassFor(method: string, path: string): RateClass {
  if (path.startsWith('/dashboard')) return 'dashboard'
  if (path.startsWith('/countries')) return 'reference'
  if (method === 'DELETE' || path.endsWith('/cancel')) return 'destructive'
  if (method === 'GET') return 'read'
  return 'write'
}
