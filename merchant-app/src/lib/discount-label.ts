import type { MessageKey } from '@/lib/i18n'

/** Map channel/Shopify discount codes to a translated label (never show the raw code). */
export function translateDiscountLabel(
  raw: string | null | undefined,
  t: (key: MessageKey) => string,
): string | null {
  if (!raw?.trim()) return null
  const u = raw.trim().toUpperCase()
  if (
    u.includes('QUANTITY') ||
    u.includes('QTY') ||
    u.includes('OFFRE') ||
    u.includes('UNITS') ||
    u.includes('UNITÉ') ||
    u.includes('UNITE')
  ) {
    return t('orders.discount.quantity')
  }
  if (u.includes('PERCENT') || u.includes('%') || u.includes('POURCENT')) {
    return t('orders.discount.percent')
  }
  if (u.includes('SHIPPING') || u.includes('LIVRAISON')) {
    return t('orders.discount.shipping')
  }
  return t('orders.discount.generic')
}
