import { DURATION_UNITS, type AppLocale } from './date.js'
import { COMMON_API_MESSAGES } from './api-messages-common.js'
import { INVENTORY_API_MESSAGES } from './api-messages-inventory.js'
import { AUTH_API_MESSAGES } from './api-messages-auth.js'
import { POS_API_MESSAGES } from './api-messages-pos.js'
import { APPS_API_MESSAGES } from './api-messages-apps.js'
import { FINANCE_API_MESSAGES } from './api-messages-finance.js'
import { USERS_TEAM_API_MESSAGES } from './api-messages-users-team.js'
import { CONFIRMATION_API_MESSAGES } from './api-messages-confirmation.js'
import { SHIPPING_API_MESSAGES } from './api-messages-shipping.js'
import { STAGE_STATUS_LABELS, type StageLocaleText } from './stage-label.js'

/**
 * Messages returned by the API as `{ code, params }`: the app translates the code
 * with its own i18n (`api.<code>` keys, generated from this catalog); the backend
 * also fills `message` in the request's Accept-Language for older clients.
 */
export const API_MESSAGES = {
  ...COMMON_API_MESSAGES,
  ...INVENTORY_API_MESSAGES,
  ...AUTH_API_MESSAGES,
  ...POS_API_MESSAGES,
  ...USERS_TEAM_API_MESSAGES,
  ...APPS_API_MESSAGES,
  ...FINANCE_API_MESSAGES,
  ...CONFIRMATION_API_MESSAGES,
  ...SHIPPING_API_MESSAGES,
  'scan.empty': { fr: 'Scan vide', en: 'Empty scan', ar: 'مسح فارغ' },
  'scan.unknownCode': {
    fr: 'Code non reconnu — scannez le code-barres de l’étiquette',
    en: 'Code not recognised — scan the barcode on the label',
    ar: 'رمز غير معروف — امسح الباركود الموجود على الملصق',
  },
  'scan.otherWorkspace': { fr: 'Étiquette d’un autre espace', en: 'Label from another workspace', ar: 'ملصق من مساحة عمل أخرى' },
  'scan.labelStale': { fr: 'Étiquette périmée — réimprimez-la', en: 'Outdated label — reprint it', ar: 'ملصق قديم — أعد طباعته' },
  'scan.unknownManifestQr': { fr: 'QR manifeste inconnu', en: 'Unknown manifest QR', ar: 'رمز QR لمانيفست غير معروف' },
  'scan.unknownLotQr': { fr: 'QR manifeste inconnu', en: 'Unknown manifest QR', ar: 'رمز QR لمانيفست غير معروف' },
  'scan.manifest': { fr: 'Manifeste {code}', en: 'Manifest {code}', ar: 'المانيفست {code}' },
  'scan.lot': { fr: 'Manifeste {ref}', en: 'Manifest {ref}', ar: 'المانيفست {ref}' },
  'scan.lotRemove': {
    fr: 'Manifeste {ref} — Retirer du carton : {refs}',
    en: 'Manifest {ref} — Remove from the box: {refs}',
    ar: 'المانيفست {ref} — أخرج من الكرتونة: {refs}',
  },
  'scan.lotRevoked': { fr: 'Manifeste annulé / QR révoqué', en: 'Manifest cancelled / QR revoked', ar: 'مانيفست ملغى / رمز QR ملغى' },
  'scan.shipmentRevoked': { fr: 'Envoi annulé', en: 'Shipment cancelled', ar: 'تم إلغاء الإرسال' },
  'scan.outOfRoute': { fr: 'Hors de votre tournée', en: 'Not on your route', ar: 'خارج جولتك' },
  'scan.cancelledDoNotShip': { fr: 'ANNULÉE — ne pas expédier', en: 'CANCELLED — do not ship', ar: 'ملغاة — لا تشحن' },
  'scan.cancelledDoNotDeliver': { fr: 'ANNULÉE — ne pas livrer', en: 'CANCELLED — do not deliver', ar: 'ملغاة — لا تسلّم' },
  'scan.noOrder': {
    fr: 'Code non reconnu — scannez le code-barres de l’étiquette',
    en: 'Code not recognised — scan the barcode on the label',
    ar: 'رمز غير معروف — امسح الباركود الموجود على الملصق',
  },
  'scan.warehouseForbidden': {
    fr: 'Cette tâche appartient à un entrepôt qui ne vous est pas assigné.',
    en: 'This task belongs to a warehouse you are not assigned to.',
    ar: 'هذه المهمة تابعة لمستودع غير مخصص لك.',
  },
  'lookup.notRecognized': {
    fr: 'Code non reconnu — scannez le code-barres de l’étiquette',
    en: 'Code not recognised — scan the barcode on the label',
    ar: 'رمز غير معروف — امسح الباركود الموجود على الملصق',
  },
  'lookup.revoked': { fr: 'Envoi annulé — ancienne étiquette', en: 'Shipment cancelled — old label', ar: 'تم إلغاء الإرسال — بوليصة قديمة' },
  'lookup.revokedDetail': {
    fr: 'Ne pas expédier avec ce QR / étiquette.',
    en: 'Do not ship with this QR / label.',
    ar: 'لا تشحن بهذا الرمز / الملصق.',
  },
  'lookup.cancelled': { fr: 'ANNULÉE — ne pas expédier', en: 'CANCELLED — do not ship', ar: 'ملغاة — لا تشحن' },
  'lookup.packing': { fr: 'En préparation — doit être emballé', en: 'Packing — must be packed', ar: 'قيد التحضير — يجب تغليفه' },
  'lookup.ready': {
    fr: 'Prêt à expédier — doit partir avec le livreur',
    en: 'Ready to ship — must leave with the courier',
    ar: 'جاهز للشحن — يجب أن يغادر مع المندوب',
  },
  'lookup.shippedOn': { fr: 'Expédiée le {date}', en: 'Shipped on {date}', ar: 'شُحنت في {date}' },
  'lookup.manifestRef': { fr: 'manifeste #{code}', en: 'manifest #{code}', ar: 'المانيفست #{code}' },
  'lookup.courier': { fr: 'livreur {name}', en: 'courier {name}', ar: 'المندوب {name}' },
  'lookup.manifestStatus': { fr: 'Manifeste : {manifestStatus}', en: 'Manifest: {manifestStatus}', ar: 'المانيفست: {manifestStatus}' },
  'lookup.delivered': { fr: 'Livrée', en: 'Delivered', ar: 'تم التوصيل' },
  'lookup.storePickup': {
    fr: 'Retrait sur place — ne pas remettre au livreur',
    en: 'Store pickup — do not hand to the courier',
    ar: 'استلام من المتجر — لا تسلّمه للمندوب',
  },
  'lookup.storePickupDetail': {
    fr: 'Le client récupère le colis en boutique ou à l’entrepôt.',
    en: 'The customer collects the parcel at the shop or warehouse.',
    ar: 'يستلم العميل الطرد من المتجر أو المستودع.',
  },
  'lookup.returnRequested': { fr: 'Retour demandé — attendre le colis', en: 'Return requested — wait for the parcel', ar: 'مطلوب إرجاع — انتظر الطرد' },
  'lookup.exchangeRequested': {
    fr: 'Échange demandé — ne pas renvoyer l’original',
    en: 'Exchange requested — do not send the original back',
    ar: 'مطلوب استبدال — لا تُعِد إرسال الأصلي',
  },
  'lookup.returnQc': { fr: 'Contrôle retour — décider ligne par ligne', en: 'Return check — decide line by line', ar: 'فحص الإرجاع — قرّر سطرًا بسطر' },
  'lookup.returnQcDetail': { fr: 'Remis en stock ou endommagé.', en: 'Back to stock or damaged.', ar: 'يعاد إلى المخزون أو تالف.' },
  'lookup.deliveryFailedDetail': {
    fr: 'Colis à traiter selon la procédure retours / re-livraison.',
    en: 'Handle the parcel with the returns / redelivery procedure.',
    ar: 'عالج الطرد وفق إجراء الإرجاع / إعادة التوصيل.',
  },
  'lookup.awaitingStock': { fr: 'Attente stock — ne pas emballer', en: 'Awaiting stock — do not pack', ar: 'بانتظار المخزون — لا تغلّفه' },
  'lookup.confirmed': { fr: 'Confirmée — pas encore en préparation', en: 'Confirmed — not packing yet', ar: 'مؤكّدة — لم يبدأ التحضير بعد' },
  'lookup.pending': { fr: 'En attente — non confirmée', en: 'Pending — not confirmed', ar: 'قيد الانتظار — غير مؤكّدة' },
  'lookup.status': { fr: '{orderStatus}', en: '{orderStatus}', ar: '{orderStatus}' },
  'pack.ok': { fr: 'Scan OK', en: 'Scan OK', ar: 'تم المسح' },
  'pack.prepackPartial': {
    fr: 'Colis {code} scanné ({used}/{total}) — continuez',
    en: 'Parcel {code} scanned ({used}/{total}) — continue',
    ar: 'تم مسح الطرد {code} ({used}/{total}) — تابع',
  },
  'pack.prepackUsed': {
    fr: 'Colis prêt {code} utilisé — commande prête à expédier',
    en: 'Pre-packed parcel {code} used — order ready to ship',
    ar: 'استُخدم الطرد الجاهز {code} — الطلب جاهز للشحن',
  },
  'pack.alreadyPassed': { fr: 'Vérification déjà validée', en: 'Check already passed', ar: 'تم اعتماد التحقق مسبقًا' },
  'pack.failed': { fr: 'Vérification en échec — réinitialisez', en: 'Check failed — reset it', ar: 'فشل التحقق — أعد التعيين' },
  'pack.unknownBarcode': { fr: 'Code-barres inconnu', en: 'Unknown barcode', ar: 'رمز شريطي غير معروف' },
  'pack.wrongItem': {
    fr: 'Article « {item} » n’appartient pas à cette commande',
    en: 'Item “{item}” is not part of this order',
    ar: 'المنتج «{item}» لا ينتمي إلى هذا الطلب',
  },
  'pack.alreadyComplete': {
    fr: 'Quantité déjà complète pour cet article',
    en: 'Quantity already complete for this item',
    ar: 'الكمية مكتملة مسبقًا لهذا المنتج',
  },
  'analytics.noOrders': {
    fr: 'Aucune commande sur la période.',
    en: 'No orders in this period.',
    ar: 'لا توجد طلبات في هذه الفترة.',
  },
  'analytics.noPresence': {
    fr: 'Aucune donnée de présence sur la période.',
    en: 'No presence data for this period.',
    ar: 'لا بيانات حضور لهذه الفترة.',
  },
  'analytics.costPriceMissing': {
    fr: 'Ajoutez le prix de revient pour voir la marge.',
    en: 'Add cost price to see margin.',
    ar: 'أضف سعر التكلفة لعرض الهامش.',
  },
  'analytics.carrierFeesMissing': {
    fr: 'Configurez les frais transporteur pour le coût de livraison.',
    en: 'Configure carrier fees for delivery cost.',
    ar: 'اضبط رسوم الناقل لتكلفة التوصيل.',
  },
  'print.unavailable': {
    fr: 'L’impression est temporairement indisponible, veuillez réessayer.',
    en: 'Printing is temporarily unavailable, please retry.',
    ar: 'الطباعة غير متاحة مؤقتًا، يرجى إعادة المحاولة.',
  },
  'print.busy': {
    fr: 'Trop d’impressions en cours, veuillez réessayer dans un instant.',
    en: 'Too many print jobs in progress, please retry in a moment.',
    ar: 'عدد كبير من عمليات الطباعة جارٍ، يرجى إعادة المحاولة بعد لحظة.',
  },
  'print.emptyDocument': {
    fr: 'Document à imprimer vide.',
    en: 'The document to print is empty.',
    ar: 'المستند المراد طباعته فارغ.',
  },
} as const satisfies Record<string, StageLocaleText>

