/** API messages (APPS_API_MESSAGES): `code` -> FR/EN/AR, merged into API_MESSAGES. */
export const APPS_API_MESSAGES = {
  'apps.platformAccessRequired': {
    fr: 'Accès plateforme requis',
    en: 'Platform access required',
    ar: 'الوصول إلى المنصة مطلوب',
  },
  'apps.tenantsManageRequired': {
    fr: 'TENANTS_MANAGE requis',
    en: 'TENANTS_MANAGE required',
    ar: 'TENANTS_MANAGE مطلوب',
  },
  'apps.usePlatformShopifyRegister': {
    fr: 'Utilisez POST /platform/apps/shopify/register (console After Lead)',
    en: 'Use POST /platform/apps/shopify/register (After Lead console)',
    ar: 'استخدم POST /platform/apps/shopify/register (وحدة تحكم After Lead)',
  },
  'apps.webhookSecretModeUnavailable': {
    fr: 'Mode webhook secret indisponible en production',
    en: 'Webhook secret mode unavailable in production',
    ar: 'وضع سر الويب هوك غير متاح في الإنتاج',
  },
  'apps.reconnectShopifyOnly': {
    fr: 'Réconnexion disponible uniquement pour Shopify',
    en: 'Reconnect is only available for Shopify',
    ar: 'إعادة الاتصال متاحة لـ Shopify فقط',
  },
  'apps.shopifyNotEligibleReconnect': {
    fr: 'Connexion Shopify non éligible à la reconnexion',
    en: 'Shopify connection not eligible for reconnect',
    ar: 'اتصال Shopify غير مؤهل لإعادة الاتصال',
  },
  'apps.installUrlShopifyOnly': {
    fr: 'Install URL disponible uniquement pour Shopify',
    en: 'Install URL is only available for Shopify',
    ar: 'رابط التثبيت متاح لـ Shopify فقط',
  },
  'apps.connectionNotPendingInstall': {
    fr: 'La connexion n’est plus en attente d’installation',
    en: 'Connection is no longer pending installation',
    ar: 'الاتصال لم يعد بانتظار التثبيت',
  },
  'apps.cannotRegenInstallLink': {
    fr: 'Impossible de régénérer le lien d’installation',
    en: 'Cannot regenerate the install link',
    ar: 'تعذّر إعادة إنشاء رابط التثبيت',
  },
  'apps.shopifyDomainRequired': {
    fr: 'Domaine boutique Shopify requis',
    en: 'Shopify shop domain required',
    ar: 'نطاق متجر Shopify مطلوب',
  },
  'apps.webhookSecretDevRequired': {
    fr: 'webhookSecret requis en mode dev',
    en: 'webhookSecret required in dev mode',
    ar: 'webhookSecret مطلوب في وضع التطوير',
  },
  'apps.shopifyClientCredsRequired': {
    fr: 'clientId et clientSecret Shopify requis',
    en: 'Shopify clientId and clientSecret required',
    ar: 'clientId و clientSecret لـ Shopify مطلوبان',
  },
  'apps.shopifyClientCredsMissing': {
    fr: 'Client ID / secret manquants pour cette boutique',
    en: 'Client ID / secret missing for this shop',
    ar: 'معرّف العميل / السر مفقود لهذا المتجر',
  },
  'apps.reauthShopifyOnlyShort': {
    fr: 'Ré-autorisation Shopify uniquement',
    en: 'Shopify re-authorization only',
    ar: 'إعادة التفويض لـ Shopify فقط',
  },
  'apps.oauthCallbackIncomplete': {
    fr: 'Callback OAuth incomplet',
    en: 'Incomplete OAuth callback',
    ar: 'استدعاء OAuth غير مكتمل',
  },
  'apps.oauthStateInvalid': {
    fr: 'État OAuth invalide',
    en: 'Invalid OAuth state',
    ar: 'حالة OAuth غير صالحة',
  },
  'apps.oauthShopMismatch': {
    fr: 'Boutique OAuth incohérente',
    en: 'Inconsistent OAuth shop',
    ar: 'متجر OAuth غير متسق',
  },
  'apps.oauthProviderInvalid': {
    fr: 'Provider OAuth invalide',
    en: 'Invalid OAuth provider',
    ar: 'مزوّد OAuth غير صالح',
  },
  'apps.oauthStateUsedOrInvalid': {
    fr: 'État OAuth déjà utilisé ou invalide',
    en: 'OAuth state already used or invalid',
    ar: 'حالة OAuth مستخدمة أو غير صالحة',
  },
  'apps.credentialsMissing': {
    fr: 'Credentials manquants',
    en: 'Missing credentials',
    ar: 'بيانات الاعتماد مفقودة',
  },
  'apps.oauthHmacInvalid': {
    fr: 'HMAC OAuth invalide',
    en: 'Invalid OAuth HMAC',
    ar: 'HMAC لـ OAuth غير صالح',
  },
  'apps.shopifyTokenExchangeFailed': {
    fr: 'Échange token Shopify échoué',
    en: 'Shopify token exchange failed',
    ar: 'فشل تبادل رمز Shopify',
  },
  'apps.accessTokenMissing': {
    fr: 'access_token manquant',
    en: 'access_token missing',
    ar: 'access_token مفقود',
  },
  'apps.oauthStateSecretMissing': {
    fr: '{env} manquant — le serveur ne peut pas signer l’état OAuth.',
    en: '{env} missing — the server cannot sign OAuth state.',
    ar: '{env} مفقود — لا يمكن للخادم توقيع حالة OAuth.',
  },
  'apps.webhookDiagShopifyOnly': {
    fr: 'Diagnostic webhooks disponible uniquement pour Shopify',
    en: 'Webhook diagnostics only available for Shopify',
    ar: 'تشخيص الويب هوك متاح لـ Shopify فقط',
  },
  'apps.webhookVerifyShopifyOnly': {
    fr: 'Vérification webhooks disponible uniquement pour Shopify',
    en: 'Webhook verification only available for Shopify',
    ar: 'التحقق من الويب هوك متاح لـ Shopify فقط',
  },
  'apps.webhookReregisterShopifyOnly': {
    fr: 'Ré-enregistrement webhooks disponible uniquement pour Shopify',
    en: 'Webhook re-registration only available for Shopify',
    ar: 'إعادة تسجيل الويب هوك متاحة لـ Shopify فقط',
  },
  'apps.reauthShopifyOnly': {
    fr: 'Ré-autorisation disponible uniquement pour Shopify',
    en: 'Re-authorization only available for Shopify',
    ar: 'إعادة التفويض متاحة لـ Shopify فقط',
  },
  'apps.shopifyNotEligibleReauth': {
    fr: 'Connexion Shopify non éligible à la ré-autorisation',
    en: 'Shopify connection not eligible for re-authorization',
    ar: 'اتصال Shopify غير مؤهل لإعادة التفويض',
  },
  'apps.comingSoon': {
    fr: '{name} arrive bientôt',
    en: '{name} is coming soon',
    ar: '{name} قادم قريبًا',
  },
  'apps.wooCredsRequired': {
    fr: 'siteUrl, consumerKey et consumerSecret requis',
    en: 'siteUrl, consumerKey and consumerSecret required',
    ar: 'siteUrl و consumerKey و consumerSecret مطلوبة',
  },
  'apps.wooValidateFailed': {
    fr: 'Impossible de valider l’API WooCommerce',
    en: 'Could not validate the WooCommerce API',
    ar: 'تعذّر التحقق من واجهة WooCommerce',
  },
  'apps.unknownApp': {
    fr: 'App inconnue : {key}',
    en: 'Unknown app: {key}',
    ar: 'تطبيق غير معروف: {key}',
  },
  'apps.myshopifyDomainRequired': {
    fr: 'Indiquez un domaine se terminant par .myshopify.com',
    en: 'Enter a domain ending in .myshopify.com',
    ar: 'أدخل نطاقًا ينتهي بـ .myshopify.com',
  },
  'apps.invalidShopifyDomain': {
    fr: 'Domaine boutique Shopify invalide',
    en: 'Invalid Shopify shop domain',
    ar: 'نطاق متجر Shopify غير صالح',
  },
  'apps.requestsShopifyOnly': {
    fr: 'Les demandes ne s’appliquent qu’à Shopify',
    en: 'Requests only apply to Shopify',
    ar: 'الطلبات تنطبق على Shopify فقط',
  },
  'apps.shopCannotConnect': {
    fr: 'Cette boutique ne peut pas être connectée. Contactez le support.',
    en: 'This shop cannot be connected. Contact support.',
    ar: 'لا يمكن ربط هذا المتجر. تواصل مع الدعم.',
  },
  'apps.shopAlreadyConnected': {
    fr: 'Cette boutique est déjà connectée',
    en: 'This shop is already connected',
    ar: 'هذا المتجر متصل بالفعل',
  },
  'apps.requestAlreadyPending': {
    fr: 'Une demande est déjà en cours pour cette boutique',
    en: 'A request is already in progress for this shop',
    ar: 'هناك طلب قيد التنفيذ بالفعل لهذا المتجر',
  },
  'apps.noCancellableRequest': {
    fr: 'Aucune demande annulable',
    en: 'No cancellable request',
    ar: 'لا يوجد طلب قابل للإلغاء',
  },
  'apps.requestAlreadyReady': {
    fr: 'La demande est déjà prête — utilisez l’installation ou contactez le support',
    en: 'Request is already ready — use install or contact support',
    ar: 'الطلب جاهز بالفعل — استخدم التثبيت أو تواصل مع الدعم',
  },
  'apps.requestNotFound': {
    fr: 'Demande introuvable',
    en: 'Request not found',
    ar: 'الطلب غير موجود',
  },
  'apps.incompatibleStatus': {
    fr: 'Statut incompatible',
    en: 'Incompatible status',
    ar: 'حالة غير متوافقة',
  },
  'apps.requestAlreadyClosed': {
    fr: 'Demande déjà clôturée',
    en: 'Request already closed',
    ar: 'الطلب مغلق بالفعل',
  },
  'apps.requestNotEligibleRegister': {
    fr: 'Demande non éligible à l’enregistrement',
    en: 'Request not eligible for registration',
    ar: 'الطلب غير مؤهل للتسجيل',
  },
  'apps.clientIdSecretRequired': {
    fr: 'clientId et clientSecret requis',
    en: 'clientId and clientSecret required',
    ar: 'clientId و clientSecret مطلوبان',
  },
  'apps.regenOnlyWhenReady': {
    fr: 'Régénération disponible uniquement quand la demande est prête à installer',
    en: 'Regeneration only available when the request is ready to install',
    ar: 'إعادة الإنشاء متاحة فقط عندما يكون الطلب جاهزًا للتثبيت',
  },
  'apps.noConnectionForRequest': {
    fr: 'Aucune connexion liée à cette demande',
    en: 'No connection linked to this request',
    ar: 'لا يوجد اتصال مرتبط بهذا الطلب',
  },
  'apps.cannotCreateReconnectNoUser': {
    fr: 'Impossible de créer la demande de reconnexion — utilisateur manquant',
    en: 'Cannot create reconnect request — missing user',
    ar: 'تعذّر إنشاء طلب إعادة الاتصال — المستخدم مفقود',
  },
  'apps.cannotCreateReconnectLinkNoUser': {
    fr: 'Impossible de créer le lien de reconnexion — utilisateur manquant',
    en: 'Cannot create reconnect link — missing user',
    ar: 'تعذّر إنشاء رابط إعادة الاتصال — المستخدم مفقود',
  },
  'apps.connectionOtherWorkspace': {
    fr: 'Connexion appartenant à un autre espace',
    en: 'Connection belongs to another workspace',
    ar: 'الاتصال ينتمي إلى مساحة أخرى',
  },
  'apps.externalAccountLinkedOther': {
    fr: 'Ce compte externe est déjà lié à un autre espace.',
    en: 'This external account is already linked to another workspace.',
    ar: 'هذا الحساب الخارجي مرتبط بمساحة أخرى بالفعل.',
  },
  'apps.externalAccountOtherTenant': {
    fr: 'Compte externe déjà rattaché à un autre tenant.',
    en: 'External account already attached to another tenant.',
    ar: 'الحساب الخارجي مرتبط بمستأجر آخر بالفعل.',
  },
  'apps.receiptNotFound': {
    fr: 'Receipt introuvable',
    en: 'Receipt not found',
    ar: 'الإيصال غير موجود',
  },
  'apps.receiptRetryOnlyDeadFailed': {
    fr: 'Seuls les receipts DEAD ou FAILED peuvent être relancés',
    en: 'Only DEAD or FAILED receipts can be retried',
    ar: 'يمكن إعادة محاولة إيصالات DEAD أو FAILED فقط',
  },
  'apps.encryptedCredsInvalid': {
    fr: 'Credentials chiffrés invalides.',
    en: 'Invalid encrypted credentials.',
    ar: 'بيانات اعتماد مشفّرة غير صالحة.',
  },
  'apps.rawBodyMissing': {
    fr: 'Raw body manquant',
    en: 'Raw body missing',
    ar: 'النص الخام مفقود',
  },
  'apps.shopMissing': {
    fr: 'Shop manquant',
    en: 'Shop missing',
    ar: 'المتجر مفقود',
  },
  'apps.webhookSignatureInvalid': {
    fr: 'Signature webhook invalide',
    en: 'Invalid webhook signature',
    ar: 'توقيع الويب هوك غير صالح',
  },
  'apps.invalidSiteUrl': {
    fr: 'URL de site invalide',
    en: 'Invalid site URL',
    ar: 'رابط الموقع غير صالح',
  },
  'apps.siteUrlMustHttps': {
    fr: 'L’URL du site doit être en https',
    en: 'Site URL must use https',
    ar: 'يجب أن يكون رابط الموقع عبر https',
  },
  'apps.localUrlForbidden': {
    fr: 'URL locale interdite',
    en: 'Local URL forbidden',
    ar: 'الرابط المحلي ممنوع',
  },
  'apps.privateIpForbidden': {
    fr: 'Adresse IP privée interdite',
    en: 'Private IP address forbidden',
    ar: 'عنوان IP الخاص ممنوع',
  },
  'apps.reservedIpForbidden': {
    fr: 'Adresse IP réservée interdite',
    en: 'Reserved IP address forbidden',
    ar: 'عنوان IP المحجوز ممنوع',
  },
  'apps.unknownProvider': {
    fr: 'Provider inconnu',
    en: 'Unknown provider',
    ar: 'مزوّد غير معروف',
  },
  'apps.eventIdMissing': {
    fr: 'eventId manquant',
    en: 'eventId missing',
    ar: 'eventId مفقود',
  },
  'apps.installLinkInvalid': {
    fr: 'Lien d’installation invalide.',
    en: 'Invalid install link.',
    ar: 'رابط التثبيت غير صالح.',
  },
  'apps.installLinkExpiredOrInvalid': {
    fr: 'Lien expiré ou invalide. Contactez After Lead pour obtenir un nouveau lien d’installation.',
    en: 'Link expired or invalid. Contact After Lead for a new install link.',
    ar: 'الرابط منتهٍ أو غير صالح. تواصل مع After Lead للحصول على رابط تثبيت جديد.',
  },
  'apps.installLinkExpired': {
    fr: 'Lien expiré. Contactez After Lead pour obtenir un nouveau lien d’installation.',
    en: 'Link expired. Contact After Lead for a new install link.',
    ar: 'انتهت صلاحية الرابط. تواصل مع After Lead للحصول على رابط تثبيت جديد.',
  },
  'apps.requestNoLongerReady': {
    fr: 'Cette demande n’est plus prête à installer. Contactez After Lead.',
    en: 'This request is no longer ready to install. Contact After Lead.',
    ar: 'هذا الطلب لم يعد جاهزًا للتثبيت. تواصل مع After Lead.',
  },
  'apps.connectionNotFoundForRequest': {
    fr: 'Connexion introuvable pour cette demande.',
    en: 'Connection not found for this request.',
    ar: 'الاتصال غير موجود لهذا الطلب.',
  },
  'apps.cannotStartInstall': {
    fr: 'Impossible de démarrer l’installation',
    en: 'Cannot start the installation',
    ar: 'تعذّر بدء التثبيت',
  },
  'apps.reconnectNeedsTeam': {
    fr: 'Reconnexion à préparer par notre équipe',
    en: 'Reconnect to be prepared by our team',
    ar: 'إعادة الاتصال تُجهَّز من فريقنا',
  },
  'apps.shopifyParamsIncomplete': {
    fr: 'Paramètres Shopify incomplets (shop, hmac requis).',
    en: 'Incomplete Shopify parameters (shop, hmac required).',
    ar: 'معلمات Shopify غير مكتملة (shop و hmac مطلوبان).',
  },
  'apps.shopifyShopNotRegistered': {
    fr: 'Boutique « {shop} » non enregistrée. Demandez à After Lead d’enregistrer l’app Shopify pour ce domaine avant l’installation.',
    en: 'Shop “{shop}” is not registered. Ask After Lead to register the Shopify app for this domain before installing.',
    ar: 'المتجر «{shop}» غير مسجّل. اطلب من After Lead تسجيل تطبيق Shopify لهذا النطاق قبل التثبيت.',
  },
  'apps.shopifyHmacInvalid': {
    fr: 'HMAC Shopify invalide.',
    en: 'Invalid Shopify HMAC.',
    ar: 'HMAC لـ Shopify غير صالح.',
  },
  'apps.connectionCredsUnreadable': {
    fr: 'Credentials de connexion illisibles.',
    en: 'Connection credentials unreadable.',
    ar: 'بيانات اعتماد الاتصال غير قابلة للقراءة.',
  },
} as const
