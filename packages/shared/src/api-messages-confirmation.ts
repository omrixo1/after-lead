/** API messages (CONFIRMATION_API_MESSAGES): `code` -> FR/EN/AR, merged into API_MESSAGES. */
export const CONFIRMATION_API_MESSAGES = {
  'confirmation.agentNotFound': {
    fr: 'Agent introuvable ou désactivé',
    en: 'Agent not found or disabled',
    ar: 'الوكيل غير موجود أو معطّل',
  },
  'confirmation.memberInactive': {
    fr: 'Membre inactif',
    en: 'Inactive member',
    ar: 'عضو غير نشط',
  },
  'confirmation.outsideHoursStart': {
    fr: 'Hors horaires d’appel — impossible de démarrer une session.',
    en: 'Outside call hours — cannot start a session.',
    ar: 'خارج ساعات الاتصال — لا يمكن بدء جلسة.',
  },
  'confirmation.outsideHoursResume': {
    fr: 'Hors horaires d’appel — impossible de reprendre une session.',
    en: 'Outside call hours — cannot resume a session.',
    ar: 'خارج ساعات الاتصال — لا يمكن استئناف جلسة.',
  },
  'confirmation.sessionPausedBeforeCall': {
    fr: 'Session en pause — reprenez avant d’appeler',
    en: 'Session paused — resume before calling',
    ar: 'الجلسة متوقفة — استأنف قبل الاتصال',
  },
  'confirmation.goOnline': {
    fr: 'Passez EN LIGNE pour recevoir des commandes',
    en: 'Go ONLINE to receive orders',
    ar: 'انتقل إلى «متصل» لاستلام الطلبات',
  },
  'confirmation.sessionPaused': {
    fr: 'Session en pause',
    en: 'Session paused',
    ar: 'الجلسة متوقفة',
  },
  'confirmation.orderTakenBy': {
    fr: 'Commande reprise par {name}',
    en: 'Order taken by {name}',
    ar: 'استلم الطلب {name}',
  },
  'confirmation.orderTakenByOther': {
    fr: 'Commande reprise par un autre agent',
    en: 'Order taken by another agent',
    ar: 'استلم الطلب وكيل آخر',
  },
  'confirmation.attemptNotFound': {
    fr: 'Tentative introuvable',
    en: 'Attempt not found',
    ar: 'المحاولة غير موجودة',
  },
  'confirmation.alreadyCancelled': {
    fr: 'Déjà annulée',
    en: 'Already cancelled',
    ar: 'ملغاة بالفعل',
  },
  'confirmation.undoWindowExpired': {
    fr: 'Délai d’annulation dépassé (3 s)',
    en: 'Cancellation window expired (3 s)',
    ar: 'انتهت مهلة الإلغاء (3 ث)',
  },
  'confirmation.cancelReasonRequired': {
    fr: 'Motif d’annulation requis',
    en: 'Cancellation reason required',
    ar: 'سبب الإلغاء مطلوب',
  },
  'confirmation.unknownOutcome': {
    fr: 'Outcome inconnu',
    en: 'Unknown outcome',
    ar: 'نتيجة غير معروفة',
  },
  'confirmation.notLockedByYou': {
    fr: 'Commande non verrouillée par vous',
    en: 'Order not locked by you',
    ar: 'الطلب غير مقفل من قبلك',
  },
  'confirmation.memberNotFound': {
    fr: 'Membre introuvable',
    en: 'Member not found',
    ar: 'العضو غير موجود',
  },
  'confirmation.alreadyStatusLeftQueue': {
    fr: 'Commande déjà en {orderStatus} — sortie de file (plus confirmable)',
    en: 'Order already {orderStatus} — left the queue (no longer confirmable)',
    ar: 'الطلب بالفعل في {orderStatus} — خرج من الطابور (لم يعد قابلًا للتأكيد)',
  },
  'confirmation.noActiveSession': {
    fr: 'Aucune session active — démarrez une session',
    en: 'No active session — start a session',
    ar: 'لا توجد جلسة نشطة — ابدأ جلسة',
  },
  'confirmation.upsellValidateDeliveredOnly': {
    fr: 'Validation : Livrée ou Encaissement reçu uniquement (jamais à la confirmation)',
    en: 'Validation: Delivered or Cash collected only (never at confirmation)',
    ar: 'التحقق: مُسلَّم أو تم التحصيل فقط (وليس عند التأكيد)',
  },
  'confirmation.managerAdjustDisabled': {
    fr: 'Ajustements manager désactivés dans Points & primes',
    en: 'Manager adjustments disabled in Points & bonuses',
    ar: 'تعديلات المدير معطّلة في النقاط والمكافآت',
  },
  'confirmation.lockNotFound': {
    fr: 'Lock introuvable',
    en: 'Lock not found',
    ar: 'القفل غير موجود',
  },
  'confirmation.alertLockStale': {
    fr: '{name} : lock > 10 min ({orderRef})',
    en: '{name}: lock > 10 min ({orderRef})',
    ar: '{name}: قفل > 10 دقائق ({orderRef})',
  },
  'confirmation.alertAgentIdle': {
    fr: '{name} en ligne sans commande alors que la file n’est pas vide',
    en: '{name} online with no order while the queue is not empty',
    ar: '{name} متصل دون طلب بينما الطابور ليس فارغًا',
  },
  'confirmation.alertSlaGrowing': {
    fr: '{count} commandes hors SLA',
    en: '{count} orders past SLA',
    ar: '{count} طلبات تجاوزت اتفاقية مستوى الخدمة',
  },
} as const
