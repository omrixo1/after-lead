/**
 * Carte cadeau : le drapeau Shopify (isGiftCard / gift_card) prime, mais le
 * product_type est souvent vide — le titre/type contenant « gift card » ou
 * « carte cadeau » suffit alors (produit non physique par nature).
 */
export function isGiftCardProduct(productType: string, title: string): boolean {
  const text = `${productType} ${title}`.toLowerCase()
  return text.includes('gift card') || text.includes('carte-cadeau') || text.includes('carte cadeau')
}
