import type { AppLocale } from './date.js'

/**
 * System reasons stored on stock movements (`InventoryMovement.reason`) and order history
 * (`OrderStatusHistory.reason`). New rows store `reasonCode` + `reasonParams` next to the FR text;
 * older rows only have the FR text, matched back to a code at display time (`matchStoredReason`).
 * Each FR value must stay identical to the text already stored in the database.
 */
export const STORED_REASONS = {
  // --- stock movements ---
  inventory: { fr: 'Inventaire', en: 'Stock count', ar: 'جرد' },
  breakage: { fr: 'Casse', en: 'Breakage', ar: 'كسر' },
  loss: { fr: 'Perte', en: 'Loss', ar: 'فقدان' },
  correction: { fr: 'Correction', en: 'Correction', ar: 'تصحيح' },
  manualCorrection: { fr: 'Correction manuelle', en: 'Manual correction', ar: 'تصحيح يدوي' },
  release: { fr: 'Remettre en vente', en: 'Released for sale', ar: 'إعادة إلى البيع' },
  markDamaged: { fr: 'Marquer endommagé', en: 'Marked as damaged', ar: 'تمييز كتالف' },
  scrap: { fr: 'Mettre au rebut', en: 'Scrapped', ar: 'إتلاف' },
  adjust: { fr: 'Ajustement', en: 'Adjustment', ar: 'تعديل' },
  receive: { fr: 'Réception', en: 'Receipt', ar: 'استلام' },
  internalRelease: { fr: 'Sortie interne · {reason}', en: 'Internal release · {reason}', ar: 'إخراج داخلي · {reason}' },
  internalReleaseReserve: { fr: 'Sortie interne · {reason}', en: 'Internal release · {reason}', ar: 'إخراج داخلي · {reason}' },
  internalReturn: { fr: 'Retour sortie interne · {reason}', en: 'Internal release return · {reason}', ar: 'إرجاع إخراج داخلي · {reason}' },
  posSale: { fr: 'Vente POS', en: 'POS sale', ar: 'بيع عبر نقطة البيع' },
  posCancel: { fr: 'Annuler la vente POS', en: 'POS sale cancelled', ar: 'إلغاء بيع نقطة البيع' },
  fifoPick: { fr: 'Préparation FIFO', en: 'FIFO picking', ar: 'تحضير FIFO' },
  shortPickReturn: {
    fr: 'Short pick — retour stock',
    en: 'Short pick — returned to stock',
    ar: 'نقص في الالتقاط — إرجاع إلى المخزون',
  },
  shortPick: { fr: 'Short pick : {reason}', en: 'Short pick: {reason}', ar: 'نقص في الالتقاط: {reason}' },
  binShortage: { fr: 'Rupture emplacement', en: 'Location out of stock', ar: 'نفاد المخزون في الموقع' },
  productCreated: { fr: 'Création produit', en: 'Product created', ar: 'إنشاء منتج' },
  catalogImport: { fr: 'Import catalogue', en: 'Catalog import', ar: 'استيراد الكتالوج' },
  channelImport: { fr: 'Import canal', en: 'Channel import', ar: 'استيراد من القناة' },
  csvImport: { fr: 'Import CSV', en: 'CSV import', ar: 'استيراد CSV' },
  ledgerReconcile: { fr: 'Réconciliation ledger', en: 'Ledger reconciliation', ar: 'تسوية السجل' },
  bucketMove: { fr: 'Déplacement entre compartiments', en: 'Move between buckets', ar: 'نقل بين الأقسام' },
  transferTo: { fr: 'Transfert vers {location}', en: 'Transfer to {location}', ar: 'تحويل إلى {location}' },
  transferFrom: { fr: 'Transfert depuis {location}', en: 'Transfer from {location}', ar: 'تحويل من {location}' },
  shopShipped: { fr: 'Expédiée (mode Boutique)', en: 'Shipped (Shop mode)', ar: 'تم الشحن (وضع المتجر)' },
  releaseCancel: { fr: 'Libération réservation · annulation', en: 'Reservation released · cancellation', ar: 'تحرير الحجز · إلغاء' },
  releaseModeChange: { fr: 'Libération réservation · changement de mode', en: 'Reservation released · mode change', ar: 'تحرير الحجز · تغيير الوضع' },
  releaseEdit: { fr: 'Libération réservation · modification', en: 'Reservation released · edit', ar: 'تحرير الحجز · تعديل' },
  customRule: { fr: 'Règle de stock personnalisée', en: 'Custom stock rule', ar: 'قاعدة مخزون مخصصة' },
  shopSwitch: { fr: 'Bascule Boutique · {name}', en: 'Switch to Shop mode · {name}', ar: 'التحويل إلى وضع المتجر · {name}' },
  shopInventorySync: { fr: 'Sync inventaire boutique', en: 'Shop inventory sync', ar: 'مزامنة مخزون المتجر' },
  shipperSync: { fr: 'Sync Shipper', en: 'Shipper sync', ar: 'مزامنة Shipper' },
  poReceipt: { fr: 'Réception BC {number}', en: 'PO {number} received', ar: 'استلام أمر الشراء {number}' },
  poInspection: {
    fr: 'Inspection à réception BC {number}',
    en: 'Inspection on receipt, PO {number}',
    ar: 'فحص عند استلام أمر الشراء {number}',
  },
  poDamagedReceipt: {
    fr: 'Réception endommagée BC {number}',
    en: 'Damaged receipt, PO {number}',
    ar: 'استلام تالف لأمر الشراء {number}',
  },
  poDamagedOnReceipt: {
    fr: 'Endommagé à réception BC {number}',
    en: 'Damaged on receipt, PO {number}',
    ar: 'تالف عند استلام أمر الشراء {number}',
  },
  poSent: { fr: 'BC {number} envoyé', en: 'PO {number} sent', ar: 'تم إرسال أمر الشراء {number}' },
  poCancelled: { fr: 'BC {number} annulé', en: 'PO {number} cancelled', ar: 'تم إلغاء أمر الشراء {number}' },
  poClosed: { fr: 'BC {number} clôturé', en: 'PO {number} closed', ar: 'تم إغلاق أمر الشراء {number}' },

  // --- order history ---
  manualCreation: { fr: 'Création manuelle', en: 'Created manually', ar: 'إنشاء يدوي' },
  sendToPacking: { fr: 'Transmettre à l’entrepôt', en: 'Released to warehouse', ar: 'إرسال إلى المستودع' },
  wmsPickStart: {
    fr: 'Début de préparation entrepôt',
    en: 'Warehouse picking started',
    ar: 'بدء تحضير المستودع',
  },
  reReserveAfterEdit: {
    fr: 'Re-réservation après modification des lignes',
    en: 'Re-reserved after line edit',
    ar: 'إعادة الحجز بعد تعديل البنود',
  },
  repairPackingNoReservation: {
    fr: 'Réparation: packing sans réservation — stock insuffisant',
    en: 'Repair: packing without reservation — not enough stock',
    ar: 'إصلاح: تحضير دون حجز — المخزون غير كافٍ',
  },
  intigoLabelFromList: {
    fr: 'Étiquette Intigo : imprimez-la depuis la liste des commandes',
    en: 'Intigo label: print it from the orders list',
    ar: 'ملصق Intigo: اطبعه من قائمة الطلبات',
  },
  returnReceiptScan: { fr: 'Scan réception retour', en: 'Return receipt scan', ar: 'مسح استلام الإرجاع' },
  markPacked: { fr: 'Marquer emballée', en: 'Marked as packed', ar: 'تمييز كمغلّف' },
  packVerified: { fr: 'Colisage validé', en: 'Packing verified', ar: 'تم التحقق من التغليف' },
  unblockTemplateLinked: {
    fr: 'Format de colis « {name} » lié au produit pour les prochaines commandes',
    en: 'Pack format “{name}” linked to the product for future orders',
    ar: 'رُبطت صيغة الطرد «{name}» بالمنتج للطلبات القادمة',
  },
  unblockShelfRelease: {
    fr: 'Préparer sans colis prêt : {reason}',
    en: 'Prepare without a ready parcel: {reason}',
    ar: 'التحضير دون طرد جاهز: {reason}',
  },
  unblockCarrierRetry: {
    fr: 'Renvoyer au transporteur',
    en: 'Resend to the carrier',
    ar: 'إعادة الإرسال إلى الناقل',
  },
  unblockParcelReserve: {
    fr: 'Réservation colis après déblocage',
    en: 'Parcel reserved after unblock',
    ar: 'حجز الطرد بعد إلغاء التعليق',
  },

  // --- dotations préparateurs + colis prêts ---
  handoutOut: { fr: 'Dotation — {worker}', en: 'Handout — {worker}', ar: 'عهدة — {worker}' },
  handoutReturn: { fr: 'Retour dotation — {worker}', en: 'Handout return — {worker}', ar: 'إرجاع العهدة — {worker}' },
  handoutDamaged: {
    fr: 'Retour dotation endommagé — {worker}',
    en: 'Damaged handout return — {worker}',
    ar: 'إرجاع عهدة تالفة — {worker}',
  },
  handoutLoss: { fr: 'Perte dotation — {worker}', en: 'Handout loss — {worker}', ar: 'فقدان العهدة — {worker}' },
  prepackDeclare: {
    fr: 'Colis prêts {code} × {parcels} — {worker}',
    en: 'Pre-packed parcels {code} × {parcels} — {worker}',
    ar: 'طرود جاهزة {code} × {parcels} — {worker}',
  },
  prepackUse: { fr: 'Colis prêt {code} utilisé', en: 'Pre-packed parcel {code} used', ar: 'استُخدم الطرد الجاهز {code}' },
  quantityOfferMerge: {
    fr: 'Offre de quantité : stock fusionné ({detail})',
    en: 'Quantity offer: stock merged ({detail})',
    ar: 'عرض كمية: تم دمج المخزون ({detail})',
  },
  prepackUnpack: {
    fr: 'Colis prêts {code} défaits × {parcels}',
    en: 'Pre-packed parcels {code} unpacked × {parcels}',
    ar: 'فُكّت الطرود الجاهزة {code} × {parcels}',
  },
  wmsOffConsolidate: {
    fr: 'Emplacements désactivés : stock regroupé en Stock général',
    en: 'Locations turned off: stock consolidated into General stock',
    ar: 'تعطيل المواقع: دمج المخزون في المخزون العام',
  },
  prepackReturnIntact: {
    fr: 'Retour colis intact {code} × {parcels}',
    en: 'Intact parcel return {code} × {parcels}',
    ar: 'إرجاع طرد سليم {code} × {parcels}',
  },
  prepackRestoreStaged: {
    fr: 'Colis prêt {code} × {parcels} remis en Colis prêts (étiquette à retirer)',
    en: 'Pre-packed parcel {code} × {parcels} put back in Ready bags (label to remove)',
    ar: 'أُعيد الطرد الجاهز {code} × {parcels} إلى الطرود الجاهزة (ملصق يجب إزالته)',
  },
  prepackRestoreLoose: {
    fr: 'Colis prêt {code} défait au retour, unités remises en rayon',
    en: 'Pre-packed parcel {code} opened on return, units back on the shelf',
    ar: 'فُكّ الطرد الجاهز {code} عند الإرجاع وأُعيدت الوحدات إلى الرف',
  },
  stockCount: {
    fr: 'Inventaire {location} : {before} → {after}',
    en: 'Stock count {location}: {before} → {after}',
    ar: 'جرد {location}: {before} ← {after}',
  },
  stockCountBreakage: {
    fr: 'Comptage (casse) {location} : {before} → {after}',
    en: 'Count (breakage) {location}: {before} → {after}',
    ar: 'جرد (كسر) {location}: {before} ← {after}',
  },
  stockCountLoss: {
    fr: 'Comptage (perte) {location} : {before} → {after}',
    en: 'Count (loss) {location}: {before} → {after}',
    ar: 'جرد (فقدان) {location}: {before} ← {after}',
  },
  stockCountCorrection: {
    fr: 'Comptage (correction) {location} : {before} → {after}',
    en: 'Count (correction) {location}: {before} → {after}',
    ar: 'جرد (تصحيح) {location}: {before} ← {after}',
  },
  cancelShipment: { fr: 'Annuler l’envoi', en: 'Shipment cancelled', ar: 'إلغاء الإرسال' },
  manifest: { fr: 'Manifeste {code}', en: 'Manifest {code}', ar: 'المانيفست {code}' },
  manifestPickupValidated: {
    fr: 'Manifeste {code} — enlèvement validé',
    en: 'Manifest {code} — pickup validated',
    ar: 'المانيفست {code} — تم تأكيد الاستلام',
  },
  outForDelivery: { fr: 'En tournée', en: 'Out for delivery', ar: 'في جولة التوصيل' },
  delivered: { fr: 'Livré', en: 'Delivered', ar: 'تم التسليم' },
  deliveryFailed: { fr: 'Échec livraison', en: 'Delivery failed', ar: 'فشل التوصيل' },
  deliveryFailedReason: {
    fr: 'Échec livraison : {reason}',
    en: 'Delivery failed: {reason}',
    ar: 'فشل التوصيل: {reason}',
  },
  postponed: { fr: 'Reporté', en: 'Postponed', ar: 'مؤجَّل' },
  sendToShipper: { fr: 'Envoyer à Shipper', en: 'Sent to Shipper', ar: 'إرسال إلى Shipper' },
  cancelAtShipper: { fr: 'Annuler chez Shipper', en: 'Cancelled at Shipper', ar: 'إلغاء لدى Shipper' },
  shipperStatus: { fr: 'Shipper {status}', en: 'Shipper {status}', ar: 'Shipper {status}' },
  confirmedByShipper: {
    fr: 'Confirmée par Shipper',
    en: 'Confirmed by Shipper',
    ar: 'مؤكدة بواسطة Shipper',
  },
  cancelledByShipper: {
    fr: 'Annulée par Shipper',
    en: 'Cancelled by Shipper',
    ar: 'ملغاة بواسطة Shipper',
  },
  unreachableByShipper: {
    fr: 'Injoignable (Shipper)',
    en: 'Unreachable (Shipper)',
    ar: 'تعذر الاتصال (Shipper)',
  },
  recallByShipper: {
    fr: 'Rappel demandé par Shipper',
    en: 'Callback requested by Shipper',
    ar: 'طلب معاودة اتصال من Shipper',
  },
  sendToShipperDelivery: {
    fr: 'Colis créé chez Shipper (livraison seule)',
    en: 'Parcel created at Shipper (delivery only)',
    ar: 'تم إنشاء الطرد لدى Shipper (توصيل فقط)',
  },
  sendToShipperConfirm: {
    fr: 'Envoyée à Shipper pour confirmation',
    en: 'Sent to Shipper for confirmation',
    ar: 'أُرسلت إلى Shipper للتأكيد',
  },
  workflowStage: { fr: 'Étape : {name}', en: 'Stage: {name}', ar: 'المرحلة: {name}' },
  exchangeOf: { fr: 'Échange de {id}', en: 'Exchange of {id}', ar: 'استبدال {id}' },
  lot: { fr: 'Manifeste {ref}', en: 'Manifest {ref}', ar: 'المانيفست {ref}' },
  lotNoScan: { fr: 'Manifeste {ref} (sans scan)', en: 'Manifest {ref} (no scan)', ar: 'المانيفست {ref} (دون مسح)' },
  lotHandedOver: { fr: 'Manifeste {ref} remis', en: 'Manifest {ref} handed over', ar: 'تم تسليم المانيفست {ref}' },
  intigoStatus: { fr: 'Intigo {code}', en: 'Intigo {code}', ar: 'Intigo {code}' },
  intigoStatusLabel: { fr: 'Intigo {code} — {label}', en: 'Intigo {code} — {label}', ar: 'Intigo {code} — {label}' },
  callOutcome: { fr: 'Appel: {outcome}', en: 'Call: {outcome}', ar: 'مكالمة: {outcome}' },
  noContactAppliedSamePhone: {
    fr: '{outcome} — appliqué aux commandes du même numéro',
    en: '{outcome} — applied to orders with the same number',
    ar: '{outcome} — طُبّق على طلبات نفس الرقم',
  },
  packChanged: {
    fr: 'Pack changé : {from} → {to} unités ({before} → {after} {currency}) · {product}',
    en: 'Pack changed: {from} → {to} units ({before} → {after} {currency}) · {product}',
    ar: 'تغيير الحزمة: {from} → {to} وحدات ({before} → {after} {currency}) · {product}',
  },
  packChangedOne: {
    fr: 'Pack changé : {from} → 1 unité ({before} → {after} {currency}) · {product}',
    en: 'Pack changed: {from} → 1 unit ({before} → {after} {currency}) · {product}',
    ar: 'تغيير الحزمة: {from} → وحدة واحدة ({before} → {after} {currency}) · {product}',
  },
  /** Shopify / channel import: agent lowered units and typed why (journal stores the note). */
  packLoweredShopify: {
    fr: 'Pack Shopify réduit : {from} → {to} unités ({before} → {after} {currency}) · {product} — {note}',
    en: 'Shopify pack lowered: {from} → {to} units ({before} → {after} {currency}) · {product} — {note}',
    ar: 'تخفيض حزمة Shopify: {from} → {to} وحدات ({before} → {after} {currency}) · {product} — {note}',
  },
  packLoweredShopifyOne: {
    fr: 'Pack Shopify réduit : {from} → 1 unité ({before} → {after} {currency}) · {product} — {note}',
    en: 'Shopify pack lowered: {from} → 1 unit ({before} → {after} {currency}) · {product} — {note}',
    ar: 'تخفيض حزمة Shopify: {from} → وحدة واحدة ({before} → {after} {currency}) · {product} — {note}',
  },
  shippingFeeChanged: {
    fr: 'Frais de livraison {from} → {to} {currency}',
    en: 'Delivery fee {from} → {to} {currency}',
    ar: 'رسوم التوصيل {from} → {to} {currency}',
  },
  shippingFeeChangedNote: {
    fr: 'Frais de livraison {from} → {to} {currency} · {note}',
    en: 'Delivery fee {from} → {to} {currency} · {note}',
    ar: 'رسوم التوصيل {from} → {to} {currency} · {note}',
  },

  // --- order sync errors (Order.shipmentLastError) ---
  credentialsReconnect: {
    fr: 'Connexion boutique à reconnecter : identifiants illisibles',
    en: 'Shop connection must be reconnected: credentials unreadable',
    ar: 'يجب إعادة ربط المتجر: بيانات الاعتماد غير مقروءة',
  },
} as const satisfies Record<string, Record<AppLocale, string>>

