/** API messages (AUTH_API_MESSAGES): `code` -> FR/EN/AR, merged into API_MESSAGES. */
export const AUTH_API_MESSAGES = {
  'auth.totpSetupFirst': {
    fr: 'Lancez d’abord /auth/admin/totp/setup',
    en: 'Start with /auth/admin/totp/setup first',
    ar: 'ابدأ أولًا بـ /auth/admin/totp/setup',
  },
  'auth.totpInvalid': {
    fr: 'Code TOTP invalide',
    en: 'Invalid TOTP code',
    ar: 'رمز TOTP غير صالح',
  },
  'auth.totpConfigFirst': {
    fr: 'Lancez d’abord la configuration de la double authentification',
    en: 'Set up two-factor authentication first',
    ar: 'اضبط المصادقة الثنائية أولًا',
  },
  'auth.totpInvalidCheckClock': {
    fr: 'Code invalide — vérifiez l’heure de votre téléphone',
    en: 'Invalid code — check your phone’s clock',
    ar: 'رمز غير صالح — تحقق من ساعة هاتفك',
  },
  'auth.totpNotEnabled': {
    fr: 'Double authentification non activée',
    en: 'Two-factor authentication is not enabled',
    ar: 'المصادقة الثنائية غير مفعّلة',
  },
  'auth.invalidCode': {
    fr: 'Code invalide',
    en: 'Invalid code',
    ar: 'رمز غير صالح',
  },
  'auth.wrongPassword': {
    fr: 'Mot de passe incorrect',
    en: 'Incorrect password',
    ar: 'كلمة المرور غير صحيحة',
  },
  'auth.totpSuperAdminOnly': {
    fr: 'TOTP réservé aux SUPER_ADMIN',
    en: 'TOTP is reserved for SUPER_ADMIN',
    ar: 'TOTP مخصص لـ SUPER_ADMIN',
  },
  'auth.totpEncryptionKeyRequired': {
    fr: 'APP_CREDENTIALS_ENCRYPTION_KEY requis pour TOTP',
    en: 'APP_CREDENTIALS_ENCRYPTION_KEY is required for TOTP',
    ar: 'APP_CREDENTIALS_ENCRYPTION_KEY مطلوب لـ TOTP',
  },
  'auth.totpSecretInvalid': {
    fr: 'Secret TOTP invalide',
    en: 'Invalid TOTP secret',
    ar: 'سر TOTP غير صالح',
  },
  'auth.googleNoEmail': {
    fr: 'Google account has no email',
    en: 'Google account has no email',
    ar: 'حساب Google بلا بريد إلكتروني',
  },
  'auth.googleNoSubject': {
    fr: 'Google account has no subject id',
    en: 'Google account has no subject id',
    ar: 'حساب Google بلا معرّف موضوع',
  },
  'auth.botCheckFailed': {
    fr: 'Vérification bot échouée. Réessayez.',
    en: 'Bot check failed. Please try again.',
    ar: 'فشل التحقق من الروبوت. أعد المحاولة.',
  },
  'auth.tokenInvalidOrStale': {
    fr: 'Jeton invalide ou session obsolète — reconnectez-vous.',
    en: 'Invalid token or stale session — sign in again.',
    ar: 'رمز غير صالح أو جلسة قديمة — أعد تسجيل الدخول.',
  },
  'auth.sessionRevoked': {
    fr: 'Session révoquée — reconnectez-vous.',
    en: 'Session revoked — sign in again.',
    ar: 'تم إلغاء الجلسة — أعد تسجيل الدخول.',
  },
  'auth.accountDisabled': {
    fr: 'Compte désactivé.',
    en: 'Account disabled.',
    ar: 'الحساب معطّل.',
  },
  'auth.noPlatformRole': {
    fr: 'Compte sans rôle plateforme.',
    en: 'Account has no platform role.',
    ar: 'الحساب بلا دور على المنصة.',
  },
  'auth.reviewTenantNotAllowed': {
    fr: 'Serveur de revue : seul le compte de démonstration peut se connecter.',
    en: 'Review server: only the demo account can sign in.',
    ar: 'خادم المراجعة: يمكن لحساب العرض فقط تسجيل الدخول.',
  },
  'auth.reviewSignupDisabled': {
    fr: 'Serveur de revue : la création de compte est désactivée.',
    en: 'Review server: sign-up is disabled.',
    ar: 'خادم المراجعة: إنشاء الحسابات معطّل.',
  },
  'auth.useAdminHost': {
    fr: 'Compte After Lead : utilisez admin.afterlead.io',
    en: 'After Lead account: use admin.afterlead.io',
    ar: 'حساب After Lead: استخدم admin.afterlead.io',
  },
  'auth.noActiveOrgReconnect': {
    fr: 'Aucune organisation active — reconnectez-vous.',
    en: 'No active organization — sign in again.',
    ar: 'لا توجد منظمة نشطة — أعد تسجيل الدخول.',
  },
  'auth.membershipInactive': {
    fr: 'Membership inactive — reconnectez-vous.',
    en: 'Membership inactive — sign in again.',
    ar: 'العضوية غير نشطة — أعد تسجيل الدخول.',
  },
  'auth.audienceMismatch': {
    fr: 'Audience de session incohérente — reconnectez-vous.',
    en: 'Inconsistent session audience — sign in again.',
    ar: 'جمهور الجلسة غير متسق — أعد تسجيل الدخول.',
  },
  'auth.turnstileUnavailable': {
    fr: 'Service de vérification indisponible. Réessayez dans un instant.',
    en: 'Verification service unavailable. Please try again shortly.',
    ar: 'خدمة التحقق غير متاحة. أعد المحاولة بعد لحظات.',
  },
  'auth.emailAlreadyRegistered': {
    fr: 'Email already registered',
    en: 'Email already registered',
    ar: 'البريد مسجّل بالفعل',
  },
  'auth.invalidCredentials': {
    fr: 'Invalid credentials',
    en: 'Invalid credentials',
    ar: 'بيانات الدخول غير صالحة',
  },
  'auth.useMerchantHost': {
    fr: 'Compte marchand — utilisez afterlead.io / app.afterlead.io.',
    en: 'Merchant account — use afterlead.io / app.afterlead.io.',
    ar: 'حساب تاجر — استخدم afterlead.io / app.afterlead.io.',
  },
  'auth.verifySessionExpired': {
    fr: 'Session de vérification expirée — reconnectez-vous',
    en: 'Verification session expired — sign in again',
    ar: 'انتهت جلسة التحقق — أعد تسجيل الدخول',
  },
  'auth.verifySessionInvalid': {
    fr: 'Session de vérification invalide',
    en: 'Invalid verification session',
    ar: 'جلسة التحقق غير صالحة',
  },
  'auth.accountNotFound': {
    fr: 'Compte introuvable',
    en: 'Account not found',
    ar: 'الحساب غير موجود',
  },
  'auth.tooManyAttempts15m': {
    fr: 'Trop de tentatives — réessayez dans 15 minutes.',
    en: 'Too many attempts — try again in 15 minutes.',
    ar: 'محاولات كثيرة — أعد المحاولة بعد 15 دقيقة.',
  },
  'auth.tooManyAttemptsIp': {
    fr: 'Trop de tentatives depuis cette adresse — réessayez plus tard.',
    en: 'Too many attempts from this address — try again later.',
    ar: 'محاولات كثيرة من هذا العنوان — أعد المحاولة لاحقًا.',
  },
  'auth.googleNoAfterLeadAccount': {
    fr: 'Aucun compte After Lead n’est associé à cet e-mail Google',
    en: 'No After Lead account is linked to this Google email',
    ar: 'لا يوجد حساب After Lead مرتبط بهذا البريد Google',
  },
  'auth.googleEmailUnverified': {
    fr: 'Impossible de lier Google : e-mail non vérifié chez Google.',
    en: 'Cannot link Google: email not verified with Google.',
    ar: 'لا يمكن ربط Google: البريد غير موثّق لدى Google.',
  },
  'auth.accountExistsForEmail': {
    fr: 'Un compte existe déjà pour cet e-mail',
    en: 'An account already exists for this email',
    ar: 'يوجد حساب بالفعل لهذا البريد',
  },
  'auth.tooManySignups': {
    fr: 'Trop de tentatives d’inscription. Réessayez plus tard.',
    en: 'Too many signup attempts. Try again later.',
    ar: 'محاولات تسجيل كثيرة. أعد المحاولة لاحقًا.',
  },
  'auth.googleSignupTokenExpiredOrInvalid': {
    fr: 'Jeton d’inscription Google expiré ou invalide. Recommencez avec Google.',
    en: 'Google signup token expired or invalid. Start again with Google.',
    ar: 'رمز تسجيل Google منتهٍ أو غير صالح. ابدأ من جديد مع Google.',
  },
  'auth.googleSignupTokenInvalid': {
    fr: 'Jeton d’inscription Google invalide.',
    en: 'Invalid Google signup token.',
    ar: 'رمز تسجيل Google غير صالح.',
  },
  'auth.googleSignupTokenExpiredOrUsed': {
    fr: 'Jeton d’inscription Google expiré ou déjà utilisé. Recommencez avec Google.',
    en: 'Google signup token expired or already used. Start again with Google.',
    ar: 'رمز تسجيل Google منتهٍ أو مستخدم. ابدأ من جديد مع Google.',
  },
  'auth.googleSignupTokenUsed': {
    fr: 'Jeton d’inscription Google déjà utilisé. Recommencez avec Google.',
    en: 'Google signup token already used. Start again with Google.',
    ar: 'رمز تسجيل Google مستخدم بالفعل. ابدأ من جديد مع Google.',
  },
  'auth.noActiveOrgContactOwner': {
    fr: 'Aucune organisation active — contactez le propriétaire du compte.',
    en: 'No active organization — contact the account owner.',
    ar: 'لا توجد منظمة نشطة — تواصل مع مالك الحساب.',
  },
  'auth.refreshInvalidOrExpired': {
    fr: 'Refresh token invalide ou expiré.',
    en: 'Invalid or expired refresh token.',
    ar: 'رمز التحديث غير صالح أو منتهٍ.',
  },
  'auth.refreshExpired': {
    fr: 'Refresh token expiré.',
    en: 'Refresh token expired.',
    ar: 'انتهى رمز التحديث.',
  },
  'auth.acceptTerms': {
    fr: 'Vous devez accepter les conditions d’utilisation',
    en: 'You must accept the terms of use',
    ar: 'يجب قبول شروط الاستخدام',
  },
} as const
