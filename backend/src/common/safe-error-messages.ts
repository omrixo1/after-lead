export type AppLocale = 'fr' | 'en' | 'ar'

export type SafeErrorCode =
  | 'INTERNAL_ERROR'
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'SERVICE_UNAVAILABLE'
  | 'AI_DISABLED'
  | 'AI_QUOTA_EXCEEDED'
  | 'AI_ACCESS_DENIED'
  | 'AI_PROVIDER_TIMEOUT'
  | 'AI_PROVIDER_UNAVAILABLE'
  | 'AI_UNAVAILABLE'

const MESSAGES: Record<SafeErrorCode, Record<AppLocale, string>> = {
  INTERNAL_ERROR: {
    fr: 'Une erreur est survenue. Réessayez dans un instant.',
    en: 'Something went wrong. Please try again in a moment.',
    ar: 'حدث خطأ. حاول مرة أخرى بعد لحظات.',
  },
  VALIDATION_ERROR: {
    fr: 'Certaines informations sont invalides. Vérifiez puis réessayez.',
    en: 'Some information is invalid. Check and try again.',
    ar: 'بعض المعلومات غير صالحة. تحقق ثم أعد المحاولة.',
  },
  UNAUTHORIZED: {
    fr: 'Session expirée ou non authentifiée. Reconnectez-vous.',
    en: 'Session expired or not authenticated. Please sign in again.',
    ar: 'انتهت الجلسة أو غير مصادق. سجّل الدخول من جديد.',
  },
  FORBIDDEN: {
    fr: 'Vous n’avez pas la permission d’effectuer cette action.',
    en: 'You do not have permission to perform this action.',
    ar: 'ليست لديك صلاحية تنفيذ هذا الإجراء.',
  },
  NOT_FOUND: {
    fr: 'Ressource introuvable.',
    en: 'Resource not found.',
    ar: 'المورد غير موجود.',
  },
  CONFLICT: {
    fr: 'Conflit avec l’état actuel. Actualisez puis réessayez.',
    en: 'Conflict with the current state. Refresh and try again.',
    ar: 'تعارض مع الحالة الحالية. حدّث ثم أعد المحاولة.',
  },
  RATE_LIMITED: {
    fr: 'Trop de requêtes — patientez quelques secondes.',
    en: 'Too many requests — wait a few seconds.',
    ar: 'طلبات كثيرة جداً — انتظر بضع ثوانٍ.',
  },
  NETWORK_ERROR: {
    fr: 'Connexion indisponible. Vérifiez votre réseau.',
    en: 'Connection unavailable. Check your network.',
    ar: 'الاتصال غير متاح. تحقق من الشبكة.',
  },
  SERVICE_UNAVAILABLE: {
    fr: 'Serveur momentanément indisponible',
    en: 'Server temporarily unavailable',
    ar: 'الخادم غير متاح مؤقتًا',
  },
  AI_DISABLED: {
    fr: 'L’assistant IA est temporairement désactivé.',
    en: 'The AI assistant is temporarily disabled.',
    ar: 'مساعد الذكاء الاصطناعي معطّل مؤقتاً.',
  },
  AI_QUOTA_EXCEEDED: {
    fr: 'Limite quotidienne d’utilisation de l’assistant atteinte. Réessayez demain ou demandez un ajustement.',
    en: 'Daily AI assistant limit reached. Try again tomorrow or ask for an adjustment.',
    ar: 'تم بلوغ الحد اليومي للمساعد. حاول غداً أو اطلب تعديلاً.',
  },
  AI_ACCESS_DENIED: {
    fr: 'Je n’ai pas accès à ces informations avec vos droits actuels. Demandez à votre administrateur.',
    en: 'I don’t have access to this with your current permissions. Ask your administrator.',
    ar: 'ليست لدي صلاحية الوصول لهذه المعلومات. تواصل مع المسؤول.',
  },
  AI_PROVIDER_TIMEOUT: {
    fr: 'L’assistant met trop de temps à répondre. Réessayez dans un instant.',
    en: 'The assistant took too long to respond. Please try again shortly.',
    ar: 'استغرق المساعد وقتاً طويلاً. حاول بعد لحظات.',
  },
  AI_PROVIDER_UNAVAILABLE: {
    fr: 'L’assistant est indisponible pour le moment. Réessayez dans un instant.',
    en: 'The assistant is unavailable right now. Please try again shortly.',
    ar: 'المساعد غير متاح حالياً. حاول بعد لحظات.',
  },
  AI_UNAVAILABLE: {
    fr: 'Je n’ai pas pu répondre pour le moment. Réessayez dans un instant.',
    en: 'I couldn’t answer right now. Please try again in a moment.',
    ar: 'تعذّر الرد الآن. حاول مرة أخرى بعد لحظات.',
  },
}

export function safeMessage(
  code: SafeErrorCode,
  locale: AppLocale = 'fr',
): string {
  return MESSAGES[code]?.[locale] ?? MESSAGES.INTERNAL_ERROR[locale]
}

/** Strip paths, stacks, SQL, keys from anything that might leak to clients. */
export function sanitizePublicDetail(input: unknown): string | undefined {
  if (input == null) return undefined
  let s = typeof input === 'string' ? input : JSON.stringify(input)
  s = s
    .replace(/\/Users\/[^\s"']+/g, '[path]')
    .replace(/\/home\/[^\s"']+/g, '[path]')
    .replace(/[A-Za-z]:\\[^\s"']+/g, '[path]')
    .replace(/at\s+\S+\s+\([^)]+\)/g, '')
    .replace(/postgres(ql)?:\/\/[^\s"']+/gi, '[db]')
    .replace(/sk-[a-zA-Z0-9_-]+/g, '[key]')
    .replace(/Bearer\s+[a-zA-Z0-9._-]+/gi, '[token]')
    .replace(/ENOENT[^\n]*/gi, 'resource unavailable')
    .slice(0, 280)
  // If it still looks like a stack / filesystem error, drop it
  if (/node_modules|^\s*Error:|ECONNREFUSED|EACCES/i.test(s)) return undefined
  return s.trim() || undefined
}

export function mapStatusToCode(status: number): SafeErrorCode {
  if (status === 400) return 'VALIDATION_ERROR'
  if (status === 401) return 'UNAUTHORIZED'
  if (status === 403) return 'FORBIDDEN'
  if (status === 404) return 'NOT_FOUND'
  if (status === 409) return 'CONFLICT'
  if (status === 429) return 'RATE_LIMITED'
  if (status === 503) return 'SERVICE_UNAVAILABLE'
  return 'INTERNAL_ERROR'
}
