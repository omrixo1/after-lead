/** Shape unique acceptée par OrderIngestService — aucun payload provider brut. */
export type NormalizedOrderLine = {
  externalProductId?: string
  externalVariantId?: string
  sku?: string
  title: string
  variantTitle?: string
  quantity: number
  unitPrice: number
  imageUrl?: string
  /** false = non physique (carte cadeau, digital, requires_shipping=false) :
   * signalé dans la liste, exclu du stock et de l’expédition. */
  requiresShipping?: boolean
  /** Remise du canal sur cette ligne, en % de sa valeur brute (EasySell / offres de quantité). Le prix unitaire reste avant remise. */
  channelDiscountPct?: number
  /** Nom de la remise côté canal (« QUANTITY DISCOUNT »…), affichage seulement. */
  channelDiscountLabel?: string
}

export type NormalizedOrder = {
  externalId: string
  externalNumber?: string
  createdAt: Date
  currency: string
  total: number
  shippingFee: number
  /** COD uniquement : toujours vrai. Conservé pour compat API/historique. */
  isCod: boolean
  paymentMethod?: string
  /** Paiement en ligne détecté chez le canal (à vérifier) — la commande reste COD chez nous. */
  onlinePaymentDetected?: boolean
  customer: {
    name: string
    /** E.164-ish, préférer +216… */
    phone: string
    phone2?: string
    email?: string
  }
  shipping: {
    city: string
    address: string
    governorate?: string
    /** Code postal as sent by the store (kept only when it is 4 digits). */
    zip?: string
    /** The address exactly as the customer typed it (shown « Saisi par le client »). */
    raw?: string
    notes?: string
  }
  lines: NormalizedOrderLine[]
  externalStatus?: string
  cancelled: boolean
  raw?: unknown
  /** Attribution marketing (Shopify / Woo). */
  utmSource?: string | null
  utmMedium?: string | null
  utmCampaign?: string | null
}

export function normalizeTnPhone(raw: string | null | undefined): string {
  const digits = String(raw ?? '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('216') && digits.length >= 11) return `+${digits}`
  if (digits.length === 8) return `+216${digits}`
  if (digits.startsWith('0') && digits.length === 9) return `+216${digits.slice(1)}`
  return digits.startsWith('+') ? digits : `+${digits}`
}

/** Affichage UI TN : « 22 100 187 » (depuis +216… ou chiffres locaux). */
export function formatTnPhoneDisplay(raw: string | null | undefined): string {
  const normalized = normalizeTnPhone(raw)
  const digits = normalized.replace(/\D/g, '')
  const local = digits.startsWith('216') && digits.length >= 11 ? digits.slice(3, 11) : digits.slice(-8)
  if (local.length !== 8) return String(raw ?? '').trim()
  return `${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5)}`
}

/** Chiffres uniquement pour recherche téléphone (spaces / +216 ignorés). */
export function phoneSearchDigits(raw: string | null | undefined): string {
  return String(raw ?? '').replace(/\D/g, '')
}

/**
 * EasySell / certains flux Shopify envoient un nom de famille vide comme « - ».
 * Trim + ignore les tirets seuls ; nettoie aussi un nom déjà joint (« MEd - » → « MEd »).
 */
export function cleanCustomerNamePart(part: string | null | undefined): string {
  const t = String(part ?? '').trim()
  if (!t || t === '-' || t === '—' || t === '–') return ''
  return t
}

export function joinCustomerName(
  ...parts: Array<string | null | undefined>
): string {
  return parts.map(cleanCustomerNamePart).filter(Boolean).join(' ').trim()
}

/**
 * Certains canaux envoient une ville réduite à un tiret (« - ») : elle doit
 * disparaître, sinon la liste affiche « Ariana · - ».
 */
export function cleanShippingCity(city: string | null | undefined): string {
  const t = String(city ?? '').trim()
  if (!t || t === '-' || t === '—' || t === '–') return ''
  return t
}

export function cleanCustomerName(name: string | null | undefined): string {
  // « dali - » / « dali- » / tirets orphelins en fin de chaîne
  const stripped = String(name ?? '')
    .replace(/[\s]*[-—–]+[\s]*$/g, '')
    .trim()
  return joinCustomerName(...stripped.split(/\s+/))
}

/** The store address parts joined as typed (blank parts dropped), for « Saisi par le client ». */
export function typedAddress(parts: unknown[]): string | undefined {
  const text = parts
    .map((p) => (p == null ? '' : String(p).replace(/\s+/g, ' ').trim()))
    .filter(Boolean)
    .join(', ')
  return text ? text.slice(0, 500) : undefined
}
