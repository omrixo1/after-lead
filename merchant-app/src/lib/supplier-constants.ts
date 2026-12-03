/* i18n-ignore-file — persisted activity labels (DB values), not rendered UI copy. */
/** Valeurs activité fournisseur (alignées backend `SUPPLIER_ACTIVITIES`). */
export const SUPPLIER_ACTIVITIES = [
  'Textile',
  'Cosmétiques',
  'Alimentaire',
  'Électronique',
  'Emballage',
  'Logistique',
  'Services',
  'Autre',
] as const

export type SupplierActivity = (typeof SUPPLIER_ACTIVITIES)[number]

export const SUPPLIER_ACTIVITY_OTHER: SupplierActivity = 'Autre'

/** Valeurs conditions de paiement (alignées backend `SUPPLIER_PAYMENT_TERMS`). */
export const SUPPLIER_PAYMENT_TERMS = [
  'Comptant',
  '15 j',
  '30 j',
  '60 j',
  'custom',
] as const

export type SupplierPaymentTerm = (typeof SUPPLIER_PAYMENT_TERMS)[number]

export const SUPPLIER_PAYMENT_TERM_CUSTOM: SupplierPaymentTerm = 'custom'
