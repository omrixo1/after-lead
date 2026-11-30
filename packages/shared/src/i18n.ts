import type { AppLocale } from './date.js'

/** Clés i18n staff (mobile + réutilisation web). */
export const MOBILE_MESSAGES = {
  fr: {
    'mobile.app.name': 'After Lead Staff',
    'mobile.auth.pin': 'Code PIN',
    'mobile.auth.pinRequired': 'Saisissez votre PIN à 4–8 chiffres',
    'mobile.offline.queued': 'Hors ligne — action en file',
    'mobile.offline.conflict': 'Conflit : {reason}',
    'mobile.scan.notFound': 'Code inconnu',
    'mobile.scan.order': 'Commande',
    'mobile.scan.lot': 'Manifeste',
    'mobile.scan.location': 'Emplacement',
    'mobile.scan.product': 'Produit',
    'mobile.forceUpdate': 'Mettez à jour l’application pour continuer',
    'mobile.tasks.empty': 'Aucune tâche',
    'mobile.push.orderAssigned': 'Nouvelle commande assignée',
    'mobile.push.callbackDue': 'Rappel client dû',
    'mobile.push.pickWave': 'Vague de picking assignée',
    'mobile.push.putaway': 'Tâches de rangement',
  },
  en: {
    'mobile.app.name': 'After Lead Staff',
    'mobile.auth.pin': 'PIN code',
    'mobile.auth.pinRequired': 'Enter your 4–8 digit PIN',
    'mobile.offline.queued': 'Offline — action queued',
    'mobile.offline.conflict': 'Conflict: {reason}',
    'mobile.scan.notFound': 'Unknown code',
    'mobile.scan.order': 'Order',
    'mobile.scan.lot': 'Manifest',
    'mobile.scan.location': 'Location',
    'mobile.scan.product': 'Product',
    'mobile.forceUpdate': 'Please update the app to continue',
    'mobile.tasks.empty': 'No tasks',
    'mobile.push.orderAssigned': 'New order assigned',
    'mobile.push.callbackDue': 'Customer callback due',
    'mobile.push.pickWave': 'Pick wave assigned',
    'mobile.push.putaway': 'Putaway tasks',
  },
  ar: {
    'mobile.app.name': 'After Lead للموظفين',
    'mobile.auth.pin': 'رمز PIN',
    'mobile.auth.pinRequired': 'أدخل رمز PIN من 4 إلى 8 أرقام',
    'mobile.offline.queued': 'غير متصل — الإجراء في الانتظار',
    'mobile.offline.conflict': 'تعارض: {reason}',
    'mobile.scan.notFound': 'رمز غير معروف',
    'mobile.scan.order': 'طلب',
    'mobile.scan.lot': 'مانيفست',
    'mobile.scan.location': 'موقع',
    'mobile.scan.product': 'منتج',
    'mobile.forceUpdate': 'حدّث التطبيق للمتابعة',
    'mobile.tasks.empty': 'لا مهام',
    'mobile.push.orderAssigned': 'طلب جديد مُسند',
    'mobile.push.callbackDue': 'موعد إعادة اتصال',
    'mobile.push.pickWave': 'موجة تجهيز مُسندة',
    'mobile.push.putaway': 'مهام ترتيب',
  },
} as const

export type MobileMessageKey = keyof (typeof MOBILE_MESSAGES)['fr']

export function tMobile(
  locale: AppLocale,
  key: MobileMessageKey,
  vars?: Record<string, string | number>,
): string {
  const dict = MOBILE_MESSAGES[locale] ?? MOBILE_MESSAGES.fr
  let s: string = dict[key] ?? MOBILE_MESSAGES.fr[key] ?? key
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      s = s.replaceAll(`{${k}}`, String(v))
    }
  }
  return s
}
