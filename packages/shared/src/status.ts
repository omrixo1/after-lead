/** Statuts commande exposés staff (web + mobile). Alignés Prisma OrderStatus. */
export const ORDER_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'AWAITING_STOCK',
  'AT_FULFILLMENT',
  'PACKING',
  'READY_TO_SHIP',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'DELIVERY_FAILED',
  'RETURN_PENDING',
  'RETURN_RECEIVED',
  'CANCELLED',
  'POSTPONED',
] as const

export type OrderStatusCode = (typeof ORDER_STATUSES)[number]

export const ORDER_STATUS_LABELS: Record<
  OrderStatusCode,
  { fr: string; en: string; ar: string }
> = {
  PENDING: { fr: 'En attente', en: 'Pending', ar: 'قيد الانتظار' },
  CONFIRMED: { fr: 'Confirmée', en: 'Confirmed', ar: 'مؤكدة' },
  AWAITING_STOCK: { fr: 'Attente stock', en: 'Awaiting stock', ar: 'بانتظار المخزون' },
  AT_FULFILLMENT: { fr: 'En fulfillment', en: 'At fulfillment', ar: 'في التنفيذ' },
  PACKING: { fr: 'En préparation', en: 'Packing', ar: 'قيد التجهيز' },
  READY_TO_SHIP: { fr: 'Prêt à expédier', en: 'Ready to ship', ar: 'جاهز للشحن' },
  SHIPPED: { fr: 'Expédiée', en: 'Shipped', ar: 'تم الشحن' },
  OUT_FOR_DELIVERY: { fr: 'En livraison', en: 'Out for delivery', ar: 'قيد التوصيل' },
  DELIVERED: { fr: 'Livrée', en: 'Delivered', ar: 'تم التسليم' },
  DELIVERY_FAILED: { fr: 'Échec livraison', en: 'Delivery failed', ar: 'فشل التوصيل' },
  RETURN_PENDING: { fr: 'Retour non reçu', en: 'Return pending', ar: 'مرتجع معلّق' },
  RETURN_RECEIVED: { fr: 'Retour reçu', en: 'Return received', ar: 'مرتجع مستلم' },
  CANCELLED: { fr: 'Annulée', en: 'Cancelled', ar: 'ملغاة' },
  POSTPONED: { fr: 'À rappeler', en: 'To call back', ar: 'إعادة الاتصال' },
}

export function isOrderStatus(value: string): value is OrderStatusCode {
  return (ORDER_STATUSES as readonly string[]).includes(value)
}