export type ApiMessageCode = keyof typeof API_MESSAGES
export type ApiMessageParams = Record<string, string | number>
/** A translatable API text: catalog code + interpolation params. */
export type ApiText = { code: ApiMessageCode; params?: ApiMessageParams }

export const MANIFEST_STATUS_LABELS: Record<string, StageLocaleText> = {
  OPEN: { fr: 'Ouvert', en: 'Open', ar: 'مفتوح' },
  CLOSED: { fr: 'Fermé', en: 'Closed', ar: 'مغلق' },
  VALIDATED: { fr: 'Validé', en: 'Validated', ar: 'مُصادَق عليه' },
  IN_TRANSIT: { fr: 'En cours', en: 'In transit', ar: 'قيد النقل' },
  DONE: { fr: 'Terminé', en: 'Done', ar: 'منتهٍ' },
}

export function isApiMessageCode(code: unknown): code is ApiMessageCode {
  return typeof code === 'string' && Object.prototype.hasOwnProperty.call(API_MESSAGES, code)
}


/** Short elapsed time ("5 min", "3 h", "2 j"), rounded up to at least a minute. */
export function formatShortDuration(ms: number, locale: AppLocale): string {
  const u = DURATION_UNITS[locale]
  const min = Math.max(1, Math.round(Math.max(0, ms) / 60_000))
  if (min < 60) return `${min} ${u.min}`
  const h = Math.floor(min / 60)
  if (h < 48) return `${h} ${u.h}`
  return `${Math.floor(h / 24)} ${u.d}`
}

