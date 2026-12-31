/** API messages (SHIPPING_API_MESSAGES): `code` -> FR/EN/AR, merged into API_MESSAGES. */
export const SHIPPING_API_MESSAGES = {
  'shipping.adminOnly': {
    fr: 'Réservé aux administrateurs',
    en: 'Administrators only',
    ar: 'مخصص للمسؤولين',
  },
  'shipping.carrierAccountNotFound': {
    fr: 'Compte livreur introuvable',
    en: 'Courier account not found',
    ar: 'حساب الموصّل غير موجود',
  },
  'shipping.invalidCutoff': {
    fr: 'Format cutoff invalide (HH:mm)',
    en: 'Invalid cutoff format (HH:mm)',
    ar: 'صيغة وقت الإغلاق غير صالحة (HH:mm)',
  },
  'shipping.decimals2or3': {
    fr: 'Décimales : 2 ou 3',
    en: 'Decimals: 2 or 3',
    ar: 'الكسور العشرية: 2 أو 3',
  },
  'shipping.invalidCostVariance': {
    fr: 'Seuil d’écart de coût invalide',
    en: 'Invalid cost variance threshold',
    ar: 'عتبة فرق التكلفة غير صالحة',
  },
  'shipping.scheduledLeadDaysRange': {
    fr: 'Délai de préparation des commandes programmées : entre 0 et 7 jours',
    en: 'Scheduled orders preparation lead time: between 0 and 7 days',
    ar: 'مهلة تحضير الطلبيات المبرمجة: بين 0 و 7 أيام',
  },
  'shipping.lotCapacityRange': {
    fr: 'Capacité manifeste invalide (1–500)',
    en: 'Invalid manifest capacity (1–500)',
    ar: 'سعة المانيفست غير صالحة (1–500)',
  },
  'shipping.invalidPrintMode': {
    fr: 'Mode d’impression invalide',
    en: 'Invalid print mode',
    ar: 'وضع الطباعة غير صالح',
  },
  'shipping.unknownAction': {
    fr: 'Action inconnue: {action}',
    en: 'Unknown action: {action}',
    ar: 'إجراء غير معروف: {action}',
  },
  'shipping.cancelOnlyPackingOrReady': {
    fr: 'Annulation possible depuis En préparation ou Prêt à expédier uniquement',
    en: 'Cancellation only possible from Packing or Ready to ship',
    ar: 'الإلغاء متاح فقط من «قيد التحضير» أو «جاهز للشحن»',
  },
  'shipping.alreadyOnValidatedManifest': {
    fr: 'Déjà sur un manifeste validé',
    en: 'Already on a validated manifest',
    ar: 'موجود بالفعل على مانيفست مُصادَق عليه',
  },
  'shipping.noOrder': {
    fr: 'Aucune commande',
    en: 'No order',
    ar: 'لا يوجد طلب',
  },
  'shipping.printNeedsCarrier': {
    fr: 'Aucun livreur actif — configurez un livreur',
    en: 'No active courier — set up a courier',
    ar: 'لا يوجد موصّل نشط — أعدّ موصّلًا',
  },
  'shipping.useDeactivate': {
    fr: 'Utilisez « Désactiver » pour retirer ce livreur.',
    en: 'Use Deactivate to turn this courier off.',
    ar: 'استخدم «إيقاف» لإزالة هذا الموصّل.',
  },
  'shipping.carrierReplacementRequired': {
    fr: 'Ce livreur est le défaut ou sert dans une règle : choisissez qui le remplace, ou « aucun ».',
    en: 'This courier is the default or used by a rule: choose a replacement, or “none”.',
    ar: 'هذا الموصّل افتراضي أو مستخدم في قاعدة: اختر من يحل محله، أو «لا أحد».',
  },
  'shipping.printPrecreateFailed': {
    fr: '{carrier} a refusé le colis {ref} : {reason}. Corrigez la commande ou changez de livreur.',
    en: '{carrier} refused parcel {ref}: {reason}. Fix the order or change the courier.',
    ar: 'رفضت {carrier} الطرد {ref}: {reason}. صحّح الطلب أو غيّر الموصّل.',
  },
  'shipping.defaultCarrierRequired': {
    fr: 'Le livreur par défaut est obligatoire : choisissez-en un autre au lieu de le retirer.',
    en: 'A default courier is required: pick another one instead of removing it.',
    ar: 'الموصّل الافتراضي إجباري: اختر موصّلًا آخر بدل إزالته.',
  },
  'shipping.carrierInvalid': {
    fr: 'Ce livreur n’est pas disponible',
    en: 'This courier is not available',
    ar: 'هذا الموصّل غير متاح',
  },
  'shipping.printIntigoSeparately': {
    fr: 'Imprimez les étiquettes Intigo séparément des autres livreurs',
    en: 'Print Intigo labels separately from other couriers',
    ar: 'اطبع ملصقات Intigo منفصلة عن شركات النقل الأخرى',
  },
  'shipping.qrBarcodeFailed': {
    fr: 'Impossible de générer le QR ou le code-barres de cette étiquette. Réessayez.',
    en: 'Could not generate the QR or barcode for this label. Please retry.',
    ar: 'تعذّر إنشاء رمز QR أو الباركود لهذا الملصق. أعد المحاولة.',
  },
  'shipping.noSyncedOrder': {
    fr: 'Aucune commande synchronisée',
    en: 'No synced order',
    ar: 'لا يوجد طلب متزامن',
  },
  'shipping.noLabelPdf': {
    fr: 'Aucune étiquette PDF disponible',
    en: 'No label PDF available',
    ar: 'لا يتوفر ملف PDF للملصق',
  },
  'shipping.nothingToPrint': {
    fr: 'Rien à imprimer',
    en: 'Nothing to print',
    ar: 'لا شيء للطباعة',
  },
  'shipping.manifestOnlyViaScan': {
    fr: 'Les manifestes sont créés uniquement par l’envoi depuis « Scanner les colis ».',
    en: 'Manifests are only created by sending from “Scan parcels”.',
    ar: 'تُنشأ المانيفستات فقط عند الإرسال من «مسح الطرود».',
  },
  'shipping.unknownCarrier': {
    fr: 'Livreur inconnu: {carrierKey}',
    en: 'Unknown courier: {carrierKey}',
    ar: 'موصّل غير معروف: {carrierKey}',
  },
  'shipping.accountNotFound': {
    fr: 'Compte introuvable',
    en: 'Account not found',
    ar: 'الحساب غير موجود',
  },
  'shipping.internalDeliveryUnavailable': {
    fr: 'Livraison interne indisponible',
    en: 'Internal delivery unavailable',
    ar: 'التوصيل الداخلي غير متاح',
  },
  'shipping.invalidBaseDeliveryFee': {
    fr: 'Frais de livraison de base invalide',
    en: 'Invalid base delivery fee',
    ar: 'رسوم التوصيل الأساسية غير صالحة',
  },
  'shipping.invalidRetryFee': {
    fr: 'Frais de relance invalide',
    en: 'Invalid retry fee',
    ar: 'رسوم إعادة المحاولة غير صالحة',
  },
  'shipping.invalidReturnFee': {
    fr: 'Frais de retour invalide',
    en: 'Invalid return fee',
    ar: 'رسوم الإرجاع غير صالحة',
  },
  'shipping.tariffScopeRequired': {
    fr: 'Scope tarifaire requis',
    en: 'Tariff scope required',
    ar: 'نطاق التسعير مطلوب',
  },
  'shipping.tariffVersionNotFound': {
    fr: 'Version tarifaire introuvable',
    en: 'Tariff version not found',
    ar: 'نسخة التسعير غير موجودة',
  },
  'shipping.manifestNotFound': {
    fr: 'Manifeste introuvable',
    en: 'Manifest not found',
    ar: 'المانيفست غير موجود',
  },
  'shipping.manifestLocked': {
    fr: 'Manifeste verrouillé',
    en: 'Manifest locked',
    ar: 'المانيفست مقفل',
  },
  'shipping.orderCancelled': {
    fr: 'Commande annulée',
    en: 'Order cancelled',
    ar: 'الطلب ملغى',
  },
  'shipping.statusExpectedReady': {
    fr: 'Statut {orderStatus} — attendu READY_TO_SHIP',
    en: 'Status {orderStatus} — expected READY_TO_SHIP',
    ar: 'الحالة {orderStatus} — المتوقع READY_TO_SHIP',
  },
  'shipping.orderNotSynced': {
    fr: 'Commande non synchronisée avec le livreur',
    en: 'Order not synced with the courier',
    ar: 'الطلب غير متزامن مع الموصّل',
  },
  'shipping.warehouseMismatchManifest': {
    fr: 'Entrepôt différent du manifeste',
    en: 'Warehouse differs from the manifest',
    ar: 'المستودع يختلف عن المانيفست',
  },
  'shipping.carrierMismatchManifest': {
    fr: 'Livreur différent du manifeste',
    en: 'Courier differs from the manifest',
    ar: 'الموصّل يختلف عن المانيفست',
  },
  'shipping.alreadyViaLot': {
    fr: 'Déjà inclus via {ref}',
    en: 'Already included via {ref}',
    ar: 'مدرج بالفعل عبر {ref}',
  },
  'shipping.alreadyOnManifest': {
    fr: 'Déjà sur ce manifeste',
    en: 'Already on this manifest',
    ar: 'موجود بالفعل على هذا المانيفست',
  },
  'shipping.lotNotFound': {
    fr: 'Manifeste introuvable',
    en: 'Manifest not found',
    ar: 'المانيفست غير موجود',
  },
  'shipping.lotEmpty': {
    fr: 'Manifeste vide',
    en: 'Empty manifest',
    ar: 'مانيفست فارغ',
  },
  'shipping.carrierMismatchNamed': {
    fr: 'Livreur différent du manifeste ({name})',
    en: 'Courier differs from the manifest ({name})',
    ar: 'الموصّل يختلف عن المانيفست ({name})',
  },
  'shipping.manifestAlreadyValidated': {
    fr: 'Manifeste déjà validé',
    en: 'Manifest already validated',
    ar: 'المانيفست مُصادَق عليه بالفعل',
  },
  'shipping.manifestEmpty': {
    fr: 'Manifeste vide',
    en: 'Empty manifest',
    ar: 'مانيفست فارغ',
  },
  'shipping.contentCheckRequired': {
    fr: 'Vérification du contenu obligatoire : {refs}',
    en: 'Content check required: {refs}',
    ar: 'التحقق من المحتوى إلزامي: {refs}',
  },
  'shipping.lotNoScanAdminOnly': {
    fr: 'Mise en manifeste sans scan réservée aux administrateurs (ou activez le réglage pour les agents)',
    en: 'Adding to a manifest without scanning is reserved for administrators (or enable the setting for agents)',
    ar: 'إضافة مانيفست دون مسح مخصصة للمسؤولين (أو فعّل الإعداد للوكلاء)',
  },
  'shipping.lotCapacityInvalid': {
    fr: 'Capacité manifeste invalide (1–500, ou illimité)',
    en: 'Invalid manifest capacity (1–500, or unlimited)',
    ar: 'سعة المانيفست غير صالحة (1–500، أو غير محدودة)',
  },
  'shipping.lotsDisabled': {
    fr: 'Les manifestes sont désactivés (Réglages → Livraison → Manifestes).',
    en: 'Manifests are disabled (Settings → Shipping → Manifests).',
    ar: 'المانيفستات معطلة (الإعدادات ← الشحن ← المانيفستات).',
  },
  'shipping.lotRemoveWrongStatus': {
    fr: 'Retrait impossible sur ce statut de manifeste',
    en: 'Cannot remove on this manifest status',
    ar: 'لا يمكن الإزالة في حالة المانيفست هذه',
  },
  'shipping.orderNotInLot': {
    fr: 'Commande introuvable dans ce manifeste',
    en: 'Order not found in this manifest',
    ar: 'الطلب غير موجود في هذا المانيفست',
  },
  'shipping.closedLotFlaggedOnly': {
    fr: 'Sur un manifeste fermé, seul un colis signalé peut être retiré (scan / confirmation)',
    en: 'On a closed manifest, only a flagged parcel can be removed (scan / confirmation)',
    ar: 'في مانيفست مغلق، لا يمكن إزالة إلا طرد مُعلَم (مسح / تأكيد)',
  },
  'shipping.scanParcel': {
    fr: 'Scannez le colis {ref}',
    en: 'Scan parcel {ref}',
    ar: 'امسح الطرد {ref}',
  },
  'shipping.scanOrConfirm': {
    fr: 'Scannez le colis ou confirmez manuellement avec un motif',
    en: 'Scan the parcel or confirm manually with a reason',
    ar: 'امسح الطرد أو أكّد يدويًا مع سبب',
  },
  'shipping.removeFromBoxFirst': {
    fr: 'Retirez d’abord du carton : {refs}',
    en: 'Remove from the box first: {refs}',
    ar: 'أزل من الكرتونة أولًا: {refs}',
  },
  'shipping.mustBePackingOrReady': {
    fr: 'La commande doit être En préparation ou Prêt à expédier',
    en: 'Order must be Packing or Ready to ship',
    ar: 'يجب أن يكون الطلب قيد التحضير أو جاهزًا للشحن',
  },
  'shipping.openLotNotFound': {
    fr: 'Manifeste ouvert introuvable',
    en: 'Open manifest not found',
    ar: 'لا يوجد مانيفست مفتوح',
  },
  'shipping.parcelOtherCarrier': {
    fr: 'Ce colis est pour {name} — ouvrez un autre manifeste',
    en: 'This parcel is for {name} — open another manifest',
    ar: 'هذا الطرد لـ {name} — افتح مانيفست آخر',
  },
  'shipping.parcelOtherWarehouse': {
    fr: 'Ce colis est pour un autre entrepôt — ouvrez un autre manifeste',
    en: 'This parcel is for another warehouse — open another manifest',
    ar: 'هذا الطرد لمستودع آخر — افتح مانيفست آخر',
  },
  'shipping.parcelOtherGov': {
    fr: 'Ce colis est pour {gov} — ouvrez un autre manifeste',
    en: 'This parcel is for {gov} — open another manifest',
    ar: 'هذا الطرد لـ {gov} — افتح مانيفست آخر',
  },
  'shipping.lotNoLongerOpen': {
    fr: 'Le manifeste n’est plus ouvert',
    en: 'The manifest is no longer open',
    ar: 'المانيفست لم يعد مفتوحًا',
  },
  'shipping.ordersNotFound': {
    fr: 'Une ou plusieurs commandes sont introuvables',
    en: 'One or more orders were not found',
    ar: 'طلب واحد أو أكثر غير موجود',
  },
  'shipping.orderIdCancelled': {
    fr: 'Commande {orderId} annulée',
    en: 'Order {orderId} cancelled',
    ar: 'الطلب {orderId} ملغى',
  },
  'shipping.orderInOtherLot': {
    fr: 'Commande déjà dans un autre manifeste',
    en: 'Order already in another manifest',
    ar: 'الطلب موجود بالفعل في مانيفست آخر',
  },
  'shipping.closedLotUseRemove': {
    fr: 'Sur un manifeste fermé, utilisez « Retirer du carton » (scan / confirmation)',
    en: 'On a closed manifest, use “Remove from box” (scan / confirmation)',
    ar: 'في مانيفست مغلق، استخدم «إزالة من الكرتونة» (مسح / تأكيد)',
  },
  'shipping.flaggedUseRemove': {
    fr: 'Colis signalé : utilisez « Retirer du carton » (scan ou confirmation manuelle)',
    en: 'Flagged parcel: use “Remove from box” (scan or manual confirmation)',
    ar: 'طرد مُعلَم: استخدم «إزالة من الكرتونة» (مسح أو تأكيد يدوي)',
  },
  'shipping.lotNotOpen': {
    fr: 'Le manifeste n’est pas ouvert',
    en: 'The manifest is not open',
    ar: 'المانيفست غير مفتوح',
  },
  'shipping.cannotCloseEmptyLot': {
    fr: 'Impossible de fermer un manifeste vide',
    en: 'Cannot close an empty manifest',
    ar: 'لا يمكن إغلاق مانيفست فارغ',
  },
  'shipping.lotAlreadyHandedOver': {
    fr: 'Manifeste déjà remis / terminé',
    en: 'Manifest already handed over / completed',
    ar: 'المانيفست مُسلَّمة / منتهية بالفعل',
  },
  'shipping.lotInvalidHandoverStatus': {
    fr: 'Statut de manifeste invalide pour remise',
    en: 'Invalid manifest status for handover',
    ar: 'حالة المانيفست غير صالحة للتسليم',
  },
  'shipping.intigoAccountNotFound': {
    fr: 'Compte Intigo introuvable',
    en: 'Intigo account not found',
    ar: 'حساب Intigo غير موجود',
  },
  'shipping.intigoApiKeyRequired': {
    fr: 'Clé API Intigo requise',
    en: 'Intigo API key required',
    ar: 'مفتاح API لـ Intigo مطلوب',
  },
  'shipping.intigoKeyRejected': {
    fr: 'Clé API Intigo refusée — vérifiez la clé dans Réglages › Livraison',
    en: 'Intigo API key rejected — check the key in Settings › Delivery',
    ar: 'مفتاح API لـ Intigo مرفوض — تحقق من المفتاح في الإعدادات › التوصيل',
  },
  'shipping.carrierKeyRefused': {
    fr: '{carrier} : clé API refusée — rien ne peut être envoyé',
    en: '{carrier}: API key rejected — nothing can be sent',
    ar: '{carrier}: مفتاح API مرفوض — لا يمكن إرسال أي شيء',
  },
  'shipping.apiCarrierNeedsNid': {
    fr: 'Ce livreur exige une référence transporteur (NID) : la création du colis a échoué',
    en: 'This courier requires a carrier reference (NID): parcel creation failed',
    ar: 'هذا الموصّل يتطلب مرجعاً من شركة التوصيل (NID): فشل إنشاء الطرد',
  },
  'shipping.carrierChangedCleared': {
    fr: 'Livreur changé : l’ancienne référence transporteur a été effacée',
    en: 'Courier changed: previous carrier reference cleared',
    ar: 'تم تغيير الموصّل: مُسحت المرجعية السابقة',
  },
  'shipping.intigoRelanceFeeRequired': {
    fr: 'Des frais de relance sont requis',
    en: 'A retry fee is required',
    ar: 'رسوم إعادة المحاولة مطلوبة',
  },
  'shipping.intigoInsufficientBalance': {
    fr: 'Solde Intigo insuffisant — les colis prépayés (prix 0) sont débités du solde. Rechargez le compte Intigo avant d’envoyer',
    en: 'Insufficient Intigo balance — prepaid parcels (price 0) are charged against the balance. Top up the Intigo account before sending',
    ar: 'رصيد Intigo غير كافٍ — الطرود المدفوعة مسبقاً (السعر 0) تُخصم من الرصيد. اشحن حساب Intigo قبل الإرسال',
  },
  'shipping.intigoBalanceBlock': {
    fr: '{carrier} : solde insuffisant — rechargez le compte Intigo avant d’envoyer',
    en: '{carrier}: insufficient balance — top up the Intigo account before sending',
    ar: '{carrier}: الرصيد غير كافٍ — اشحن حساب Intigo قبل الإرسال',
  },
  'shipping.intigoParcelNotFound': {
    fr: 'Colis introuvable chez Intigo',
    en: 'Parcel not found at Intigo',
    ar: 'الطرد غير موجود لدى Intigo',
  },
  'shipping.intigoCityNotFound': {
    fr: 'Ville / gouvernorat introuvable chez Intigo — vérifiez l’adresse de livraison',
    en: 'City / governorate not found at Intigo — check the delivery address',
    ar: 'المدينة / الولاية غير موجودة لدى Intigo — تحقق من عنوان التسليم',
  },
  'shipping.intigoDistrictNotFound': {
    fr: 'Délégation introuvable chez Intigo — vérifiez la ville et l’adresse',
    en: 'District not found at Intigo — check the city and address',
    ar: 'المعتمدية غير موجودة لدى Intigo — تحقق من المدينة والعنوان',
  },
  'shipping.intigoStatusConflict': {
    fr: 'Le statut du colis a changé chez Intigo — actualisation puis nouvel essai',
    en: 'The parcel status changed at Intigo — refreshed, then retry',
    ar: 'تغيّرت حالة الطرد لدى Intigo — تم التحديث ثم إعادة المحاولة',
  },
  'shipping.intigoDataRejected': {
    fr: 'Données refusées par Intigo',
    en: 'Data rejected by Intigo',
    ar: 'البيانات مرفوضة من Intigo',
  },
  'shipping.intigoRateLimited': {
    fr: 'Intigo est temporairement saturé — réessayez dans un instant',
    en: 'Intigo is temporarily overloaded — try again shortly',
    ar: 'Intigo مشغول مؤقتًا — أعد المحاولة بعد قليل',
  },
  'shipping.intigoUnavailable': {
    fr: 'Intigo est temporairement indisponible',
    en: 'Intigo is temporarily unavailable',
    ar: 'Intigo غير متاح مؤقتًا',
  },
  'shipping.intigoGenericError': {
    fr: 'Erreur Intigo ({status})',
    en: 'Intigo error ({status})',
    ar: 'خطأ Intigo ({status})',
  },
  'shipping.intigoTimeout': {
    fr: 'Intigo ne répond pas (délai dépassé) — réessayez',
    en: 'Intigo is not responding (timed out) — try again',
    ar: 'Intigo لا يستجيب (انتهت المهلة) — أعد المحاولة',
  },
  'shipping.intigoNetworkError': {
    fr: 'Connexion à Intigo impossible — vérifiez le réseau puis réessayez',
    en: 'Cannot reach Intigo — check the network and try again',
    ar: 'تعذّر الاتصال بـ Intigo — تحقق من الشبكة ثم أعد المحاولة',
  },
  'shipping.noIntigoParcel': {
    fr: 'Cette commande n’a pas de colis Intigo',
    en: 'This order has no Intigo parcel',
    ar: 'هذا الطلب ليس له طرد Intigo',
  },
  'shipping.invalidPhone8': {
    fr: 'Numéro invalide : 8 chiffres attendus',
    en: 'Invalid number: 8 digits expected',
    ar: 'رقم غير صالح: يُتوقع 8 أرقام',
  },
  'shipping.invalidCodAmount': {
    fr: 'Montant COD invalide',
    en: 'Invalid COD amount',
    ar: 'مبلغ الدفع عند الاستلام غير صالح',
  },
  'shipping.intigoUpdateOnly1000': {
    fr: 'Mise à jour complète possible uniquement en attente d’enlèvement (statut 1000)',
    en: 'Full update only possible while awaiting pickup (status 1000)',
    ar: 'التحديث الكامل متاح فقط أثناء انتظار الاستلام (الحالة 1000)',
  },
  'shipping.intigoCancelBlockedRoute': {
    fr: 'Livreur en route : le colis Intigo ne peut plus être annulé',
    en: 'Courier is on the way: this Intigo parcel can no longer be cancelled',
    ar: 'الموصّل في الطريق: لم يعد بالإمكان إلغاء طرد Intigo',
  },
  'shipping.intigoCancelBlockedDelivered': {
    fr: 'Colis livré : le colis Intigo ne peut plus être annulé',
    en: 'Parcel delivered: this Intigo parcel can no longer be cancelled',
    ar: 'تم التسليم: لم يعد بالإمكان إلغاء طرد Intigo',
  },
  'shipping.intigoCancelBlockedReturning': {
    fr: 'Déjà en retour : le colis Intigo ne peut plus être annulé',
    en: 'Already returning: this Intigo parcel can no longer be cancelled',
    ar: 'قيد الإرجاع مسبقاً: لم يعد بالإمكان إلغاء طرد Intigo',
  },
  'shipping.intigoCancelBlockedCancelled': {
    fr: 'Colis Intigo déjà annulé',
    en: 'Intigo parcel already cancelled',
    ar: 'طرد Intigo ملغى مسبقاً',
  },
  'shipping.intigoCancelBlockedUnknown': {
    fr: 'Statut Intigo inconnu : actualisez le colis avant d’annuler',
    en: 'Unknown Intigo status: refresh the parcel before cancelling',
    ar: 'حالة Intigo غير معروفة: حدّث الطرد قبل الإلغاء',
  },
  'shipping.intigoRerouteOnly': {
    fr: 'Réacheminement possible uniquement après un échec de livraison (2001 / 2100) ou en préparation retour (6000)',
    en: 'Rerouting only possible after a delivery failure (2001 / 2100) or while preparing a return (6000)',
    ar: 'إعادة التوجيه متاحة فقط بعد فشل التوصيل (2001 / 2100) أو أثناء تحضير الإرجاع (6000)',
  },
  'shipping.intigoNoPickupAddress': {
    fr: 'Aucune adresse d’enlèvement associée à l’entrepôt — réglez le pickup dans les réglages Intigo',
    en: 'No pickup address linked to the warehouse — set the pickup in Intigo settings',
    ar: 'لا يوجد عنوان استلام مرتبط بالمستودع — اضبط الاستلام في إعدادات Intigo',
  },
  'shipping.intigoPickupNotConfigured': {
    fr: 'Adresse de ramassage Intigo non configurée pour {warehouse}',
    en: 'Intigo pickup address is not configured for {warehouse}',
    ar: 'عنوان الاستلام لدى Intigo غير مضبوط لـ {warehouse}',
  },
  'shipping.intigoPickupNoGps': {
    fr: 'Aucune adresse de ramassage Intigo avec GPS pour {warehouse} — complétez le GPS dans Intigo (Configuration › Adresses de Pickup), puis re-synchronisez',
    en: 'No Intigo pickup address with GPS for {warehouse} — add the GPS in Intigo (Configuration › Pickup addresses), then sync again',
    ar: 'لا يوجد عنوان استلام لدى Intigo مع GPS لـ {warehouse} — أضف GPS في Intigo ثم أعد المزامنة',
  },
  'shipping.intigoExchangeOriginalMissing': {
    fr: 'Colis d’origine introuvable — l’échange Intigo exige le NID du colis livré',
    en: 'Original parcel not found — an Intigo exchange needs the delivered parcel NID',
    ar: 'الطرد الأصلي غير موجود — يتطلب التبديل لدى Intigo رقم NID للطرد المُسلَّم',
  },
  'shipping.intigoWebhookSecretRequired': {
    fr: 'Jeton webhook Intigo requis — générez le secret avant d’activer les mises à jour',
    en: 'Intigo webhook token required — generate the secret before enabling updates',
    ar: 'رمز webhook لـ Intigo مطلوب — ولّد السر قبل تفعيل التحديثات',
  },
  'shipping.intigoAlreadyClosed': {
    fr: 'Colis déjà livré ou clôturé — modification impossible chez Intigo',
    en: 'Parcel already delivered or closed — cannot change it in Intigo',
    ar: 'الطرد مُسلَّم أو مغلق بالفعل — لا يمكن تعديله لدى Intigo',
  },
  'shipping.cashHubRequired': {
    fr: 'Paiement espèces : la centrale de récupération est requise',
    en: 'Cash payment: the recovery hub is required',
    ar: 'الدفع نقدًا: مركز الاسترداد مطلوب',
  },
  'shipping.noIntigoToPrint': {
    fr: 'Aucun colis Intigo à imprimer',
    en: 'No Intigo parcel to print',
    ar: 'لا يوجد طرد Intigo للطباعة',
  },
  'shipping.intigoBordereauFailed': {
    fr: 'Bordereau Intigo indisponible : {reason}. Rien n’a été imprimé.',
    en: 'Intigo bordereau unavailable: {reason}. Nothing was printed.',
    ar: 'بوليصة Intigo غير متاحة: {reason}. لم يُطبع شيء.',
  },
  'shipping.intigoCreatePending': {
    fr: 'Intigo : en création… Le bordereau s’imprime dès que le NID est prêt.',
    en: 'Intigo: creating… The bordereau prints once the NID is ready.',
    ar: 'Intigo: جارٍ الإنشاء… تُطبع البوليصة عندما يصبح رقم التتبع جاهزًا.',
  },
  'shipping.intigoNidRequired': {
    fr: 'Pas de NID Intigo : rien n’a été imprimé. {reason}',
    en: 'No Intigo NID: nothing was printed. {reason}',
    ar: 'لا يوجد رقم Intigo: لم يُطبع شيء. {reason}',
  },
  'shipping.passToIntigoForbidden': {
    fr: 'Seul le propriétaire ou un administrateur peut passer ces commandes sur Intigo',
    en: 'Only the owner or an admin can move these orders to Intigo',
    ar: 'المالك أو المسؤول فقط يمكنه نقل هذه الطلبات إلى Intigo',
  },
  'shipping.noIntigoAccount': {
    fr: 'Aucun compte Intigo actif',
    en: 'No active Intigo account',
    ar: 'لا يوجد حساب Intigo نشط',
  },
  'shipping.paymentOwnerOnly': {
    fr: 'Demande de paiement réservée au propriétaire du compte',
    en: 'Payment request reserved for the account owner',
    ar: 'طلب الدفع مخصص لمالك الحساب',
  },
  'shipping.lotCapacityReached': {
    fr: 'Capacité atteinte ({orderCount}/{capacity}). Fermez le manifeste et ouvrez-en un nouveau.',
    en: 'Capacity reached ({orderCount}/{capacity}). Close the manifest and open a new one.',
    ar: 'تم بلوغ السعة ({orderCount}/{capacity}). أغلق المانيفست وافتح واحدًا جديدًا.',
  },
  'shipping.prepareEmpty': {
    fr: 'Aucune commande à préparer',
    en: 'No orders to prepare',
    ar: 'لا توجد طلبات للتحضير',
  },
  'shipping.prepareJobNotFound': {
    fr: 'Lot de préparation introuvable',
    en: 'Prepare job not found',
    ar: 'دفعة التحضير غير موجودة',
  },
  'shipping.blockerCompany': {
    fr: 'Complétez les infos Entreprise ({missing}) dans Réglages → Entreprise',
    en: 'Complete the Company info ({missing}) in Settings → Company',
    ar: 'أكمل معلومات الشركة ({missing}) في الإعدادات ← الشركة',
  },
  'shipping.blockerSenderAddress': {
    fr: 'Adresse d’expédition manquante',
    en: 'Shipping address missing',
    ar: 'عنوان الشحن مفقود',
  },
  'shipping.blockerNoWarehouse': {
    fr: 'Aucun entrepôt actif. Créez un entrepôt dans Produits → Entrepôts.',
    en: 'No active warehouse. Create one in Products → Warehouses.',
    ar: 'لا يوجد مستودع نشط. أنشئ مستودعًا في المنتجات ← المستودعات.',
  },
  'shipping.blockerWarehouseInactive': {
    fr: 'Entrepôt introuvable ou inactif. Choisissez un autre entrepôt.',
    en: 'Warehouse not found or inactive. Choose another warehouse.',
    ar: 'المستودع غير موجود أو غير نشط. اختر مستودعًا آخر.',
  },
  'shipping.blockerCarrierMissing': {
    fr: 'Livreur introuvable. Choisissez un autre livreur ou « Mes propres livreurs ».',
    en: 'Courier not found. Choose another courier or “My own couriers”.',
    ar: 'الموصّل غير موجود. اختر موصّلًا آخر أو «موصّلوني الخاصون».',
  },
  'shipping.blockerCarrierDisabled': {
    fr: 'Le livreur « {name} » est désactivé. Choisissez un autre livreur.',
    en: 'Courier “{name}” is disabled. Choose another courier.',
    ar: 'الموصّل «{name}» معطّل. اختر موصّلًا آخر.',
  },
  'shipping.intigoMissingGovernorate': {
    fr: 'Gouvernorat / ville manquant — complètez l’adresse avant d’envoyer chez Intigo',
    en: 'Governorate / city missing — complete the address before sending to Intigo',
    ar: 'الولاية / المدينة ناقصة — أكمل العنوان قبل الإرسال إلى Intigo',
  },
  'shipping.intigoHighCodBlocked': {
    fr: 'Montant COD {amount} TND supérieur à 1000 TND — activez « COD élevé autorisé » dans les réglages Intigo pour envoyer ce colis',
    en: 'COD amount {amount} TND is over 1000 TND — enable “High COD allowed” in Intigo settings to send this parcel',
    ar: 'مبلغ الدفع عند الاستلام {amount} د.ت أعلى من 1000 — فعّل «COD مرتفع مسموح» في إعدادات Intigo لإرسال هذا الطرد',
  },
  'shipping.intigoIncompleteResponse': {
    fr: 'Réponse Intigo incomplète pour ce colis',
    en: 'Incomplete Intigo response for this parcel',
    ar: 'رد Intigo غير مكتمل لهذا الطرد',
  },
  'shipping.intigoRelanceNeedsFee': {
    fr: 'Cette relance est payante — confirmez pour l’envoyer',
    en: 'This retry is paid — confirm to send it',
    ar: 'إعادة المحاولة هذه مدفوعة — أكّد لإرسالها',
  },
  'shipping.labelsPrintedByCarrier': {
    fr: 'Étiquettes imprimées par le livreur',
    en: 'Labels printed by the courier',
    ar: 'الملصقات يطبعها الموزع',
  },
  'orders.statusChanged': {
    fr: 'Le statut de la commande a changé entre-temps : action ignorée',
    en: 'The order status changed in the meantime: action skipped',
    ar: 'تغيّرت حالة الطلب في الأثناء: تم تجاهل الإجراء',
  },
  'shipping.assignmentRuleNotFound': {
    fr: 'Règle d’affectation introuvable',
    en: 'Assignment rule not found',
    ar: 'قاعدة التعيين غير موجودة',
  },
  'shipping.assignmentRuleNotReady': {
    fr: 'Règles d’affectation indisponibles (migration en attente)',
    en: 'Assignment rules unavailable (migration pending)',
    ar: 'قواعد التعيين غير متاحة (ترحيل معلّق)',
  },
  'shipping.assignmentRuleMatchRequired': {
    fr: 'Indiquez au moins un critère (gouvernorat, délégation, entrepôt ou marque)',
    en: 'Set at least one criterion (governorate, delegation, warehouse, or brand)',
    ar: 'حدد معيارًا واحدًا على الأقل (الولاية أو المعتمدية أو المستودع أو العلامة)',
  },
  'shipping.assignmentRuleTargetRequired': {
    fr: 'Choisissez un livreur ou « Mes propres livreurs »',
    en: 'Choose a courier or “My own couriers”',
    ar: 'اختر موصّلًا أو «موصّلوني الخاصون»',
  },
  'shipping.assignmentRuleBoutiqueNotFound': {
    fr: 'Marque introuvable',
    en: 'Brand not found',
    ar: 'العلامة غير موجودة',
  },
  'shipping.assignmentRuleReorderEmpty': {
    fr: 'Liste de réordonnancement vide',
    en: 'Empty reorder list',
    ar: 'قائمة إعادة الترتيب فارغة',
  },
  'shipping.assignmentRuleReorderMismatch': {
    fr: 'La liste de priorité ne correspond pas aux règles existantes',
    en: 'Priority list does not match existing rules',
    ar: 'قائمة الأولوية لا تطابق القواعد الحالية',
  },
  'scanDispatch.sendInProgress': {
    fr: 'Un envoi est en cours : attendez la fin avant de continuer',
    en: 'A send is in progress: wait for it to finish',
    ar: 'هناك إرسال جارٍ: انتظر حتى ينتهي',
  },
  'scanDispatch.itemNotFound': {
    fr: 'Cette commande n’est pas dans le lot',
    en: 'This order is not in the batch',
    ar: 'هذا الطلب ليس في الدفعة',
  },
  'orders.addressLocked': {
    fr: 'Adresse non modifiable : le colis est déjà chez le livreur',
    en: 'Address can no longer be edited: the parcel is already with the courier',
    ar: 'لا يمكن تعديل العنوان: الطرد لدى شركة التوصيل',
  },
  'orders.delegationOtherGovernorate': {
    fr: '« {delegation} » est une délégation du gouvernorat {actual}, pas {governorate} : corrigez le gouvernorat ou la délégation',
    en: '“{delegation}” is a delegation of {actual}, not {governorate}: fix the governorate or the delegation',
    ar: '«{delegation}» معتمدية تابعة لولاية {actual} وليست {governorate}: صحّح الولاية أو المعتمدية',
  },
  'orders.delegationNotInGovernorate': {
    fr: '« {delegation} » n’est pas une délégation de {governorate} : choisissez-la dans la liste',
    en: '“{delegation}” is not a delegation of {governorate}: pick it from the list',
    ar: '«{delegation}» ليست معتمدية من {governorate}: اخترها من القائمة',
  },
  'orders.confirmZoneRequired': {
    fr: 'Gouvernorat et délégation obligatoires pour confirmer la commande',
    en: 'Governorate and delegation are required to confirm the order',
    ar: 'الولاية والمعتمدية إلزاميتان لتأكيد الطلب',
  },
  'orders.zoneRequired': {
    fr: 'Gouvernorat et délégation obligatoires',
    en: 'Governorate and delegation are required',
    ar: 'الولاية والمعتمدية إلزاميتان',
  },
  'orders.freeOwnerOnly': {
    fr: 'Seuls le propriétaire et les administrateurs peuvent créer une commande gratuite',
    en: 'Only the owner and admins can create a free order',
    ar: 'المالك والمشرفون فقط يمكنهم إنشاء طلب مجاني',
  },
  'orders.skipConfirmOwnerOnly': {
    fr: 'Seuls le propriétaire et les administrateurs peuvent confirmer une commande à la création',
    en: 'Only the owner and admins can confirm an order at creation',
    ar: 'المالك والمشرفون فقط يمكنهم تأكيد الطلب عند الإنشاء',
  },
  'orders.freeReasonRequired': {
    fr: 'Indiquez le motif de la commande gratuite',
    en: 'Enter the reason for the free order',
    ar: 'أدخل سبب الطلب المجاني',
  },
  'orders.shippingFeeAgentForbidden': {
    fr: 'Les agents ne peuvent pas modifier les frais de livraison client',
    en: 'Agents cannot change the customer delivery fee',
    ar: 'لا يمكن للوكلاء تعديل رسوم توصيل الحريف',
  },
  'confirmation.shippingFeeFromOrderPage': {
    fr: 'Les frais de livraison se modifient depuis la fiche commande',
    en: 'Delivery fees are changed from the order page',
    ar: 'تُعدَّل رسوم التوصيل من بطاقة الطلب',
  },
  'orders.shippingFeeInvalid': {
    fr: 'Les frais de livraison doivent être entre 0 et 100 TND',
    en: 'The delivery fee must be between 0 and 100 TND',
    ar: 'يجب أن تكون رسوم التوصيل بين 0 و 100 دينار',
  },
  'orders.carrierChangeForbidden': {
    fr: 'Vous ne pouvez pas changer le livreur',
    en: 'You cannot change the courier',
    ar: 'لا يمكنك تغيير الموصل',
  },
  'orders.zipInvalid': {
    fr: 'Code postal « {value} » invalide : 4 chiffres',
    en: 'Invalid postal code “{value}”: 4 digits',
    ar: 'الرمز البريدي «{value}» غير صالح: 4 أرقام',
  },
  'scanDispatch.itemLocked': {
    fr: 'Cette commande est en cours d’envoi ou déjà envoyée',
    en: 'This order is being sent or was already sent',
    ar: 'هذا الطلب قيد الإرسال أو تم إرساله',
  },
  'scanDispatch.scanRequired': {
    fr: 'Le scan est obligatoire avant l’envoi (Réglages › Livraison)',
    en: 'Scanning is required before sending (Settings › Delivery)',
    ar: 'المسح إلزامي قبل الإرسال (الإعدادات › التوصيل)',
  },
  'scanDispatch.carrierInvalid': {
    fr: 'Livreur introuvable, désactivé ou non connecté',
    en: 'Courier not found, disabled or not connected',
    ar: 'الموصّل غير موجود أو معطّل أو غير متصل',
  },
  'scanDispatch.nothingToSend': {
    fr: 'Aucun colis valide à envoyer : corrigez les lignes en rouge',
    en: 'No valid parcel to send: fix the red lines',
    ar: 'لا توجد طرود صالحة للإرسال: صحّح الأسطر الحمراء',
  },
  'scanDispatch.nothingToCorrect': {
    fr: 'Rien à corriger',
    en: 'Nothing to correct',
    ar: 'لا شيء للتصحيح',
  },
  'scanDispatch.manifestBusy': {
    fr: 'Impossible de créer le manifeste, réessayez',
    en: 'Could not create the manifest, try again',
    ar: 'تعذّر إنشاء المانيفست، أعد المحاولة',
  },
  'scanDispatch.noCarrierRef': {
    fr: 'Pas de référence transporteur (NID) : réimprimez l’étiquette après une création réussie chez le livreur',
    en: 'No carrier reference (NID): reprint the label after a successful create at the courier',
    ar: 'لا توجد مرجعية ناقل (NID): أعد طباعة الملصق بعد إنشاء ناجح لدى الموصّل',
  },
} as const
