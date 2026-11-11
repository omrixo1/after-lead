/** API messages (POS_API_MESSAGES): `code` -> FR/EN/AR, merged into API_MESSAGES. */
export const POS_API_MESSAGES = {
  'pos.shopNotFound': {
    fr: 'Boutique introuvable',
    en: 'Shop not found',
    ar: 'المتجر غير موجود',
  },
  'pos.invalidEndStage': {
    fr: 'Étape de fin invalide (doit être Livrée)',
    en: 'Invalid end stage (must be Delivered)',
    ar: 'مرحلة النهاية غير صالحة (يجب أن تكون «مُسلَّم»)',
  },
  'pos.emptyCart': {
    fr: 'Panier vide',
    en: 'Empty cart',
    ar: 'السلة فارغة',
  },
  'pos.invalidPaymentMethod': {
    fr: 'Moyen de paiement invalide',
    en: 'Invalid payment method',
    ar: 'وسيلة الدفع غير صالحة',
  },
  'pos.specifyOtherPayment': {
    fr: 'Précisez le moyen « Autre »',
    en: 'Specify the “Other” payment method',
    ar: 'حدّد وسيلة الدفع «أخرى»',
  },
  'pos.invalidUnitPrice': {
    fr: 'Prix unitaire invalide',
    en: 'Invalid unit price',
    ar: 'سعر الوحدة غير صالح',
  },
  'pos.itemNameRequired': {
    fr: 'Nom d’article requis',
    en: 'Item name required',
    ar: 'اسم المنتج مطلوب',
  },
  'pos.variantNotFound': {
    fr: 'Variante introuvable: {id}',
    en: 'Variant not found: {id}',
    ar: 'المتغير غير موجود: {id}',
  },
  'pos.priceEditForbidden': {
    fr: 'Modification de prix non autorisée',
    en: 'Price change not allowed',
    ar: 'تعديل السعر غير مسموح',
  },
  'pos.discountForbidden': {
    fr: 'Remise non autorisée',
    en: 'Discount not allowed',
    ar: 'الخصم غير مسموح',
  },
  'pos.amountReceivedShort': {
    fr: 'Montant reçu insuffisant',
    en: 'Amount received is insufficient',
    ar: 'المبلغ المستلم غير كافٍ',
  },
  'pos.saleNotFound': {
    fr: 'Vente introuvable',
    en: 'Sale not found',
    ar: 'البيع غير موجود',
  },
  'pos.cancelManagerOnly': {
    fr: 'Annulation réservée aux responsables',
    en: 'Cancellation reserved for managers',
    ar: 'الإلغاء مخصص للمسؤولين',
  },
  'pos.saleAlreadyCancelled': {
    fr: 'Vente déjà annulée',
    en: 'Sale already cancelled',
    ar: 'البيع ملغى بالفعل',
  },
  'pos.invalidCountedAmount': {
    fr: 'Montant compté invalide',
    en: 'Invalid counted amount',
    ar: 'المبلغ المحسوب غير صالح',
  },
} as const
