export type CodFormFieldId =
  | 'fullName'
  | 'phone'
  | 'whatsapp'
  | 'email'
  | 'address'
  | 'city'
  | 'governorate'
  | 'postalCode'
  | 'notes'
  | 'product'

export type CodFormFieldDef = {
  id: CodFormFieldId
  label: string
  placeholder: string
  inputType: 'text' | 'tel' | 'email' | 'number' | 'textarea' | 'select'
  options?: string[]
}

export const COD_FORM_FIELD_CATALOG: CodFormFieldDef[] = [
  {
    id: 'fullName',
    label: 'Nom complet',
    placeholder: 'Ex. Ahmed Ben Ali',
    inputType: 'text',
  },
  {
    id: 'phone',
    label: 'Téléphone',
    placeholder: 'Ex. 20 123 456',
    inputType: 'tel',
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    placeholder: 'Ex. 20 123 456',
    inputType: 'tel',
  },
  {
    id: 'email',
    label: 'E-mail',
    placeholder: 'Ex. client@email.com',
    inputType: 'email',
  },
  {
    id: 'address',
    label: 'Adresse de livraison',
    placeholder: 'Rue, quartier',
    inputType: 'text',
  },
  {
    id: 'city',
    label: 'Ville',
    placeholder: 'Ex. Tunis',
    inputType: 'text',
  },
  {
    id: 'governorate',
    label: 'Gouvernorat',
    placeholder: 'Choisir…',
    inputType: 'select',
    options: [
      'Ariana',
      'Béja',
      'Ben Arous',
      'Bizerte',
      'Gabès',
      'Gafsa',
      'Jendouba',
      'Kairouan',
      'Kasserine',
      'Kébili',
      'Le Kef',
      'Mahdia',
      'Manouba',
      'Médenine',
      'Monastir',
      'Nabeul',
      'Sfax',
      'Sidi Bouzid',
      'Siliana',
      'Sousse',
      'Tataouine',
      'Tozeur',
      'Tunis',
      'Zaghouan',
    ],
  },
  {
    id: 'postalCode',
    label: 'Code postal',
    placeholder: 'Ex. 1000',
    inputType: 'text',
  },
  {
    id: 'notes',
    label: 'Notes de livraison',
    placeholder: 'Instructions pour le livreur…',
    inputType: 'textarea',
  },
  {
    id: 'product',
    label: 'Produit souhaité',
    placeholder: 'Ex. Huile d’olive 1 L',
    inputType: 'text',
  },
]

export const DEFAULT_COD_FORM_FIELDS: CodFormFieldId[] = [
  'fullName',
  'phone',
  'address',
  'city',
]

const FIELD_BY_ID = new Map(COD_FORM_FIELD_CATALOG.map((f) => [f.id, f]))
const VALID_IDS = new Set(COD_FORM_FIELD_CATALOG.map((f) => f.id))

export function codFormFieldById(id: CodFormFieldId): CodFormFieldDef {
  return FIELD_BY_ID.get(id)!
}

export function parseCodFormFields(value: unknown): CodFormFieldId[] {
  if (!Array.isArray(value)) return [...DEFAULT_COD_FORM_FIELDS]
  const parsed = value.filter(
    (id): id is CodFormFieldId =>
      typeof id === 'string' &&
      id !== 'quantity' &&
      VALID_IDS.has(id as CodFormFieldId),
  )
  return parsed.length > 0 ? parsed : [...DEFAULT_COD_FORM_FIELDS]
}

export function availableCodFormFields(
  enabled: CodFormFieldId[],
): CodFormFieldDef[] {
  const used = new Set(enabled)
  return COD_FORM_FIELD_CATALOG.filter((f) => !used.has(f.id))
}