/**
 * Params named `orderStatus` / `manifestStatus` carry status codes and are shown as labels;
 * `<name>DurationMs` / `durationMs` (milliseconds) fill `<name>Duration` / `duration` as a short duration.
 */
export function localizeApiParams(params: ApiMessageParams | undefined, locale: AppLocale): ApiMessageParams {
  if (!params) return {}
  const out: ApiMessageParams = { ...params }
  for (const [key, value] of Object.entries(params)) {
    if (/(^d|D)urationMs$/.test(key) && typeof value === 'number') {
      out[key.slice(0, -2)] = formatShortDuration(value, locale)
    }
  }
  if (typeof params.orderStatus === 'string') out.orderStatus = STAGE_STATUS_LABELS[params.orderStatus]?.[locale] ?? params.orderStatus
  if (typeof params.manifestStatus === 'string') {
    out.manifestStatus = MANIFEST_STATUS_LABELS[params.manifestStatus]?.[locale] ?? params.manifestStatus
  }
  return out
}

export function interpolateApiMessage(template: string, params: ApiMessageParams): string {
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? ''))
}

export function formatApiText(text: ApiText, locale: AppLocale): string {
  return interpolateApiMessage(API_MESSAGES[text.code][locale], localizeApiParams(text.params, locale))
}

/** First supported language of an Accept-Language header (or `?locale=`), FR by default. */
export function pickApiLocale(raw: string | null | undefined): AppLocale {
  const first = String(raw ?? '').split(',')[0]?.trim().toLowerCase() ?? ''
  if (first.startsWith('en')) return 'en'
  if (first.startsWith('ar')) return 'ar'
  return 'fr'
}
