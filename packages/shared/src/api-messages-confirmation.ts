/** API messages (CONFIRMATION_API_MESSAGES): `code` -> FR/EN/AR, merged into API_MESSAGES. */
export const CONFIRMATION_API_MESSAGES = {
  'scheduledDelivery.useRecallOutcome': {
    fr: 'Commande déjà confirmée : choisissez « OK, envoyer », « Décaler la date » ou « Annuler ».',
    en: 'Order already confirmed: choose « OK, ship it », « Change the date » or « Cancel ».',
    ar: 'الطلبية مؤكدة مسبقًا: اختر « حسنًا، أرسل » أو « تغيير التاريخ » أو « إلغاء ».',
  },
  'scheduledDelivery.invalid': {
    fr: 'Date de livraison invalide',
    en: 'Invalid delivery date',
    ar: 'تاريخ تسليم غير صالح',
  },
  'scheduledDelivery.past': {
    fr: 'La date de livraison doit être à partir de demain',
    en: 'The delivery date must be tomorrow or later',
    ar: 'يجب أن يكون تاريخ التسليم ابتداءً من الغد',
  },
  'scheduledDelivery.tooFar': {
    fr: 'Date de livraison trop lointaine (30 jours maximum)',
    en: 'Delivery date too far ahead (30 days maximum)',
    ar: 'تاريخ التسليم بعيد جدًا (30 يومًا كحد أقصى)',
  },
  'scheduledDelivery.sunday': {
    fr: 'Pas de livraison le dimanche',
    en: 'No delivery on Sundays',
    ar: 'لا توصيل يوم الأحد',
  },
  'scheduledDelivery.notScheduled': {
    fr: 'Cette commande n’est pas programmée',
    en: 'This order is not scheduled',
    ar: 'هذه الطلبية غير مبرمجة',
  },
  'scheduledDelivery.alreadyReleased': {
    fr: 'Commande déjà envoyée en préparation : la date ne peut plus changer',
    en: 'Order already sent to preparation: the date can no longer change',
    ar: 'أُرسلت الطلبية إلى التحضير: لم يعد بالإمكان تغيير التاريخ',
  },
  'scheduledDelivery.confirmedOnly': {
    fr: 'Seule une commande confirmée peut être programmée',
    en: 'Only a confirmed order can be scheduled',
    ar: 'يمكن برمجة الطلبية المؤكدة فقط',
  },
  'confirmation.agentNotFound': {
    fr: 'Agent introuvable ou désactivé',
    en: 'Agent not found or disabled',
    ar: 'الوكيل غير موجود أو معطّل',
  },
  'confirmation.noReadyParcel': {
    fr: 'Aucun colis prêt ({detail}) — confirmation bloquée',
    en: 'No ready parcel ({detail}) — confirmation blocked',
    ar: 'لا يوجد طرد جاهز ({detail}) — التأكيد محظور',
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
  'confirmation.otherNoteRequired': {
    fr: 'Note libre requise (5 caractères minimum)',
    en: 'A free-text note is required (min. 5 characters)',
    ar: 'ملاحظة حرة مطلوبة (5 أحرف على الأقل)',
  },
  'confirmation.unknownOutcome': {
    fr: 'Outcome inconnu',
    en: 'Unknown outcome',
    ar: 'نتيجة غير معروفة',
  },
  'confirmation.outcomeDisabled': {
    fr: 'Résultat désactivé',
    en: 'Outcome disabled',
    ar: 'النتيجة معطّلة',
  },
  'confirmation.skipRetired': {
    fr: 'Passer n’est plus disponible — enregistrez un résultat d’appel',
    en: 'Skip is no longer available — record a call outcome',
    ar: 'التخطي لم يعد متاحًا — سجّل نتيجة المكالمة',
  },
  'confirmation.notLockedByYou': {
    fr: 'Commande non verrouillée par vous',
    en: 'Order not locked by you',
    ar: 'الطلب غير مقفل من قبلك',
  },
  'confirmation.orderReleasedBy': {
    fr: 'Commande libérée par {name} — passez à la suivante',
    en: 'Order released by {name} — move on to the next one',
    ar: 'حرّر {name} الطلب — انتقل إلى الطلب التالي',
  },
  'confirmation.notDuplicateSibling': {
    fr: 'Cette commande n’est pas un doublon des mêmes produits dans les 48 h',
    en: 'This order is not a duplicate of the same products within 48 h',
    ar: 'هذا الطلب ليس تكرارًا لنفس المنتجات خلال 48 ساعة',
  },
  'confirmation.shopifyPackLowerReasonRequired': {
    fr: 'Indiquez la raison pour réduire les unités d’une ligne Shopify',
    en: 'Give a reason to lower units on a Shopify line',
    ar: 'اذكر سبب تخفيض وحدات سطر Shopify',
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
  'confirmation.alertDualHandled': {
    fr: '{orderRef} traitée par 2 agents en moins de 20 min ({agents})',
    en: '{orderRef} handled by 2 agents within 20 min ({agents})',
    ar: '{orderRef} عولج من وكيلين خلال أقل من 20 دقيقة ({agents})',
  },
  'confirmation.outcomeSaveFailed': {
    fr: 'Impossible d’enregistrer ce résultat — réessayez ou contactez votre responsable',
    en: 'Could not save this outcome — try again or contact your manager',
    ar: 'تعذّر حفظ هذه النتيجة — حاول مجددًا أو تواصل مع مسؤولك',
  },
  'confirmation.stockAlreadyReserved': {
    fr: 'Stock déjà réservé pour cette commande — libérez la réserve ou réessayez',
    en: 'Stock already reserved for this order — release it or try again',
    ar: 'المخزون محجوز مسبقًا لهذا الطلب — حرّره أو أعد المحاولة',
  },
  'confirmation.statusAlreadyChanged': {
    fr: 'Statut déjà changé — cette commande a quitté la file',
    en: 'Status already changed — this order left the queue',
    ar: 'تغيّرت الحالة بالفعل — خرج الطلب من الطابور',
  },
  'confirmation.stockInsufficient': {
    fr: 'Stock insuffisant pour confirmer cette commande',
    en: 'Not enough stock to confirm this order',
    ar: 'المخزون غير كافٍ لتأكيد هذا الطلب',
  },
  'confirmation.orderLockedByOther': {
    fr: 'Commande verrouillée par un autre agent',
    en: 'Order locked by another agent',
    ar: 'الطلب مقفل من قبل وكيل آخر',
  },
  'confirmation.emptyOrder': {
    fr: 'Ajoutez au moins un produit avant de confirmer la commande',
    en: 'Add at least one product before confirming the order',
    ar: 'أضف منتجًا واحدًا على الأقل قبل تأكيد الطلب',
  },
  'confirmation.orderChangedByOther': {
    fr: 'Commande modifiée — rechargée',
    en: 'Order changed — reloaded',
    ar: 'تم تعديل الطلب — أُعيد تحميله',
  },
  'confirmation.quantityLocked': {
    fr: 'La quantité se choisit via les offres du produit (pas de saisie libre).',
    en: 'Quantity is chosen from the product’s offers (no free input).',
    ar: 'تُختار الكمية من عروض المنتج (لا إدخال حر).',
  },
  'confirmation.offerLineLocked': {
    fr: 'Cette ligne est une offre boutique : elle ne peut être que retirée.',
    en: 'This line is a shop offer: it can only be removed.',
    ar: 'هذا السطر عرض من المتجر: يمكن حذفه فقط.',
  },
  'confirmation.packOnly': {
    fr: '« {product} » : {quantity} unité(s) à ce prix ne correspond à aucun pack. Choisissez un des packs du produit.',
    en: '“{product}”: {quantity} unit(s) at this price matches no pack. Pick one of the product’s packs.',
    ar: '«{product}»: {quantity} وحدة بهذا السعر لا تطابق أي حزمة. اختر إحدى حزم المنتج.',
  },
  'confirmation.lineNotFound': {
    fr: 'Ligne introuvable.',
    en: 'Line not found.',
    ar: 'السطر غير موجود.',
  },
  'offers.invalidUnits': {
    fr: 'Nombre d’unités invalide.',
    en: 'Invalid number of units.',
    ar: 'عدد الوحدات غير صالح.',
  },
  'offers.invalidDiscount': {
    fr: 'Remise invalide (0 à 100 %).',
    en: 'Invalid discount (0 to 100 %).',
    ar: 'خصم غير صالح (من 0 إلى 100٪).',
  },
  'offers.invalidPrice': {
    fr: 'Prix ou remise requis.',
    en: 'A price or a discount is required.',
    ar: 'السعر أو الخصم مطلوب.',
  },
  'offers.notAvailable': {
    fr: 'Ce produit n’a pas d’offres de quantité.',
    en: 'This product has no quantity offers.',
    ar: 'لا توجد عروض كمية لهذا المنتج.',
  },
  'offers.unknownOffer': {
    fr: 'Offre inconnue pour ce produit.',
    en: 'Unknown offer for this product.',
    ar: 'عرض غير معروف لهذا المنتج.',
  },
  'offers.variantNotFound': {
    fr: 'Produit introuvable.',
    en: 'Product not found.',
    ar: 'المنتج غير موجود.',
  },
  'leads.ownerOnly': {
    fr: 'L’import de leads est réservé au propriétaire et aux administrateurs',
    en: 'Lead import is limited to the owner and administrators',
    ar: 'استيراد العملاء المحتملين مخصص للمالك والمسؤولين',
  },
  'leads.labelRequired': {
    fr: 'Indiquez un libellé de campagne',
    en: 'Enter a campaign label',
    ar: 'أدخل اسم الحملة',
  },
  'leads.boutiqueRequired': {
    fr: 'Choisissez une boutique',
    en: 'Choose a store',
    ar: 'اختر متجرًا',
  },
  'leads.rowsRequired': {
    fr: 'Ajoutez au moins un numéro',
    en: 'Add at least one phone number',
    ar: 'أضف رقم هاتف واحدًا على الأقل',
  },
  'leads.tooMany': {
    fr: 'Maximum {max} leads par import',
    en: 'Maximum {max} leads per import',
    ar: 'الحد الأقصى {max} عميل محتمل لكل استيراد',
  },
  'leads.nothingToImport': {
    fr: 'Aucun lead valide à importer',
    en: 'No valid lead to import',
    ar: 'لا يوجد عميل محتمل صالح للاستيراد',
  },
  'leads.batchNotFound': {
    fr: 'Import introuvable',
    en: 'Import not found',
    ar: 'الاستيراد غير موجود',
  },
  'leads.cancelExpired': {
    fr: 'L’annulation n’est plus possible après 10 minutes',
    en: 'Cancel is only available for 10 minutes',
    ar: 'لم يعد الإلغاء ممكناً بعد 10 دقائق',
  },
  'leads.undoForbidden': {
    fr: 'Seul l’auteur de l’import, le propriétaire ou un administrateur peut annuler cet import',
    en: 'Only the person who ran the import, the owner, or an administrator can undo this import',
    ar: 'فقط من نفّذ الاستيراد أو المالك أو المسؤول يمكنه التراجع عن هذا الاستيراد',
  },
  'leads.restoreExpired': {
    fr: 'La restauration n’est plus possible après 7 jours',
    en: 'Restore is only available for 7 days',
    ar: 'لم تعد الاستعادة ممكنة بعد 7 أيام',
  },
  'leads.noErrorsToRetry': {
    fr: 'Aucune erreur à réessayer',
    en: 'No errors to retry',
    ar: 'لا توجد أخطاء لإعادة المحاولة',
  },
} as const
