import type { Prisma } from '@prisma/client'

const GIFT_CARD_NEEDLES = ['gift card', 'carte cadeau', 'carte-cadeau'] as const

/**
 * Carte cadeau : le drapeau Shopify (isGiftCard / gift_card) prime, mais le
 * product_type est souvent vide — le titre/type contenant « gift card » ou
 * « carte cadeau » suffit alors (produit non physique par nature).
 */
export function isGiftCardProduct(productType: string, title: string): boolean {
  const text = `${productType} ${title}`.toLowerCase()
  return GIFT_CARD_NEEDLES.some((n) => text.includes(n))
}

/**
 * Produit physique (stock, ruptures, réappro) : expédiable et pas une carte cadeau.
 * Le titre couvre les anciens imports encore marqués `requiresShipping`.
 */
export function isPhysicalVariant(v: {
  requiresShipping?: boolean | null
  title?: string | null
  productTitle?: string | null
}): boolean {
  if (v.requiresShipping === false) return false
  return !isGiftCardProduct('', `${v.productTitle ?? ''} ${v.title ?? ''}`)
}

/** Filtre Prisma équivalent à `isPhysicalVariant`. */
export function physicalVariantWhere(): Prisma.VariantWhereInput {
  return {
    requiresShipping: true,
    NOT: {
      OR: GIFT_CARD_NEEDLES.flatMap((n) => [
        { title: { contains: n, mode: 'insensitive' as const } },
        { product: { title: { contains: n, mode: 'insensitive' as const } } },
      ]),
    },
  }
}
