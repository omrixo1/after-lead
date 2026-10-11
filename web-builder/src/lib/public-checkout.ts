import { publicStorefrontFetch } from '@/lib/public-storefront-api'

export type PublicCheckoutCustomer = {
  name: string
  phone: string
  email?: string
  address: string
  city: string
  zip?: string
}

export type PublicCheckoutLine = {
  storefrontProductId: string
  qty: number
}

export type PublicCheckoutPayload = {
  customer: PublicCheckoutCustomer
  items: PublicCheckoutLine[]
  notes?: string
  _honeypot?: string
  idempotencyKey?: string
}

export type PublicCheckoutConfirmation = {
  orderReference: string
  message: string
  currency: string
  total: number
}

export function createCheckoutIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `cod-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
}

export async function submitPublicCheckout(
  storefrontHost: string,
  payload: PublicCheckoutPayload,
): Promise<PublicCheckoutConfirmation> {
  return publicStorefrontFetch<PublicCheckoutConfirmation>('/public/checkout', storefrontHost, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}
