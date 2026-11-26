/**
 * Format monétaire canonique — source de vérité : `@afterlead/shared`.
 * Réexport pour compatibilité des imports `@/lib/money`.
 */
export {
  DEFAULT_DELIVERY_FEE_TND,
  formatMoney,
  formatMoneyAmount,
  formatMoneyCompact,
  lineDiscountAmount,
  resolveCodTotal,
  resolveDeliveryFee,
  resolveOrderDiscount,
} from '@afterlead/shared'
