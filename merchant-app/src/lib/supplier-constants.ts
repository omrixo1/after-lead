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
