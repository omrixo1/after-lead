import type { AppLocale } from './date.js'

export type StageLocaleText = { fr: string; en: string; ar: string }

/** Per-language display overrides set by the merchant (empty = default). */
export type StageNameI18n = Partial<Record<AppLocale, string>>

export type StageLabelSource = {
  name: string | null | undefined
  globalStatus: string | null | undefined
  nameI18n?: unknown
}

/**
 * Canonical label of each order status — must stay identical to the merchant
 * app `workflow.status.*` messages (a unit test enforces parity).
 */
export const STAGE_STATUS_LABELS: Record<string, StageLocaleText> = {
  PENDING: { fr: 'En attente', en: 'Pending', ar: 'قيد الانتظار' },
  POSTPONED: { fr: 'À rappeler', en: 'To call back', ar: 'إعادة الاتصال' },
  ON_HOLD: { fr: 'En pause', en: 'On hold', ar: 'متوقفة مؤقتًا' },
  UNREACHABLE: { fr: 'Injoignable', en: 'Unreachable', ar: 'لا يمكن الوصول إليه' },
  CONFIRMED: { fr: 'Confirmée', en: 'Confirmed', ar: 'مؤكّدة' },
  AWAITING_STOCK: { fr: 'Attente stock', en: 'Awaiting stock', ar: 'بانتظار المخزون' },
  AWAITING_PARCEL: { fr: 'Attente colis', en: 'Awaiting parcel', ar: 'بانتظار الطرد' },
  PACKING: { fr: 'En préparation', en: 'Packing', ar: 'قيد التحضير' },
  AT_FULFILLMENT: { fr: 'Envoyée au fulfillment', en: 'At fulfillment', ar: 'لدى مركز التنفيذ' },
  READY_TO_SHIP: { fr: 'Prêt à expédier', en: 'Ready to ship', ar: 'جاهزة للشحن' },
  STORE_PICKUP: { fr: 'Retrait sur place', en: 'Store pickup', ar: 'استلام من المتجر' },
  SHIPPED: { fr: 'Expédiée', en: 'Shipped', ar: 'تم الشحن' },
  OUT_FOR_DELIVERY: { fr: 'En livraison', en: 'Out for delivery', ar: 'قيد التوصيل' },
  DELIVERY_FAILED: { fr: 'Échec livraison', en: 'Delivery failed', ar: 'فشل التوصيل' },
  LOST: { fr: 'Perdue', en: 'Lost', ar: 'مفقودة' },
  DELIVERED: { fr: 'Livrée', en: 'Delivered', ar: 'تم التوصيل' },
  PARTIALLY_DELIVERED: { fr: 'Partiellement livrée', en: 'Partially delivered', ar: 'تم توصيلها جزئيًا' },
  PAID: { fr: 'Encaissement reçu', en: 'COD collected', ar: 'تم تحصيل المبلغ' },
  RETURN_IN_TRANSIT: { fr: 'Retour en cours', en: 'Return in transit', ar: 'الإرجاع في الطريق' },
  RETURN_REQUESTED: { fr: 'Retour demandé', en: 'Return requested', ar: 'مطلوب إرجاع' },
  EXCHANGE_REQUESTED: { fr: 'Échange demandé', en: 'Exchange requested', ar: 'مطلوب استبدال' },
  RETURN_QC: { fr: 'Contrôle retour', en: 'Return quality check', ar: 'فحص جودة الإرجاع' },
  RETURNED: { fr: 'Retournée', en: 'Returned', ar: 'تم الإرجاع' },
  CANCELLED: { fr: 'Annulée', en: 'Cancelled', ar: 'ملغاة' },
}

/**
 * Names seeded for system stages over time (singular / plural / older wording).
 * A stored name matching one of these (or a canonical label) is "not renamed".
 */