export type StoredReasonCode = keyof typeof STORED_REASONS
export type StoredReasonParams = Record<string, string | number>
export type StoredReasonFields = { reason: string; reasonCode: StoredReasonCode; reasonParams?: StoredReasonParams }

/** Machine values written by older code paths, mapped to a code (groups fill `vars` in order). */
const STORED_REASON_ALIASES: ReadonlyArray<{ re: RegExp; code: StoredReasonCode; vars?: string[] }> = [
  { re: /^import_csv$/i, code: 'csvImport' },
  { re: /^transfer→(.+)$/u, code: 'transferTo', vars: ['location'] },
  { re: /^transfer←(.+)$/u, code: 'transferFrom', vars: ['location'] },
  // Texts stored before « lot » / « bordereau » became « manifeste » (rows without a code keep these).
  { re: /^Lot (.+) \(sans scan\)$/iu, code: 'lotNoScan', vars: ['ref'] },
  { re: /^Lot (.+) remis$/iu, code: 'lotHandedOver', vars: ['ref'] },
  { re: /^Lot (.+) \(no scan\)$/iu, code: 'lotNoScan', vars: ['ref'] },
  { re: /^Lot (.+) handed over$/iu, code: 'lotHandedOver', vars: ['ref'] },
  { re: /^الدفعة (.+) \(دون مسح\)$/u, code: 'lotNoScan', vars: ['ref'] },
  { re: /^تم تسليم الدفعة (.+)$/u, code: 'lotHandedOver', vars: ['ref'] },
  { re: /^(?:Lot|الدفعة) (.+)$/iu, code: 'lot', vars: ['ref'] },
  { re: /^Bordereau Intigo : imprimez-le depuis la liste des commandes$/iu, code: 'intigoLabelFromList' },
  // Raw Node AES-GCM failure stored before the error was mapped.
  { re: /^Unsupported state or unable to authenticate data$/i, code: 'credentialsReconnect' },
]

