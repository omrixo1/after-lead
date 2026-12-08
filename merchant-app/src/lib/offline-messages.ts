/** Cross-cutting offline / sync copy — FR / EN / AR. */
export const OFFLINE_I18N = {
  fr: {
    'offline.expired': 'Non synchronisé — expiré',
    'offline.logoutWarn': '{count} action(s) en attente ne seront plus envoyées après déconnexion.',
    'offline.workspaceHeld':
      'Des éléments hors ligne d’un autre espace ou utilisateur restent sur cet appareil ({count}).',
    'offline.drainTitle': '{count} résultat(s) non synchronisé(s)',
    'offline.drainBody':
      'Synchronisez avant de continuer, ou abandonnez ces éléments sur cet appareil.',
    'offline.drainSync': 'Synchroniser',
    'offline.drainAbandon': 'Abandonner',
  },
  en: {
    'offline.expired': 'Not synced — expired',
    'offline.logoutWarn': '{count} pending action(s) will not be sent after you log out.',
    'offline.workspaceHeld':
      'Offline items for another workspace or user remain on this device ({count}).',
    'offline.drainTitle': '{count} unsynced result(s)',
    'offline.drainBody': 'Sync before continuing, or discard these items on this device.',
    'offline.drainSync': 'Sync',
    'offline.drainAbandon': 'Discard',
  },
  ar: {
    'offline.expired': 'غير متزامن — منتهي الصلاحية',
    'offline.logoutWarn': 'لن تُرسل {count} إجراء(ات) قيد الانتظار بعد تسجيل الخروج.',
    'offline.workspaceHeld': 'تبقى عناصر دون اتصال لمساحة أو مستخدم آخر على هذا الجهاز ({count}).',
    'offline.drainTitle': '{count} نتيجة غير متزامنة',
    'offline.drainBody': 'قم بالمزامنة قبل المتابعة، أو تخلَّ عن هذه العناصر على هذا الجهاز.',
    'offline.drainSync': 'مزامنة',
    'offline.drainAbandon': 'تجاهل',
  },
} as const