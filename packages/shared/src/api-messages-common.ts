/** Generic API validation messages: `{field}` is an API field name, shown as is. */
export const COMMON_API_MESSAGES = {
  'common.required': { fr: '{field} requis', en: '{field} is required', ar: '{field} مطلوب' },
  'common.requiredFields': { fr: '{fields} requis', en: '{fields} are required', ar: '{fields} مطلوبة' },
  'common.invalid': { fr: '{field} invalide', en: 'Invalid {field}', ar: '{field} غير صالح' },
  'common.unknownError': { fr: 'Erreur inconnue', en: 'Unknown error', ar: 'خطأ غير معروف' },
  'common.tooManyItems': {
    fr: '{max} éléments maximum par action',
    en: 'At most {max} items per action',
    ar: '{max} عناصر كحد أقصى لكل إجراء',
  },
} as const
