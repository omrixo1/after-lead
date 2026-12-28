/** API messages (INVENTORY_API_MESSAGES): `code` -> FR/EN/AR, merged into API_MESSAGES. */
export const INVENTORY_API_MESSAGES = {
  'inventory.masterShopIsSource': {
    fr: 'La boutique maître est la source du stock : elle envoie vers After Lead, elle ne reçoit pas l’envoi.',
    en: 'The master shop is the stock source: it sends to After Lead, it does not receive the push.',
    ar: 'المتجر الرئيسي هو مصدر المخزون: يرسل إلى After Lead ولا يستقبل الإرسال.',
  },
  'inventory.shopNoStockWrite': {
    fr: 'Cette boutique ne permet pas l’écriture du stock depuis After Lead.',
    en: 'This shop does not allow stock writes from After Lead.',
    ar: 'هذا المتجر لا يسمح بكتابة المخزون من After Lead.',
  },
  'inventory.mapShopLocationFirst': {
    fr: 'Associez au moins un emplacement de la boutique à un emplacement After Lead avant d’activer l’envoi.',
    en: 'Map at least one shop location to an After Lead location before enabling the push.',
    ar: 'اربط موقعًا واحدًا على الأقل من المتجر بموقع في After Lead قبل تفعيل الإرسال.',
  },
  'inventory.afterLeadLocationNotFound': {
    fr: 'Emplacement After Lead introuvable',
    en: 'After Lead location not found',
    ar: 'موقع After Lead غير موجود',
  },
  'inventory.ruleUnknownAction': {
    fr: 'Action de règle inconnue',
    en: 'Unknown rule action',
    ar: 'إجراء قاعدة غير معروف',
  },
  'inventory.ruleInvalidBuckets': {
    fr: 'Compartiments personnalisés invalides',
    en: 'Invalid custom buckets',
    ar: 'خانات مخصصة غير صالحة',
  },
  'inventory.ruleSameBucket': {
    fr: 'Le compartiment source et destination doivent différer',
    en: 'Source and destination buckets must differ',
    ar: 'يجب أن تختلف خانة المصدر عن خانة الوجهة',
  },
  'inventory.ruleTriggerRequired': {
    fr: 'Choisissez une étape ou un statut déclencheur',
    en: 'Choose a trigger stage or status',
    ar: 'اختر مرحلة أو حالة مُشغِّلة',
  },
  'inventory.ruleTriggerNotFound': {
    fr: 'Étape déclencheuse introuvable',
    en: 'Trigger stage not found',
    ar: 'المرحلة المُشغِّلة غير موجودة',
  },
  'inventory.ruleNotFound': {
    fr: 'Règle introuvable',
    en: 'Rule not found',
    ar: 'القاعدة غير موجودة',
  },
  'inventory.productNameRequired': {
    fr: 'Le nom du produit est requis',
    en: 'Product name is required',
    ar: 'اسم المنتج مطلوب',
  },
  'inventory.addOneVariant': {
    fr: 'Ajoutez au moins une variante (SKU ou nom)',
    en: 'Add at least one variant (SKU or name)',
    ar: 'أضف متغيرًا واحدًا على الأقل (SKU أو اسم)',
  },
  'inventory.skuDuplicateInForm': {
    fr: 'SKU en double dans le formulaire : {sku}',
    en: 'Duplicate SKU in the form: {sku}',
    ar: 'SKU مكرر في النموذج: {sku}',
  },
  'inventory.pricePositive': {
    fr: 'Le prix doit être un nombre positif',
    en: 'Price must be a positive number',
    ar: 'يجب أن يكون السعر رقمًا موجبًا',
  },
  'inventory.costPositive': {
    fr: 'Le coût doit être un nombre positif',
    en: 'Cost must be a positive number',
    ar: 'يجب أن تكون التكلفة رقمًا موجبًا',
  },
  'inventory.categoryNotFound': {
    fr: 'Catégorie introuvable',
    en: 'Category not found',
    ar: 'الفئة غير موجودة',
  },
  'inventory.suggestedTooMany': {
    fr: 'Trois produits suggérés au maximum',
    en: 'At most three suggested products',
    ar: 'ثلاثة منتجات مقترحة كحد أقصى',
  },
  'inventory.suggestedInvalid': {
    fr: 'Produit suggéré introuvable ou archivé',
    en: 'Suggested product not found or archived',
    ar: 'المنتج المقترح غير موجود أو مؤرشف',
  },
  'inventory.categoryArchived': {
    fr: 'Catégorie archivée',
    en: 'Category archived',
    ar: 'الفئة مؤرشفة',
  },
  'inventory.skuExists': {
    fr: 'Le SKU « {sku} » existe déjà dans le catalogue',
    en: 'SKU “{sku}” already exists in the catalog',
    ar: 'SKU «{sku}» موجود بالفعل في الكتالوج',
  },
  'inventory.importNoRows': {
    fr: 'Aucune ligne à importer',
    en: 'No row to import',
    ar: 'لا توجد أسطر للاستيراد',
  },
  'inventory.importMax2000': {
    fr: 'Import limité à 2000 lignes',
    en: 'Import limited to 2000 rows',
    ar: 'الاستيراد محدود بـ 2000 سطر',
  },
  'inventory.categoryOwnParent': {
    fr: 'Une catégorie ne peut pas être son propre parent',
    en: 'A category cannot be its own parent',
    ar: 'لا يمكن للفئة أن تكون أصلًا لنفسها',
  },
  'inventory.categoryLoop': {
    fr: 'Ce parent créerait une boucle dans l’arbre',
    en: 'This parent would create a loop in the tree',
    ar: 'هذا الأصل سيُنشئ حلقة في الشجرة',
  },
  'inventory.categoryNameRequired': {
    fr: 'Le nom de la catégorie est requis',
    en: 'Category name is required',
    ar: 'اسم الفئة مطلوب',
  },
  'inventory.noProductSelected': {
    fr: 'Aucun produit sélectionné',
    en: 'No product selected',
    ar: 'لم يتم تحديد أي منتج',
  },
  'inventory.cannotAssignArchivedCategory': {
    fr: 'Impossible d’assigner une catégorie archivée',
    en: 'Cannot assign an archived category',
    ar: 'لا يمكن إسناد فئة مؤرشفة',
  },
  'inventory.noShopifyShop': {
    fr: 'Aucune boutique Shopify connectée',
    en: 'No Shopify shop connected',
    ar: 'لا يوجد متجر Shopify متصل',
  },
  'inventory.shopifyNoToken': {
    fr: 'Connexion Shopify sans token',
    en: 'Shopify connection without a token',
    ar: 'اتصال Shopify بدون رمز وصول',
  },
  'inventory.warehouseNotFound': {
    fr: 'Entrepôt introuvable',
    en: 'Warehouse not found',
    ar: 'المستودع غير موجود',
  },
  'inventory.orderNotFound': {
    fr: 'Commande introuvable',
    en: 'Order not found',
    ar: 'الطلب غير موجود',
  },
  'inventory.stockShort': {
    fr: 'Stock insuffisant ({available} dispo)',
    en: 'Not enough stock ({available} available)',
    ar: 'المخزون غير كافٍ ({available} متاح)',
  },
  'inventory.unmappedLines': {
    fr: 'Lignes non liées au catalogue — mappez les produits avant de confirmer (ou activez « autoriser sans stock » / confirm unmapped).',
    en: 'Lines not linked to the catalog — map the products before confirming (or enable “allow without stock” / confirm unmapped).',
    ar: 'أسطر غير مرتبطة بالكتالوج — اربط المنتجات قبل التأكيد (أو فعّل «السماح دون مخزون» / confirm unmapped).',
  },
  'inventory.shipperManagedStock': {
    fr: 'Cet entrepôt est géré par Shipper — stock non modifiable',
    en: 'This warehouse is managed by Shipper — stock cannot be edited',
    ar: 'هذا المستودع تديره Shipper — لا يمكن تعديل المخزون',
  },
  'inventory.stockShortAt': {
    fr: 'Stock insuffisant sur {warehouse} (disponible {available})',
    en: 'Not enough stock at {warehouse} ({available} available)',
    ar: 'المخزون غير كافٍ في {warehouse} (المتاح {available})',
  },
  'wms.invalidQuantity': {
    fr: 'Quantité invalide',
    en: 'Invalid quantity',
    ar: 'كمية غير صالحة',
  },
  'inventory.sameWarehouses': {
    fr: 'Entrepôts source et destination identiques',
    en: 'Source and destination warehouses are the same',
    ar: 'مستودعا المصدر والوجهة متطابقان',
  },
  'inventory.stockShortTransfer': {
    fr: 'Stock insuffisant sur {warehouse} (disponible {available}, demandé {qty})',
    en: 'Not enough stock at {warehouse} ({available} available, {qty} requested)',
    ar: 'المخزون غير كافٍ في {warehouse} (المتاح {available}، المطلوب {qty})',
  },
  'inventory.changeWarehouseStatus': {
    fr: 'Changement d’entrepôt uniquement sur commande confirmée, en attente de stock ou prête à expédier',
    en: 'Warehouse can only be changed on a confirmed, awaiting-stock or ready-to-ship order',
    ar: 'لا يمكن تغيير المستودع إلا لطلب مؤكد أو بانتظار المخزون أو جاهز للشحن',
  },
  'inventory.orderChangedRetry': {
    fr: 'La commande vient d’être modifiée. Rechargez puis réessayez.',
    en: 'The order was just changed. Reload and try again.',
    ar: 'تم تعديل الطلب للتو. أعد التحميل ثم حاول مرة أخرى.',
  },
  'inventory.reasonMin3': {
    fr: 'Motif obligatoire (3 caractères minimum)',
    en: 'Reason required (at least 3 characters)',
    ar: 'السبب إلزامي (3 أحرف على الأقل)',
  },
  'inventory.packReasonRequired': {
    fr: 'reason requis (RUPTURE|DAMAGED|NOT_FOUND)',
    en: 'reason is required (RUPTURE|DAMAGED|NOT_FOUND)',
    ar: 'reason مطلوب (RUPTURE|DAMAGED|NOT_FOUND)',
  },
  'inventory.nothingToUpdate': {
    fr: 'Aucun champ à mettre à jour',
    en: 'No field to update',
    ar: 'لا يوجد حقل للتحديث',
  },
  'inventory.skuCostOrPriceRequired': {
    fr: 'sku, costPrice ou price requis',
    en: 'sku, costPrice or price is required',
    ar: 'يجب تحديد sku أو costPrice أو price',
  },
  'inventory.enabledBooleanRequired': {
    fr: 'enabled (booléen) requis',
    en: 'enabled (boolean) is required',
    ar: 'enabled (قيمة منطقية) مطلوب',
  },
  'inventory.mappingsObjectRequired': {
    fr: 'mappings (objet) requis',
    en: 'mappings (object) is required',
    ar: 'mappings (كائن) مطلوب',
  },
  'inventory.reasonRequired': {
    fr: 'Motif requis',
    en: 'Reason required',
    ar: 'السبب مطلوب',
  },
  'inventory.max500Orders': {
    fr: 'Maximum 500 commandes',
    en: 'Maximum 500 orders',
    ar: '500 طلب كحد أقصى',
  },
  'inventory.connectionNoStockRead': {
    fr: 'La connexion « {name} » ne permet pas de lire le stock (capability inventory.read).',
    en: 'The connection “{name}” cannot read stock (capability inventory.read).',
    ar: 'الاتصال «{name}» لا يسمح بقراءة المخزون (capability inventory.read).',
  },
  'inventory.catalogSyncUnsupported': {
    fr: 'Sync catalogue non supportée pour {provider}',
    en: 'Catalog sync not supported for {provider}',
    ar: 'مزامنة الكتالوج غير مدعومة لـ {provider}',
  },
  'inventory.catalogSyncNotImplemented': {
    fr: 'Sync catalogue non implémentée pour {provider}',
    en: 'Catalog sync not implemented for {provider}',
    ar: 'مزامنة الكتالوج غير مطبقة لـ {provider}',
  },
  'inventory.userNotInWorkspace': {
    fr: 'Utilisateur introuvable dans l’espace',
    en: 'User not found in this workspace',
    ar: 'المستخدم غير موجود في مساحة العمل',
  },
  'inventory.shopifyCompareOnly': {
    fr: 'Comparaison Shopify uniquement',
    en: 'Shopify comparison only',
    ar: 'المقارنة متاحة لـ Shopify فقط',
  },
  'wms.packCheckRequired': {
    fr: 'Vérification colisage requise (scannez tous les articles) avant Prêt à expédier',
    en: 'Packing check required (scan every item) before Ready to ship',
    ar: 'التحقق من التغليف مطلوب (امسح كل المنتجات) قبل «جاهز للشحن»',
  },
  'wms.enableForPackCheck': {
    fr: 'Activez le WMS pour la vérification colisage',
    en: 'Enable WMS for the packing check',
    ar: 'فعّل نظام إدارة المستودع للتحقق من التغليف',
  },
  'wms.packDisabledInParcelMode': {
    fr: 'Mode Colis prêts : on n’emballe jamais une commande. Utilisez Emballage (dotations) puis Étiquetage.',
    en: 'Ready-parcel mode: orders are never packed. Use Emballage (handouts) then Labelling.',
    ar: 'وضع الطرود الجاهزة: لا يُغلَّف أي طلب. استخدم التغليف (العُهد) ثم التوسيم.',
  },
  'wms.statusNotPackable': {
    fr: 'Statut {orderStatus} non éligible au colisage',
    en: 'Status {orderStatus} not eligible for packing',
    ar: 'الحالة {orderStatus} غير مؤهلة للتغليف',
  },
  'wms.noPhysicalLine': {
    fr: 'Aucune ligne physique à vérifier',
    en: 'No physical line to check',
    ar: 'لا يوجد سطر فعلي للتحقق',
  },
  'wms.packCheckNotFound': {
    fr: 'Vérification introuvable',
    en: 'Packing check not found',
    ar: 'التحقق غير موجود',
  },
  'wms.invalidMissingReason': {
    fr: 'Motif invalide (RUPTURE | DAMAGED | NOT_FOUND)',
    en: 'Invalid reason (RUPTURE | DAMAGED | NOT_FOUND)',
    ar: 'سبب غير صالح (RUPTURE | DAMAGED | NOT_FOUND)',
  },
  'wms.lineNotFound': {
    fr: 'Ligne introuvable',
    en: 'Line not found',
    ar: 'السطر غير موجود',
  },
  'wms.lineAlreadyComplete': {
    fr: 'Ligne déjà complète',
    en: 'Line already complete',
    ar: 'السطر مكتمل بالفعل',
  },
  'inventory.shopModeWarehousesAuto': {
    fr: 'En mode Boutique, les entrepôts sont créés automatiquement depuis les emplacements de la boutique. Utilisez « Resynchroniser les emplacements ».',
    en: 'In Shop mode, warehouses are created automatically from the shop locations. Use “Resync locations”.',
    ar: 'في وضع المتجر، تُنشأ المستودعات تلقائيًا من مواقع المتجر. استخدم «إعادة مزامنة المواقع».',
  },
  'inventory.resyncShopModeOnly': {
    fr: 'Resynchronisation disponible uniquement en mode Boutique',
    en: 'Resync is only available in Shop mode',
    ar: 'إعادة المزامنة متاحة فقط في وضع المتجر',
  },
  'inventory.warehouseListInvalid': {
    fr: 'Liste d’entrepôts incomplete ou invalide',
    en: 'Incomplete or invalid warehouse list',
    ar: 'قائمة المستودعات غير مكتملة أو غير صالحة',
  },
  'inventory.warehouseArchived': {
    fr: 'Entrepôt archivé — restaurez-le d’abord',
    en: 'Warehouse archived — restore it first',
    ar: 'المستودع مؤرشف — استعده أولًا',
  },
  'inventory.shopLocationDeleted': {
    fr: 'Emplacement boutique supprimé : réassignez les commandes ouvertes (changement d’entrepôt) avant de désactiver.',
    en: 'Shop location deleted: reassign open orders (change warehouse) before deactivating.',
    ar: 'تم حذف موقع المتجر: أعد إسناد الطلبات المفتوحة (تغيير المستودع) قبل التعطيل.',
  },
  'inventory.nameAddressFromShop': {
    fr: 'Nom et adresse viennent de la boutique — utilisez « Resynchroniser les emplacements ».',
    en: 'Name and address come from the shop — use “Resync locations”.',
    ar: 'الاسم والعنوان مصدرهما المتجر — استخدم «إعادة مزامنة المواقع».',
  },
  'inventory.noApplicableChange': {
    fr: 'Aucune modification applicable',
    en: 'No applicable change',
    ar: 'لا يوجد تعديل قابل للتطبيق',
  },
  'inventory.setOtherDefaultFirst': {
    fr: 'Désignez un autre entrepôt par défaut avant de retirer le statut défaut',
    en: 'Set another default warehouse before removing the default status',
    ar: 'عيّن مستودعًا افتراضيًا آخر قبل إزالة صفة الافتراضي',
  },
  'inventory.cannotArchiveDefault': {
    fr: 'Impossible d’archiver l’entrepôt par défaut — désignez un autre défaut d’abord',
    en: 'Cannot archive the default warehouse — set another default first',
    ar: 'لا يمكن أرشفة المستودع الافتراضي — عيّن مستودعًا افتراضيًا آخر أولًا',
  },
  'inventory.cannotArchiveReasons': {
    fr: 'Impossible d’archiver : {reasons}. Transférez le stock / libérez les réservations d’abord.',
    en: 'Cannot archive: {reasons}. Transfer the stock / release the reservations first.',
    ar: 'لا يمكن الأرشفة: {reasons}. انقل المخزون / حرّر الحجوزات أولًا.',
  },
  'wms.noLocation': {
    fr: 'Aucun emplacement',
    en: 'No location',
    ar: 'لا يوجد موقع',
  },
  'inventory.noVariant': {
    fr: 'Aucune variante',
    en: 'No variant',
    ar: 'لا يوجد متغير',
  },
  'wms.noStorageLocation': {
    fr: 'Aucun emplacement stockage',
    en: 'No storage location',
    ar: 'لا يوجد موقع تخزين',
  },
  'wms.nothingToPutAway': {
    fr: 'Rien à ranger',
    en: 'Nothing to put away',
    ar: 'لا شيء للتخزين',
  },
  'wms.putawayTaskNotFound': {
    fr: 'Tâche de rangement introuvable',
    en: 'Putaway task not found',
    ar: 'مهمة التخزين غير موجودة',
  },
  'wms.taskNotFound': {
    fr: 'Tâche introuvable',
    en: 'Task not found',
    ar: 'المهمة غير موجودة',
  },
  'wms.teamRangeInvalid': {
    fr: 'Période invalide (92 jours maximum)',
    en: 'Invalid period (92 days maximum)',
    ar: 'فترة غير صالحة (92 يومًا كحد أقصى)',
  },
  'wms.taskAlreadyClosed': {
    fr: 'Tâche déjà clôturée',
    en: 'Task already closed',
    ar: 'المهمة مغلقة بالفعل',
  },
  'wms.remainingToPutAway': {
    fr: 'Reste {remaining} à ranger',
    en: '{remaining} left to put away',
    ar: 'يتبقى {remaining} للتخزين',
  },
  'wms.locationsMissing': {
    fr: 'Emplacements manquants',
    en: 'Missing locations',
    ar: 'مواقع مفقودة',
  },
  'inventory.warehouseNotFoundEn': {
    fr: 'Warehouse not found',
    en: 'Warehouse not found',
    ar: 'المستودع غير موجود',
  },
  'wms.layoutNoDraft': {
    fr: 'No draft version',
    en: 'No draft version',
    ar: 'لا توجد نسخة مسودة',
  },
  'wms.layoutNoDraftToPublish': {
    fr: 'No draft to publish',
    en: 'No draft to publish',
    ar: 'لا توجد مسودة للنشر',
  },
  'wms.layoutZoneMissing': {
    fr: 'Zone {type} missing',
    en: 'Zone {type} missing',
    ar: 'المنطقة {type} مفقودة',
  },
  'wms.layoutVersionNotFound': {
    fr: 'Version not found',
    en: 'Version not found',
    ar: 'النسخة غير موجودة',
  },
  'wms.locationNotFoundEn': {
    fr: 'Location not found',
    en: 'Location not found',
    ar: 'الموقع غير موجود',
  },
  'wms.waveNotFoundEn': {
    fr: 'Wave not found',
    en: 'Wave not found',
    ar: 'الموجة غير موجودة',
  },
  'wms.unavailableOnWarehouse': {
    fr: 'WMS indisponible sur cet entrepôt (miroir / fulfillment)',
    en: 'WMS unavailable on this warehouse (mirror / fulfillment)',
    ar: 'نظام إدارة المستودع غير متاح في هذا المستودع (مرآة / تنفيذ خارجي)',
  },
  'wms.locationNotFound': {
    fr: 'Emplacement introuvable',
    en: 'Location not found',
    ar: 'الموقع غير موجود',
  },
  'wms.zoneNotFound': {
    fr: 'Zone introuvable',
    en: 'Zone not found',
    ar: 'المنطقة غير موجودة',
  },
  'wms.aisleRequired': {
    fr: 'Allée requise',
    en: 'Aisle required',
    ar: 'الممر مطلوب',
  },
  'wms.rangeTooLarge': {
    fr: 'Plage trop large',
    en: 'Range too large',
    ar: 'النطاق كبير جدًا',
  },
  'wms.sameLocations': {
    fr: 'Emplacements identiques',
    en: 'Same locations',
    ar: 'الموقعان متطابقان',
  },
  'wms.useTransferBetweenWarehouses': {
    fr: 'Déplacement inter-entrepôt : utiliser Transfert',
    en: 'Move between warehouses: use Transfer',
    ar: 'النقل بين المستودعات: استخدم التحويل',
  },
  'inventory.variantNotFound': {
    fr: 'Variante introuvable',
    en: 'Variant not found',
    ar: 'المتغير غير موجود',
  },
  'inventory.barcodeEmpty': {
    fr: 'Code-barres vide',
    en: 'Empty barcode',
    ar: 'الباركود فارغ',
  },
  'inventory.barcodeInUse': {
    fr: 'Code-barres déjà utilisé',
    en: 'Barcode already in use',
    ar: 'الباركود مستخدم بالفعل',
  },
  'wms.fifoLayersShort': {
    fr: 'Stock couche insuffisant pour FIFO (manque {remaining})',
    en: 'Not enough layered stock for FIFO ({remaining} missing)',
    ar: 'مخزون الطبقات غير كافٍ لـ FIFO (ينقص {remaining})',
  },
  'wms.locationsOff': {
    fr: 'Emplacements désactivés : activez « Emplacements (zones & casiers) » dans Réglages → Inventaire pour utiliser le rangement, les déplacements et le plan d’entrepôt',
    en: 'Locations are off: turn on « Locations (zones & bins) » in Settings → Inventory to use putaway, moves and the warehouse layout',
    ar: 'المواقع معطّلة: فعّل «المواقع (المناطق والخانات)» من الإعدادات ← المخزون لاستخدام الترتيب والنقل ومخطط المستودع',
  },
  'wms.enableForPicking': {
    fr: 'Activez le WMS (Réglages → Inventaire) pour la préparation',
    en: 'Enable WMS (Settings → Inventory) for picking',
    ar: 'فعّل نظام إدارة المستودع (الإعدادات ← المخزون) للتحضير',
  },
  'wms.fefoUnavailable': {
    fr: 'FEFO non disponible (Phase 5)',
    en: 'FEFO not available (Phase 5)',
    ar: 'FEFO غير متاح (المرحلة 5)',
  },
  'wms.pickingZoneMissing': {
    fr: 'Zone Préparation manquante',
    en: 'Picking zone missing',
    ar: 'منطقة التحضير مفقودة',
  },
  'wms.noEligibleOrder': {
    fr: 'Aucune commande éligible',
    en: 'No eligible order',
    ar: 'لا يوجد طلب مؤهل',
  },
  'wms.parcelModeLabelWavesOnly': {
    fr: 'En mode colis prêts, seules les vagues d’étiquettes sont autorisées',
    en: 'In ready-parcel mode, only label waves are allowed',
    ar: 'في وضع الطرود الجاهزة، يُسمح بموجات الملصقات فقط',
  },
  'wms.enableWaves': {
    fr: 'Activez les vagues de préparation dans les réglages',
    en: 'Enable picking waves in the settings',
    ar: 'فعّل موجات التحضير في الإعدادات',
  },
  'wms.waveNotFound': {
    fr: 'Vague introuvable',
    en: 'Wave not found',
    ar: 'الموجة غير موجودة',
  },
  'wms.waveClosed': {
    fr: 'Cette vague est terminée ou annulée',
    en: 'This wave is finished or cancelled',
    ar: 'هذه الموجة منتهية أو ملغاة',
  },
  'wms.waveAlreadyAssigned': {
    fr: 'Vague déjà prise par un autre préparateur',
    en: 'Wave already claimed by another picker',
    ar: 'الموجة مأخوذة من محضّر آخر',
  },
  'wms.waveLineNotFound': {
    fr: 'Ligne de vague introuvable',
    en: 'Wave line not found',
    ar: 'سطر الموجة غير موجود',
  },
  'wms.pickQtyExceeds': {
    fr: 'Quantité trop élevée (reste {remaining})',
    en: 'Quantity too high ({remaining} left)',
    ar: 'الكمية مرتفعة جداً (يتبقى {remaining})',
  },
  'wms.waveNoStock': {
    fr: 'Aucune commande de la sélection n’a pu être réservée en stock',
    en: 'No selected order could be reserved in stock',
    ar: 'تعذّر حجز مخزون لأي طلب من التحديد',
  },
  'wms.waveWrongKind': {
    fr: 'Action incompatible avec le type de vague',
    en: 'Action does not match this wave type',
    ar: 'الإجراء غير متوافق مع نوع الموجة',
  },
  'wms.wavePackEmpty': {
    fr: 'Plus de commande à emballer dans cette vague',
    en: 'No more orders to pack in this wave',
    ar: 'لا مزيد من الطلبات للتعبئة في هذه الموجة',
  },
  'wms.waveOrderNotInWave': {
    fr: 'Commande introuvable dans cette vague (scan étiquette)',
    en: 'Order not found in this wave (label scan)',
    ar: 'الطلب غير موجود في هذه الموجة (مسح الملصق)',
  },
  'wms.toteNotFound': {
    fr: 'Bac introuvable dans cette vague',
    en: 'Tote not found in this wave',
    ar: 'الصندوق غير موجود في هذه الموجة',
  },
  'wms.codeRequired': {
    fr: 'Code requis',
    en: 'Code required',
    ar: 'الرمز مطلوب',
  },
  'wms.productNotFoundForCode': {
    fr: 'Produit introuvable pour ce code',
    en: 'No product found for this code',
    ar: 'لا يوجد منتج لهذا الرمز',
  },
  'wms.pickTaskNotFound': {
    fr: 'Tâche de préparation introuvable',
    en: 'Picking task not found',
    ar: 'مهمة التحضير غير موجودة',
  },
  'wms.pickTaskTaken': {
    fr: 'Tâche déjà en cours chez un autre préparateur',
    en: 'Task already in progress with another picker',
    ar: 'المهمة قيد التنفيذ لدى محضّر آخر',
  },
  'wms.pickTaskClosed': {
    fr: 'Tâche de préparation déjà terminée',
    en: 'Picking task already finished',
    ar: 'مهمة التحضير منتهية بالفعل',
  },
  'wms.pickerNotEligible': {
    fr: 'Ce membre ne peut pas préparer dans cet entrepôt',
    en: 'This member cannot pick in this warehouse',
    ar: 'لا يمكن لهذا العضو التحضير في هذا المستودع',
  },
  'wms.remainingToPick': {
    fr: 'Reste {remaining} à préparer',
    en: '{remaining} left to pick',
    ar: 'يتبقى {remaining} للتحضير',
  },
  'wms.splitShipmentDisabled': {
    fr: 'Expédition partielle désactivée (Réglages → Inventaire → allowSplitShipment)',
    en: 'Partial shipment disabled (Settings → Inventory → allowSplitShipment)',
    ar: 'الشحن الجزئي معطل (الإعدادات ← المخزون ← allowSplitShipment)',
  },
  'inventory.wmsAfterLeadModeOnly': {
    fr: 'WMS disponible uniquement en mode stock After Lead (pas en mode Boutique)',
    en: 'WMS is only available in After Lead stock mode (not in Shop mode)',
    ar: 'نظام إدارة المستودع متاح فقط في وضع مخزون After Lead (وليس في وضع المتجر)',
  },
  'inventory.fefoPhase5': {
    fr: 'FEFO disponible en Phase 5 — utilisez FIFO',
    en: 'FEFO available in Phase 5 — use FIFO',
    ar: 'FEFO متاح في المرحلة 5 — استخدم FIFO',
  },
  'inventory.qcAlertHoursInvalid': {
    fr: 'qcAlertHours invalide (1 à 720)',
    en: 'Invalid qcAlertHours (1 to 720)',
    ar: 'قيمة qcAlertHours غير صالحة (من 1 إلى 720)',
  },
  'inventory.initialStageNotFound': {
    fr: 'Étape initiale introuvable ou désactivée',
    en: 'Initial stage not found or disabled',
    ar: 'المرحلة الأولية غير موجودة أو معطلة',
  },
  'inventory.invalidDefaultDeliveryFee': {
    fr: 'Frais de livraison par défaut invalides',
    en: 'Invalid default delivery fee',
    ar: 'رسوم التوصيل الافتراضية غير صالحة',
  },
  'inventory.masterConnectionRequired': {
    fr: 'masterConnectionId requis pour le mode Boutique',
    en: 'masterConnectionId is required for Shop mode',
    ar: 'masterConnectionId مطلوب لوضع المتجر',
  },
  'inventory.connectionNotFound': {
    fr: 'Connexion introuvable',
    en: 'Connection not found',
    ar: 'الاتصال غير موجود',
  },
  'inventory.ownerAdminOnly': {
    fr: 'Réservé au propriétaire / admin',
    en: 'Owner / admin only',
    ar: 'مخصص للمالك / المسؤول',
  },
  'inventory.agentsCannotArchive': {
    fr: 'Les agents ne peuvent pas archiver',
    en: 'Agents cannot archive',
    ar: 'لا يمكن للوكلاء الأرشفة',
  },
  'inventory.productNotFound': {
    fr: 'Produit introuvable',
    en: 'Product not found',
    ar: 'المنتج غير موجود',
  },
  'inventory.agentsCannotEditProducts': {
    fr: 'Les agents ne peuvent pas modifier les produits',
    en: 'Agents cannot edit products',
    ar: 'لا يمكن للوكلاء تعديل المنتجات',
  },
  'inventory.agentsCannotEditVariants': {
    fr: 'Les agents ne peuvent pas modifier les variantes',
    en: 'Agents cannot edit variants',
    ar: 'لا يمكن للوكلاء تعديل المتغيرات',
  },
  'inventory.skuInUse': {
    fr: 'SKU déjà utilisé par {product}',
    en: 'SKU already used by {product}',
    ar: 'SKU مستخدم بالفعل في {product}',
  },
  'inventory.invalidPrice': {
    fr: 'Prix invalide',
    en: 'Invalid price',
    ar: 'سعر غير صالح',
  },
  'inventory.stockGeneralMissing': {
    fr: 'Emplacement STOCK-GENERAL manquant — appliquer la migration WMS',
    en: 'STOCK-GENERAL location missing — apply the WMS migration',
    ar: 'الموقع STOCK-GENERAL مفقود — طبّق ترحيل نظام إدارة المستودع',
  },
  'inventory.agentsCannotLink': {
    fr: 'Les agents ne peuvent pas lier les produits',
    en: 'Agents cannot link products',
    ar: 'لا يمكن للوكلاء ربط المنتجات',
  },
  'inventory.mappingNotFound': {
    fr: 'Mapping introuvable',
    en: 'Mapping not found',
    ar: 'الربط غير موجود',
  },
  'inventory.bundleEmpty': {
    fr: 'Ajoutez au moins un composant au kit',
    en: 'Add at least one component to the kit',
    ar: 'أضف مكوّناً واحداً على الأقل للطقم',
  },
  'inventory.bundleSelf': {
    fr: 'Un kit ne peut pas se contenir lui-même',
    en: 'A kit cannot contain itself',
    ar: 'لا يمكن للطقم أن يحتوي نفسه',
  },
  'inventory.bundleNested': {
    fr: 'Un kit ne peut pas contenir un autre kit (« {title} »)',
    en: 'A kit cannot contain another kit ("{title}")',
    ar: 'لا يمكن للطقم أن يحتوي طقماً آخر («{title}»)',
  },
  'inventory.bundleSyncedReadonly': {
    fr: 'Composition synchronisée depuis Shopify — non modifiable ici',
    en: 'Composition synced from Shopify — not editable here',
    ar: 'تركيبة متزامنة من Shopify — غير قابلة للتعديل هنا',
  },
  'inventory.componentInKit': {
    fr: '« {title} » entre dans le kit « {kit} » — retirez-le du kit avant de le supprimer',
    en: '"{title}" is used in kit "{kit}" — remove it from the kit before deleting',
    ar: '«{title}» مستخدم في الطقم «{kit}» — أزله من الطقم قبل الحذف',
  },
  'inventory.undefinedKit': {
    fr: 'Pack non configuré — définissez la composition de « {title} » avant de confirmer ou de préparer',
    en: 'Pack not configured — define the composition of "{title}" before confirming or preparing',
    ar: 'الطقم غير مُعدّ — عرّف تركيبة «{title}» قبل التأكيد أو التحضير',
  },
  'inventory.bundleZeroQty': {
    fr: 'Chaque composant du kit doit avoir une quantité d’au moins 1',
    en: 'Each kit component must have a quantity of at least 1',
    ar: 'يجب أن تكون كمية كل مكوّن في الطقم 1 على الأقل',
  },
  'inventory.kitOpenOrders': {
    fr: 'Cette composition est utilisée par {count} commande(s) ouverte(s). Choisissez si elle s’applique aussi à ces commandes.',
    en: 'This composition is used by {count} open order(s). Choose whether it also applies to those orders.',
    ar: 'هذه التركيبة مستخدمة في {count} طلب(ات) مفتوحة. اختر إن كانت تُطبَّق أيضاً على تلك الطلبات.',
  },
  'inventory.componentNotFound': {
    fr: 'Composant introuvable: {id}',
    en: 'Component not found: {id}',
    ar: 'المكوّن غير موجود: {id}',
  },
  'wms.missingReasonRequired': {
    fr: 'Articles manquants — indiquez un motif (rupture, endommagé, introuvable)',
    en: 'Missing items — give a reason (out of stock, damaged, not found)',
    ar: 'منتجات ناقصة — حدّد السبب (نفاد، تالف، غير موجود)',
  },
  'inventory.importSkuMissing': {
    fr: 'SKU manquant',
    en: 'Missing SKU',
    ar: 'SKU مفقود',
  },
  'inventory.importPriceUnreadable': {
    fr: 'Prix illisible : « {price} »',
    en: 'Unreadable price: “{price}”',
    ar: 'سعر غير مقروء: «{price}»',
  },
  'inventory.importPriceNegative': {
    fr: 'Prix négatif',
    en: 'Negative price',
    ar: 'سعر سالب',
  },
  'inventory.importSkuAmbiguous': {
    fr: 'SKU « {sku} » partagé par plusieurs articles : résolvez le conflit SKU avant d’importer',
    en: 'SKU “{sku}” is shared by several items: resolve the SKU conflict before importing',
    ar: 'SKU «{sku}» مشترك بين عدة منتجات: عالج تعارض SKU قبل الاستيراد',
  },
  'inventory.importNameMissing': {
    fr: 'Nom du produit manquant pour un nouveau SKU',
    en: 'Product name missing for a new SKU',
    ar: 'اسم المنتج مفقود لـ SKU جديد',
  },
  'handout.notFound': {
    fr: 'Dotation introuvable',
    en: 'Handout not found',
    ar: 'العهدة غير موجودة',
  },
  'handout.closed': {
    fr: 'Cette dotation est clôturée',
    en: 'This handout is closed',
    ar: 'هذه العهدة مغلقة',
  },
  'handout.notYours': {
    fr: 'Vous ne pouvez déclarer que sur votre propre dotation',
    en: 'You can only declare on your own handout',
    ar: 'يمكنك التصريح على عهدتك فقط',
  },
  'handout.workerNotFound': {
    fr: 'Préparateur introuvable dans cette équipe',
    en: 'Worker not found in this team',
    ar: 'المحضّر غير موجود في هذا الفريق',
  },
  'handout.otherWarehouse': {
    fr: '{worker} a déjà une dotation ouverte sur un autre entrepôt',
    en: '{worker} already has an open handout in another warehouse',
    ar: 'لدى {worker} عهدة مفتوحة في مستودع آخر',
  },
  'handout.notHeld': {
    fr: '{sku} : {worker} n’a que {held} en main (demandé {qty})',
    en: '{sku}: {worker} only holds {held} ({qty} requested)',
    ar: '{sku}: لدى {worker} {held} فقط (المطلوب {qty})',
  },
  'handout.physicalShort': {
    fr: '{sku} : seulement {available} sur l’emplacement {location} (demandé {qty})',
    en: '{sku}: only {available} at location {location} ({qty} requested)',
    ar: '{sku}: {available} فقط في الموقع {location} (المطلوب {qty})',
  },
  'stockCount.badLocation': {
    fr: 'Cet emplacement ne se compte pas ici (colis scannés, colis prêts ou dotation en cours).',
    en: 'This location cannot be counted here (scanned parcels, ready bags or an open dotation).',
    ar: 'لا يمكن جرد هذا الموقع هنا (طرود ممسوحة أو طرود جاهزة أو تزويد مفتوح).',
  },
  'stockCount.belowBlocked': {
    fr: '{location} : au moins {blocked} unité(s) en contrôle qualité / endommagées sont sur cet emplacement. Traitez-les d’abord.',
    en: '{location}: at least {blocked} unit(s) in quality control / damaged are at this location. Handle them first.',
    ar: '{location}: توجد {blocked} وحدة على الأقل قيد مراقبة الجودة / تالفة في هذا الموقع. عالجها أولاً.',
  },
  'stockCount.bagsBelowReserved': {
    fr: '{name} : {reserved} colis sont réservés pour des commandes, le comptage ne peut pas descendre en dessous.',
    en: '{name}: {reserved} bag(s) are reserved for orders, the count cannot go below that.',
    ar: '{name}: {reserved} طرد محجوز لطلبات، لا يمكن أن يقل الجرد عن ذلك.',
  },
  'handout.takesReserved': {
    fr: '{sku} : {reserved} unité(s) réservée(s) pour des commandes seraient prises (libres : {free}, demandé {qty}). Continuer ?',
    en: '{sku}: {reserved} unit(s) reserved for orders would be taken ({free} free, {qty} requested). Continue?',
    ar: '{sku}: سيتم أخذ {reserved} وحدة محجوزة لطلبات ({free} متاحة، المطلوب {qty}). هل تريد المتابعة؟',
  },
  'handout.planTooBig': {
    fr: '{sku} : la répartition par format ({planned}) dépasse la quantité remise ({qty})',
    en: '{sku}: the split by format ({planned}) exceeds the quantity handed out ({qty})',
    ar: '{sku}: التوزيع حسب الصيغة ({planned}) يتجاوز الكمية المسلّمة ({qty})',
  },
  'handout.planBadFormat': {
    fr: '{sku} : le format ×{size} n’existe pas pour ce produit',
    en: '{sku}: format ×{size} does not exist for this product',
    ar: '{sku}: الصيغة ×{size} غير موجودة لهذا المنتج',
  },
  'handout.gapReasonRequired': {
    fr: 'Écart de {missing} unité(s) : choisissez un motif (perdu, à recompter ou autre)',
    en: 'Gap of {missing} unit(s): choose a reason (lost, to recount or other)',
    ar: 'فرق {missing} وحدة: اختر السبب (مفقود، يُعاد عدّه أو آخر)',
  },
  'handout.noteRequired': {
    fr: 'Écart de {missing} unité(s) : une note est obligatoire pour clôturer',
    en: 'Gap of {missing} unit(s): a note is required to close',
    ar: 'فرق {missing} وحدة: الملاحظة إلزامية للإغلاق',
  },
  'handout.badLocation': {
    fr: 'Emplacement invalide pour cette opération',
    en: 'Invalid location for this operation',
    ar: 'موقع غير صالح لهذه العملية',
  },
  'handout.damageReasonRequired': {
    fr: 'Motif de casse obligatoire',
    en: 'Damage reason is required',
    ar: 'سبب التلف إلزامي',
  },
  'handout.photoInvalid': {
    fr: 'Photo invalide (JPEG, PNG ou WebP, 5 Mo max)',
    en: 'Invalid photo (JPEG, PNG or WebP, 5 MB max)',
    ar: 'صورة غير صالحة (JPEG أو PNG أو WebP، 5 ميغابايت كحد أقصى)',
  },
  'handout.kitNotPhysical': {
    fr: 'Un pack n’est pas un produit physique : remettez ses composants',
    en: 'A pack is not a physical product: hand out its components',
    ar: 'الباقة ليست منتجًا ماديًا: سلّم مكوّناتها',
  },
  'handout.kitUnconfigured': {
    fr: 'Un pack n’est pas un produit physique : remettez ses composants. Configurez le kit d’abord.',
    en: 'A pack is not a physical product: hand out its components. Configure the kit first.',
    ar: 'الباقة ليست منتجًا ماديًا: سلّم مكوّناتها. عرّف الطقم أولاً.',
  },
  'handout.packPlanShort': {
    fr: '{sku} : il manque {missing} pour les colis prévus ({needed} nécessaires, {qty} remis)',
    en: '{sku}: {missing} short for the planned parcels ({needed} needed, {qty} handed out)',
    ar: '{sku}: ينقص {missing} للطرود المخططة ({needed} مطلوبة، {qty} مسلّمة)',
  },
  'prepack.templateNotFound': {
    fr: 'Sac introuvable',
    en: 'Bag not found',
    ar: 'الكيس غير موجود',
  },
  'prepack.templateExists': {
    fr: 'Ce format de sac existe déjà ({name})',
    en: 'This bag format already exists ({name})',
    ar: 'صيغة الكيس هذه موجودة مسبقًا ({name})',
  },
  'prepack.templateInactive': {
    fr: 'Format de sac archivé',
    en: 'Bag format is archived',
    ar: 'صيغة الكيس مؤرشفة',
  },
  'prepack.templateEmpty': {
    fr: 'Ajoutez au moins un produit au sac',
    en: 'Add at least one product to the bag',
    ar: 'أضف منتجًا واحدًا على الأقل إلى الكيس',
  },
  'prepack.templateMixedOnly': {
    fr: 'Un colis mixte contient au moins deux produits. Les sacs d’un seul produit suivent ses offres de quantité.',
    en: 'A mixed bag holds at least two products. Single-product bags follow the product’s quantity offers.',
    ar: 'الطرد المختلط يحتوي على منتجين على الأقل. أكياس المنتج الواحد تتبع عروض الكمية الخاصة به.',
  },
  'prepack.notEnoughParcels': {
    fr: 'Seulement {free} sac(s) prêt(s) libre(s) pour {name}',
    en: 'Only {free} free ready bag(s) for {name}',
    ar: '{free} أكياس جاهزة متاحة فقط لـ {name}',
  },
  'prepack.bagsAtCarrier': {
    fr: 'Le colis est déjà chez le livreur : enregistrez son retour au lieu d’annuler.',
    en: 'The parcel is already with the courier: record its return instead of cancelling.',
    ar: 'الطرد لدى الموصّل بالفعل: سجّل إرجاعه بدلاً من الإلغاء.',
  },
  'prepack.carrierCancelFailed': {
    fr: 'Impossible d’annuler le colis chez le livreur ({error}). Annulez-le chez lui puis réessayez.',
    en: 'Could not cancel the parcel at the courier ({error}). Cancel it there, then try again.',
    ar: 'تعذّر إلغاء الطرد لدى الموصّل ({error}). ألغه لديها ثم أعد المحاولة.',
  },
  'etiquetage.unknownLabel': {
    fr: 'Étiquette inconnue : {label}',
    en: 'Unknown label: {label}',
    ar: 'ملصق غير معروف: {label}',
  },
  'etiquetage.scanIntigoNid': {
    fr: '{ref} est chez Intigo : scannez le NID du bordereau Intigo, pas un code After Lead.',
    en: '{ref} is with Intigo: scan the NID on the Intigo bordereau, not an After Lead code.',
    ar: '{ref} لدى Intigo: امسح رقم NID على بوليصة Intigo، وليس رمز After Lead.',
  },
  'etiquetage.alreadyReady': {
    fr: '{ref} est déjà prête à expédier',
    en: '{ref} is already ready to ship',
    ar: '{ref} جاهز للشحن مسبقًا',
  },
  'etiquetage.batchBusy': {
    fr: 'Impossible de créer le lot d’impression, réessayez',
    en: 'Could not create the print batch, try again',
    ar: 'تعذّر إنشاء دفعة الطباعة، أعد المحاولة',
  },
  'etiquetage.noReservedBags': {
    fr: 'Aucun sac réservé pour {ref} — rien à scanner',
    en: 'No reserved bags for {ref} — nothing to scan',
    ar: 'لا أكياس محجوزة لـ {ref} — لا شيء للمسح',
  },
  'etiquetage.wrongBag': {
    fr: 'Ce sac ne correspond pas à {ref} (attendu : {expected})',
    en: 'This bag does not match {ref} (expected: {expected})',
    ar: 'هذا الكيس لا يطابق {ref} (المتوقع: {expected})',
  },
  'prepack.wrongParcel': {
    fr: 'Ce sac ne correspond pas à la commande (attendu : {expected})',
    en: 'This bag does not match the order (expected: {expected})',
    ar: 'هذا الكيس لا يطابق الطلب (المتوقع: {expected})',
  },
  'prepack.notMatching': {
    fr: 'Cette commande ne correspond pas au sac {name}',
    en: 'This order does not match bag {name}',
    ar: 'هذا الطلب لا يطابق الكيس {name}',
  },
  'prepack.alreadyPicked': {
    fr: 'La préparation de cette commande a déjà commencé : terminez-la normalement',
    en: 'Picking for this order has already started: finish it normally',
    ar: 'بدأ تحضير هذا الطلب: أكمله بالطريقة العادية',
  },
  'inventory.reservationModeInvalid': {
    fr: 'Mode de réservation invalide',
    en: 'Invalid reservation mode',
    ar: 'وضع الحجز غير صالح',
  },
  'inventory.wmsOffNeedsConsolidation': {
    fr: 'Du stock est encore rangé en casiers ou des tâches de rangement / préparation sont ouvertes : désactivez les emplacements depuis Réglages › Entrepôt pour tout regrouper en Stock général.',
    en: 'Stock is still stored in bins or putaway / picking tasks are open: turn locations off from Settings › Warehouse to consolidate everything into General stock.',
    ar: 'لا يزال هناك مخزون في الرفوف أو مهام ترتيب / تحضير مفتوحة: عطّل المواقع من الإعدادات › المستودع لدمج كل شيء في المخزون العام.',
  },
  'inventory.reservationModeJobBusy': {
    fr: 'Un basculement de mode est déjà en cours. Réessayez quand il sera terminé.',
    en: 'A mode switch is already running. Retry when it finishes.',
    ar: 'تبديل الوضع جارٍ بالفعل. أعد المحاولة عند انتهائه.',
  },
  'inventory.reservationFate.shelfToParcel': {
    fr: 'Les commandes avec stock rayon réservé : on libère la réservation rayon, puis on réserve des colis prêts. Sans colis libre → statut « Attente colis » (le stock rayon n’est plus bloqué).',
    en: 'Orders with shelf stock reserved: shelf holds are released, then ready parcels are reserved. If none are free → “Awaiting parcel” (shelf stock is no longer held).',
    ar: 'الطلبات بمحجوز رف: يُحرَّر حجز الرف ثم يُحجز طرد جاهز. إن لم يتوفر → «بانتظار طرد» (المخزون على الرف لم يعد محجوزًا).',
  },
  'inventory.reservationFate.parcelToShelf': {
    fr: 'Les commandes avec colis réservés : on libère les colis, puis on réserve à nouveau sur le rayon. Sans stock → « Attente stock ».',
    en: 'Orders with reserved parcels: parcels are released, then shelf stock is reserved again. If short → “Awaiting stock”.',
    ar: 'الطلبات بطرود محجوزة: تُحرَّر الطرود ثم يُحجز مخزون الرف. إن نقص → «بانتظار مخزون».',
  },
  'inventory.reservationFate.picksCancel': {
    fr: 'Les tâches de picking ouvertes seront annulées : en mode colis prêts on ne prépare plus commande par commande.',
    en: 'Open pick tasks will be cancelled: ready-parcel mode no longer picks per order.',
    ar: 'ستُلغى مهام التحضير المفتوحة: وضع الطرود الجاهزة لا يجهّز طلبًا بطلب.',
  },
  'inventory.reservationFate.picksKeep': {
    fr: 'Les tâches de picking restent ; le flux classique reprend.',
    en: 'Pick tasks stay; classic flow resumes.',
    ar: 'تبقى مهام التحضير؛ يعود المسار الكلاسيكي.',
  },
  'inventory.reservationFate.missingTemplates': {
    fr: 'Les sacs manquants (Unité, ×2, ×3…) se créent automatiquement à la 1ʳᵉ dotation (1 produit = 1 sac). Le basculement n’est pas bloqué.',
    en: 'Missing bags (Unit, ×2, ×3…) are created automatically on the first handout (1 product = 1 bag). The switch is not blocked.',
    ar: 'تُنشأ الأكياس الناقصة (وحدة، ×2، ×3…) تلقائيًا عند أول تسليم (منتج واحد = كيس واحد). التبديل غير محظور.',
  },
  'inventory.missingPackTemplate': {
    fr: 'Aucun sac prêt défini pour ce produit',
    en: 'No ready bag defined for this product',
    ar: 'لا يوجد كيس جاهز محدد لهذا المنتج',
  },
  'prepack.partialReserve': {
    fr: 'Colis manquants : {detail}',
    en: 'Missing parcels: {detail}',
    ar: 'طرود ناقصة: {detail}',
  },
  'inventory.offerBaseInvalid': {
    fr: 'Base invalide : choisissez un article physique de ce même produit (ni une offre, ni un pack).',
    en: 'Invalid base: pick a physical item of the same product (not an offer, not a pack).',
    ar: 'أساس غير صالح: اختر قطعة فعلية من المنتج نفسه (ليست عرضاً ولا باقة).',
  },
  'inventory.offerQuantityInvalid': {
    fr: 'Quantité invalide : entre 1 et {max}.',
    en: 'Invalid quantity: between 1 and {max}.',
    ar: 'كمية غير صالحة: بين 1 و{max}.',
  },
  'inventory.offerOpenOrders': {
    fr: '{count} commande(s) en cours réservent ces variantes ({numbers}). Terminez-les ou annulez-les avant de changer les offres.',
    en: '{count} open order(s) hold stock on these variants ({numbers}). Finish or cancel them before changing the offers.',
    ar: '{count} طلب(ات) جارية تحجز مخزون هذه المتغيّرات ({numbers}). أنهِها أو ألغِها قبل تغيير العروض.',
  },
  'inventory.unitsOpenOrders': {
    fr: '{count} commande(s) en cours réservent déjà du stock pour cette variante de la boutique ({numbers}). Terminez-les ou annulez-les avant de confirmer le multiplicateur.',
    en: '{count} open order(s) already hold stock for this shop variant ({numbers}). Finish or cancel them before confirming the multiplier.',
    ar: '{count} طلب(ات) جارية تحجز مخزوناً لهذا المتغيّر في المتجر ({numbers}). أنهِها أو ألغِها قبل تأكيد المضاعِف.',
  },
  'inventory.unitsAlreadySet': {
    fr: 'Cette variante de la boutique est déjà confirmée à ×{n} unités. Elle ne peut pas être modifiée ici.',
    en: 'This shop variant is already confirmed at ×{n} units. It cannot be changed here.',
    ar: 'تم تأكيد هذا المتغيّر في المتجر مسبقاً على ×{n} وحدة. لا يمكن تعديله هنا.',
  },
  'inventory.offerNotAnOffer': {
    fr: 'Cette variante n’est pas une offre de quantité.',
    en: 'This variant is not a quantity offer.',
    ar: 'هذا المتغيّر ليس عرض كمية.',
  },
  'inventory.offerIsPack': {
    fr: 'Cette variante est un pack commercial : elle ne peut pas devenir une offre de quantité.',
    en: 'This variant is a commercial pack: it cannot become a quantity offer.',
    ar: 'هذا المتغيّر باقة تجارية: لا يمكن أن يصبح عرض كمية.',
  },
  'inventory.offerPrepackStock': {
    fr: 'Des colis prêts existent pour cette variante : défaites-les avant de la convertir en offre.',
    en: 'Ready parcels exist for this variant: unpack them before converting it to an offer.',
    ar: 'توجد طرود جاهزة لهذا المتغيّر: فكّها قبل تحويله إلى عرض.',
  },
  'inventory.offerHasNoStock': {
    fr: '« {title} » est une offre de quantité : elle n’a pas de stock propre. Utilisez l’article de base.',
    en: '"{title}" is a quantity offer: it has no stock of its own. Use the base item.',
    ar: '«{title}» عرض كمية: ليس له مخزون خاص. استخدم القطعة الأساسية.',
  },
  'inventory.offerEditViaOffers': {
    fr: 'Cette variante est une offre de quantité : réglez sa base et sa quantité dans « Offres de quantité ».',
    en: 'This variant is a quantity offer: set its base and quantity in "Quantity offers".',
    ar: 'هذا المتغيّر عرض كمية: اضبط أساسه وكميته في «عروض الكمية».',
  },
  'internalRelease.notFound': {
    fr: 'Sortie interne introuvable',
    en: 'Internal release not found',
    ar: 'الإخراج الداخلي غير موجود',
  },
  'internalRelease.invalid': {
    fr: 'Vérifiez le bénéficiaire, le motif et les produits',
    en: 'Check the beneficiary, reason and products',
    ar: 'تحقق من المستفيد والسبب والمنتجات',
  },
  'internalRelease.badStatus': {
    fr: 'Cette action n’est pas possible dans l’état actuel',
    en: 'This action is not possible in the current status',
    ar: 'هذا الإجراء غير ممكن في الحالة الحالية',
  },
  'internalRelease.selfApprove': {
    fr: 'Vous ne pouvez pas approuver votre propre demande',
    en: 'You cannot approve your own request',
    ar: 'لا يمكنك الموافقة على طلبك الخاص',
  },
  'internalRelease.stockShort': {
    fr: 'Stock insuffisant pour approuver cette sortie',
    en: 'Not enough stock to approve this release',
    ar: 'المخزون غير كافٍ للموافقة على هذا الإخراج',
  },
  'internalRelease.loanDueRequired': {
    fr: 'Indiquez la date de retour du prêt',
    en: 'Enter the loan return date',
    ar: 'أدخل تاريخ إرجاع الإعارة',
  },
  'internalRelease.carrierAddress': {
    fr: 'Gouvernorat, délégation et adresse sont obligatoires pour une livraison',
    en: 'Governorate, delegation and address are required for a delivery',
    ar: 'الولاية والمعتمدية والعنوان إلزامية للتوصيل',
  },
  'internalRelease.fileInvalid': {
    fr: 'Fichier invalide (image ou PDF, 5 Mo max.)',
    en: 'Invalid file (image or PDF, 5 MB max.)',
    ar: 'ملف غير صالح (صورة أو PDF، 5 ميغابايت كحد أقصى)',
  },
  'internalRelease.signRequired': {
    fr: 'Indiquez le nom du signataire',
    en: 'Enter the signer name',
    ar: 'أدخل اسم الموقّع',
  },
  'orders.unblock.notBlocked': {
    fr: 'Cette commande n’est pas bloquée',
    en: 'This order is not blocked',
    ar: 'هذا الطلب غير معلّق',
  },
  'orders.unblock.reasonRequired': {
    fr: 'Indiquez la raison',
    en: 'Enter a reason',
    ar: 'أدخل السبب',
  },
  'orders.unblock.templateRequired': {
    fr: 'Choisissez un format de colis',
    en: 'Pick a pack format',
    ar: 'اختر صيغة الطرد',
  },
  'orders.unblock.stillBlocked': {
    fr: 'La commande reste bloquée : {reason}',
    en: 'The order is still blocked: {reason}',
    ar: 'الطلب ما زال معلّقاً: {reason}',
  },
  'orders.unblock.shelfShort': {
    fr: 'Stock rayon insuffisant pour préparer sans colis prêt',
    en: 'Not enough shelf stock to prepare without a ready parcel',
    ar: 'مخزون الرف غير كافٍ للتحضير دون طرد جاهز',
  },
  'orders.unblock.agentForbidden': {
    fr: 'Les agents ne peuvent pas débloquer une commande',
    en: 'Agents cannot unblock an order',
    ar: 'لا يمكن للوكلاء إلغاء تعليق الطلب',
  },
} as const
