/** API messages (SHIPPING_API_MESSAGES): `code` -> FR/EN/AR, merged into API_MESSAGES. */
export const SHIPPING_API_MESSAGES = {
  'shipping.adminOnly': {
    fr: 'Réservé aux administrateurs',
    en: 'Administrators only',
    ar: 'مخصص للمسؤولين',
  },
  'shipping.carrierAccountNotFound': {
    fr: 'Compte transporteur introuvable',
    en: 'Carrier account not found',
    ar: 'حساب شركة النقل غير موجود',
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
  'shipping.lotCapacityRange': {
    fr: 'Capacité lot invalide (1–500)',
    en: 'Invalid lot capacity (1–500)',
    ar: 'سعة الدفعة غير صالحة (1–500)',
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
    ar: 'موجود بالفعل على بيان مُصادَق عليه',
  },
  'shipping.noOrder': {
    fr: 'Aucune commande',
    en: 'No order',
    ar: 'لا يوجد طلب',
  },
  'shipping.printNeedsCarrier': {
    fr: 'Choisissez un transporteur avant d’imprimer : {refs}',
    en: 'Choose a carrier before printing: {refs}',
    ar: 'اختر شركة شحن قبل الطباعة: {refs}',
  },
  'shipping.printPrecreateFailed': {
    fr: '{carrier} a refusé le colis {ref} : {reason}. Corrigez la commande ou changez de transporteur.',
    en: '{carrier} refused parcel {ref}: {reason}. Fix the order or change the carrier.',
    ar: 'رفضت {carrier} الطرد {ref}: {reason}. صحّح الطلب أو غيّر شركة الشحن.',
  },
  'shipping.carrierInvalid': {
    fr: 'Ce transporteur n’est pas disponible',
    en: 'This carrier is not available',
    ar: 'شركة الشحن هذه غير متاحة',
  },
  'shipping.printIntigoSeparately': {
    fr: 'Imprimez les bordereaux Intigo séparément des autres transporteurs',
    en: 'Print Intigo labels separately from other carriers',
    ar: 'اطبع ملصقات Intigo منفصلة عن شركات النقل الأخرى',
  },
  'shipping.qrBarcodeFailed': {
    fr: 'Impossible de générer le QR ou le code-barres de ce bordereau. Réessayez.',
    en: 'Could not generate the QR or barcode for this label. Please retry.',
    ar: 'تعذّر إنشاء رمز QR أو الباركود لهذا الملصق. أعد المحاولة.',
  },
  'shipping.noSyncedOrder': {
    fr: 'Aucune commande synchronisée',
    en: 'No synced order',
    ar: 'لا يوجد طلب متزامن',
  },
  'shipping.noLabelPdf': {
    fr: 'Aucun bordereau PDF disponible',
    en: 'No label PDF available',
    ar: 'لا يتوفر ملف PDF للملصق',
  },
  'shipping.nothingToPrint': {
    fr: 'Rien à imprimer',
    en: 'Nothing to print',
    ar: 'لا شيء للطباعة',
  },
  'shipping.manifestOnlyViaScan': {
    fr: 'Les bordereaux sont créés uniquement par l’envoi depuis « Scanner les colis ».',
    en: 'Manifests are only created by sending from “Scan parcels”.',
    ar: 'تُنشأ كشوف التسليم فقط عند الإرسال من «مسح الطرود».',
  },
  'shipping.unknownCarrier': {
    fr: 'Carrier inconnu: {carrierKey}',
    en: 'Unknown carrier: {carrierKey}',
    ar: 'شركة نقل غير معروفة: {carrierKey}',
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
    ar: 'البيان غير موجود',
  },
  'shipping.manifestLocked': {
    fr: 'Manifeste verrouillé',
    en: 'Manifest locked',
    ar: 'البيان مقفل',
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
    en: 'Order not synced with the carrier',
    ar: 'الطلب غير متزامن مع شركة النقل',
  },
  'shipping.warehouseMismatchManifest': {
    fr: 'Entrepôt différent du manifeste',
    en: 'Warehouse differs from the manifest',
    ar: 'المستودع يختلف عن البيان',
  },
  'shipping.carrierMismatchManifest': {
    fr: 'Transporteur différent du manifeste',
    en: 'Carrier differs from the manifest',
    ar: 'شركة النقل تختلف عن البيان',
  },
  'shipping.alreadyViaLot': {
    fr: 'Déjà inclus via {ref}',
    en: 'Already included via {ref}',
    ar: 'مدرج بالفعل عبر {ref}',
  },
  'shipping.alreadyOnManifest': {
    fr: 'Déjà sur ce manifeste',
    en: 'Already on this manifest',
    ar: 'موجود بالفعل على هذا البيان',
  },
  'shipping.lotNotFound': {
    fr: 'Lot introuvable',
    en: 'Lot not found',
    ar: 'الدفعة غير موجودة',
  },
  'shipping.lotEmpty': {
    fr: 'Lot vide',
    en: 'Empty lot',
    ar: 'دفعة فارغة',
  },
  'shipping.carrierMismatchNamed': {
    fr: 'Transporteur différent du manifeste ({name})',
    en: 'Carrier differs from the manifest ({name})',
    ar: 'شركة النقل تختلف عن البيان ({name})',
  },
  'shipping.manifestAlreadyValidated': {
    fr: 'Manifeste déjà validé',
    en: 'Manifest already validated',
    ar: 'البيان مُصادَق عليه بالفعل',
  },
  'shipping.manifestEmpty': {
    fr: 'Manifeste vide',
    en: 'Empty manifest',
    ar: 'بيان فارغ',
  },
  'shipping.contentCheckRequired': {
    fr: 'Vérification du contenu obligatoire : {refs}',
    en: 'Content check required: {refs}',
    ar: 'التحقق من المحتوى إلزامي: {refs}',
  },
  'shipping.lotNoScanAdminOnly': {
    fr: 'Mise en lot sans scan réservée aux administrateurs (ou activez le réglage pour les agents)',
    en: 'Adding to a lot without scanning is reserved for administrators (or enable the setting for agents)',
    ar: 'إضافة دفعة دون مسح مخصصة للمسؤولين (أو فعّل الإعداد للوكلاء)',
  },
  'shipping.lotCapacityInvalid': {
    fr: 'Capacité lot invalide (1–500, ou illimité)',
    en: 'Invalid lot capacity (1–500, or unlimited)',
    ar: 'سعة الدفعة غير صالحة (1–500، أو غير محدودة)',
  },
  'shipping.lotsDisabled': {
    fr: 'Les lots sont désactivés (Réglages → Livraison → Lots).',
    en: 'Lots are disabled (Settings → Shipping → Lots).',
    ar: 'الدفعات معطلة (الإعدادات ← الشحن ← الدفعات).',
  },
  'shipping.lotRemoveWrongStatus': {
    fr: 'Retrait impossible sur ce statut de lot',
    en: 'Cannot remove on this lot status',
    ar: 'لا يمكن الإزالة في حالة الدفعة هذه',
  },
  'shipping.orderNotInLot': {
    fr: 'Commande introuvable dans ce lot',
    en: 'Order not found in this lot',
    ar: 'الطلب غير موجود في هذه الدفعة',
  },
  'shipping.closedLotFlaggedOnly': {
    fr: 'Sur un lot fermé, seul un colis signalé peut être retiré (scan / confirmation)',
    en: 'On a closed lot, only a flagged parcel can be removed (scan / confirmation)',
    ar: 'في دفعة مغلقة، لا يمكن إزالة إلا طرد مُعلَم (مسح / تأكيد)',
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
    fr: 'Lot ouvert introuvable',
    en: 'Open lot not found',
    ar: 'لا توجد دفعة مفتوحة',
  },
  'shipping.parcelOtherCarrier': {
    fr: 'Ce colis est pour {name} — ouvrez un autre lot',
    en: 'This parcel is for {name} — open another lot',
    ar: 'هذا الطرد لـ {name} — افتح دفعة أخرى',
  },
  'shipping.parcelOtherWarehouse': {
    fr: 'Ce colis est pour un autre entrepôt — ouvrez un autre lot',
    en: 'This parcel is for another warehouse — open another lot',
    ar: 'هذا الطرد لمستودع آخر — افتح دفعة أخرى',
  },
  'shipping.parcelOtherGov': {
    fr: 'Ce colis est pour {gov} — ouvrez un autre lot',
    en: 'This parcel is for {gov} — open another lot',
    ar: 'هذا الطرد لـ {gov} — افتح دفعة أخرى',
  },
  'shipping.lotNoLongerOpen': {
    fr: 'Le lot n’est plus ouvert',
    en: 'The lot is no longer open',
    ar: 'الدفعة لم تعد مفتوحة',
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
    fr: 'Commande déjà dans un autre lot',
    en: 'Order already in another lot',
    ar: 'الطلب موجود بالفعل في دفعة أخرى',
  },
  'shipping.closedLotUseRemove': {
    fr: 'Sur un lot fermé, utilisez « Retirer du carton » (scan / confirmation)',
    en: 'On a closed lot, use “Remove from box” (scan / confirmation)',
    ar: 'في دفعة مغلقة، استخدم «إزالة من الكرتونة» (مسح / تأكيد)',
  },
  'shipping.flaggedUseRemove': {
    fr: 'Colis signalé : utilisez « Retirer du carton » (scan ou confirmation manuelle)',
    en: 'Flagged parcel: use “Remove from box” (scan or manual confirmation)',
    ar: 'طرد مُعلَم: استخدم «إزالة من الكرتونة» (مسح أو تأكيد يدوي)',
  },
  'shipping.lotNotOpen': {
    fr: 'Le lot n’est pas ouvert',
    en: 'The lot is not open',
    ar: 'الدفعة غير مفتوحة',
  },
  'shipping.cannotCloseEmptyLot': {
    fr: 'Impossible de fermer un lot vide',
    en: 'Cannot close an empty lot',
    ar: 'لا يمكن إغلاق دفعة فارغة',
  },
  'shipping.lotAlreadyHandedOver': {
    fr: 'Lot déjà remis / terminé',
    en: 'Lot already handed over / completed',
    ar: 'الدفعة مُسلَّمة / منتهية بالفعل',
  },
  'shipping.lotInvalidHandoverStatus': {
    fr: 'Statut de lot invalide pour remise',
    en: 'Invalid lot status for handover',
    ar: 'حالة الدفعة غير صالحة للتسليم',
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
    fr: 'Clé API Intigo refusée',
    en: 'Intigo API key rejected',
    ar: 'مفتاح API لـ Intigo مرفوض',
  },
  'shipping.intigoRelanceFeeRequired': {
    fr: 'Des frais de relance sont requis',
    en: 'A retry fee is required',
    ar: 'رسوم إعادة المحاولة مطلوبة',
  },
  'shipping.intigoParcelNotFound': {
    fr: 'Colis introuvable chez Intigo',
    en: 'Parcel not found at Intigo',
    ar: 'الطرد غير موجود لدى Intigo',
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
  'shipping.paymentOwnerOnly': {
    fr: 'Demande de paiement réservée au propriétaire du compte',
    en: 'Payment request reserved for the account owner',
    ar: 'طلب الدفع مخصص لمالك الحساب',
  },
  'shipping.lotCapacityReached': {
    fr: 'Capacité atteinte ({orderCount}/{capacity}). Fermez le lot et ouvrez-en un nouveau.',
    en: 'Capacity reached ({orderCount}/{capacity}). Close the lot and open a new one.',
    ar: 'تم بلوغ السعة ({orderCount}/{capacity}). أغلق الدفعة وافتح واحدة جديدة.',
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
    fr: 'Transporteur introuvable. Choisissez un autre livreur ou « Sans transporteur ».',
    en: 'Carrier not found. Choose another courier or “No carrier”.',
    ar: 'شركة النقل غير موجودة. اختر موزعًا آخر أو «بدون ناقل».',
  },
  'shipping.blockerCarrierDisabled': {
    fr: 'Le transporteur « {name} » est désactivé. Choisissez un autre livreur.',
    en: 'Carrier “{name}” is disabled. Choose another courier.',
    ar: 'شركة النقل «{name}» معطلة. اختر موزعًا آخر.',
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
    fr: 'Bordereaux imprimés par le livreur',
    en: 'Labels printed by the carrier',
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
    fr: 'Choisissez un transporteur ou « Sans transporteur »',
    en: 'Choose a carrier or “No carrier”',
    ar: 'اختر ناقلاً أو «بدون ناقل»',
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
    fr: 'Adresse non modifiable : le colis est déjà chez le transporteur',
    en: 'Address can no longer be edited: the parcel is already with the carrier',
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
  'orders.zipInvalid': {
    fr: 'Code postal « {value} » invalide : 4 chiffres',
    en: 'Invalid postal code “{value}”: 4 digits',
    ar: 'الرمز البريدي «{value}» غير صالح: 4 أرقام',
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
    fr: 'Transporteur introuvable, désactivé ou non connecté',
    en: 'Carrier not found, disabled or not connected',
    ar: 'شركة النقل غير موجودة أو معطّلة أو غير متصلة',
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
  'scanDispatch.bordereauBusy': {
    fr: 'Impossible de créer le bordereau, réessayez',
    en: 'Could not create the hand-over sheet, try again',
    ar: 'تعذّر إنشاء وصل التسليم، أعد المحاولة',
  },
} as const