export const LEGACY_DEFAULT_STAGE_NAMES: Record<string, readonly string[]> = {
  PENDING: ['En attente'],
  POSTPONED: ['Reportée', 'Reportées', 'À rappeler'],
  ON_HOLD: ['En pause'],
  UNREACHABLE: ['Injoignable', 'Injoignables', 'Clients injoignables'],
  CONFIRMED: ['Confirmée', 'Confirmées'],
  AWAITING_STOCK: ['Attente stock', 'En attente du stock', 'En attente de stock'],
  AWAITING_PARCEL: ['Attente colis', 'En attente de colis', 'En attente des colis'],
  PACKING: ['En préparation'],
  AT_FULFILLMENT: ['Envoyée au fulfillment', 'Chez le fulfillment', 'En fulfillment'],
  READY_TO_SHIP: ['Prêt à expédier'],
  STORE_PICKUP: ['Retrait sur place'],
  SHIPPED: ['Expédiée', 'Expédiées'],
  OUT_FOR_DELIVERY: ['En livraison', 'En cours de livraison'],
  DELIVERY_FAILED: ['Échec livraison', 'Échec de livraison'],
  LOST: ['Perdue', 'Perdues'],
  DELIVERED: ['Livrée', 'Livrées'],
  PARTIALLY_DELIVERED: ['Partiellement livrée', 'Partiellement livrées'],
  PAID: ['Payée', 'Payées', 'Encaissement reçu'],
  RETURN_IN_TRANSIT: ['Retour en cours', 'Retour non reçu'],
  RETURN_REQUESTED: ['Retour demandé'],
  EXCHANGE_REQUESTED: ['Échange demandé'],
  RETURN_QC: ['Contrôle retour'],
  RETURNED: ['Retournée', 'Retournées', 'Retour reçu'],
  CANCELLED: ['Annulée', 'Annulées'],
}

const STAGE_LOCALES: readonly AppLocale[] = ['fr', 'en', 'ar']
export const STAGE_NAME_MAX_LENGTH = 60

export function normalizeStageName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’'`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

const defaultNameIndex = new Map<string, Set<string>>()
for (const status of new Set([...Object.keys(STAGE_STATUS_LABELS), ...Object.keys(LEGACY_DEFAULT_STAGE_NAMES)])) {
  const names = new Set<string>()
  const labels = STAGE_STATUS_LABELS[status]
  if (labels) for (const locale of STAGE_LOCALES) names.add(normalizeStageName(labels[locale]))
  for (const legacy of LEGACY_DEFAULT_STAGE_NAMES[status] ?? []) names.add(normalizeStageName(legacy))
  defaultNameIndex.set(status, names)
}

/** True when the stored name is empty or one of the status's default names (any language, accents/case ignored). */
export function isDefaultStageName(name: string | null | undefined, globalStatus: string | null | undefined): boolean {
  const normalized = normalizeStageName(name ?? '')
  if (!normalized) return true
  if (!globalStatus) return false
  return defaultNameIndex.get(globalStatus)?.has(normalized) ?? false
}

export function stageStatusLabel(globalStatus: string | null | undefined, locale: AppLocale): string | null {
  if (!globalStatus) return null
  return STAGE_STATUS_LABELS[globalStatus]?.[locale] ?? null
}

/** Keeps only non-empty fr/en/ar strings, trimmed and length-capped. */
export function sanitizeStageNameI18n(raw: unknown): StageNameI18n {
  const out: StageNameI18n = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const locale of STAGE_LOCALES) {
    const value = (raw as Record<string, unknown>)[locale]
    if (typeof value !== 'string') continue
    const trimmed = value.replace(/\s+/g, ' ').trim().slice(0, STAGE_NAME_MAX_LENGTH)
    if (trimmed) out[locale] = trimmed
  }
  return out
}

/**
 * Display name of a stage in `locale`:
 * 1. the merchant's override for that language;
 * 2. the custom name when the stage was renamed;
 * 3. the canonical label of its status (`statusLabel` lets the app use its own i18n).
 */
export function resolveStageName(
  stage: StageLabelSource,
  locale: AppLocale,
  statusLabel: (globalStatus: string) => string | null | undefined = (status) => stageStatusLabel(status, locale),
): string {
  const override = sanitizeStageNameI18n(stage.nameI18n)[locale]
  if (override) return override
  const name = (stage.name ?? '').trim()
  if (name && !isDefaultStageName(name, stage.globalStatus)) return name
  const label = stage.globalStatus ? statusLabel(stage.globalStatus) : null
  return label || name || (stage.globalStatus ?? '')
}
