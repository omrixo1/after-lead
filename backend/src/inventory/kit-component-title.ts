import { displayProductTitle } from '../confirmation/confirmation.types'

/** Kit component label: product + variant, never Shopify « Default Title ». */
export function kitComponentDisplayTitle(
  productTitle: string | null | undefined,
  variantTitle: string | null | undefined,
  fallback = '',
): string {
  return displayProductTitle(productTitle, variantTitle) || fallback
}