export function isStoredReasonCode(code: unknown): code is StoredReasonCode {
  return typeof code === 'string' && Object.prototype.hasOwnProperty.call(STORED_REASONS, code)
}

function interpolate(template: string, params: StoredReasonParams | undefined): string {
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? ''))
}

/** Text to store (FR, as before) together with its code. */
export function storedReason(code: StoredReasonCode, params?: StoredReasonParams): StoredReasonFields {
  return {
    reason: interpolate(STORED_REASONS[code].fr, params),
    reasonCode: code,
    ...(params ? { reasonParams: params } : {}),
  }
}

type Matcher = { code: StoredReasonCode; re: RegExp; vars: string[]; weight: number }
let matchers: Matcher[] | null = null

function buildMatchers(): Matcher[] {
  const out: Matcher[] = []
  for (const code of Object.keys(STORED_REASONS) as StoredReasonCode[]) {
    for (const locale of ['fr', 'en', 'ar'] as const) {
      const vars: string[] = []
      let literal = 0
      const source = STORED_REASONS[code][locale]
        .split(/(\{\w+\})/)
        .map((part) => {
          const v = /^\{(\w+)\}$/.exec(part)
          if (!v) {
            literal += part.length
            return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          }
          vars.push(v[1]!)
          return '(.+)'
        })
        .join('')
      out.push({ code, re: new RegExp(`^${source}$`, 'iu'), vars, weight: literal })
    }
  }
  // Most specific templates first ("Lot {ref} (sans scan)" before "Lot {ref}").
  out.sort((a, b) => b.weight - a.weight)
  for (const alias of STORED_REASON_ALIASES) {
    out.push({ code: alias.code, re: alias.re, vars: alias.vars ?? [], weight: 0 })
  }
  return out
}

/** Code + params of a stored system reason (any locale); null for free text. */
export function matchStoredReason(
  text: string | null | undefined,
): { code: StoredReasonCode; params?: StoredReasonParams } | null {
  const raw = (text ?? '').trim()
  if (!raw) return null
  matchers ??= buildMatchers()
  for (const m of matchers) {
    const hit = m.re.exec(raw)
    if (!hit) continue
    if (!m.vars.length) return { code: m.code }
    return { code: m.code, params: Object.fromEntries(m.vars.map((v, i) => [v, hit[i + 1] ?? ''])) }
  }
  return null
}

/** `reasonCode` / `reasonParams` to store next to a reason text (empty for free text). */
export function storedReasonCodeFields(
  text: string | null | undefined,
): { reasonCode?: StoredReasonCode; reasonParams?: StoredReasonParams } {
  const hit = matchStoredReason(text)
  if (!hit) return {}
  return { reasonCode: hit.code, ...(hit.params ? { reasonParams: hit.params } : {}) }
}

/** Display text of a stored reason in `locale`: its code if any, else the legacy text matched, else as stored. */
export function formatStoredReason(
  row: { reason?: string | null; reasonCode?: string | null; reasonParams?: unknown },
  locale: AppLocale,
): string {
  const hit = isStoredReasonCode(row.reasonCode)
    ? { code: row.reasonCode, params: (row.reasonParams as StoredReasonParams | null) ?? undefined }
    : matchStoredReason(row.reason)
  if (!hit) return (row.reason ?? '').trim()
  const params = hit.params
    ? Object.fromEntries(
        Object.entries(hit.params).map(([k, v]) => [
          k,
          k === 'reason' ? formatStoredReason({ reason: String(v) }, locale) : v,
        ]),
      )
    : undefined
  return interpolate(STORED_REASONS[hit.code][locale], params)
}
