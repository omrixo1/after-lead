/** API messages (FINANCE_API_MESSAGES): `code` -> FR/EN/AR, merged into API_MESSAGES. */
export const FINANCE_API_MESSAGES = {
  'finance.fileNotFound': {
    fr: 'Fichier introuvable',
    en: 'File not found',
    ar: 'الملف غير موجود',
  },
  'finance.linesRequired': {
    fr: 'Lignes requises',
    en: 'Lines required',
    ar: 'الأسطر مطلوبة',
  },
  'finance.supplier.mfInvalid': {
    fr: 'Matricule fiscal invalide (ex. 1234567/A/M/000).',
    en: 'Invalid tax ID (e.g. 1234567/A/M/000).',
    ar: 'المعرف الجبائي غير صالح (مثال 1234567/A/M/000).',
  },
  'finance.supplier.mfDuplicate': {
    fr: 'Ce matricule fiscal est déjà utilisé pour un autre fournisseur.',
    en: 'This tax ID is already used by another supplier.',
    ar: 'هذا المعرف الجبائي مستخدم لمورد آخر.',
  },
  'finance.supplier.nameRequired': {
    fr: 'Indiquez la raison sociale ou le nom du fournisseur.',
    en: 'Enter the company or person name for this supplier.',
    ar: 'أدخل الاسم التجاري أو اسم المورد.',
  },
  'finance.supplier.ribForbidden': {
    fr: 'Seul un propriétaire ou administrateur peut voir le RIB complet.',
    en: 'Only an owner or admin can view the full RIB.',
    ar: 'يمكن للمالك أو المسؤول فقط رؤية الـ RIB كاملاً.',
  },
  'finance.supplierNotFound': {
    fr: 'Fournisseur introuvable',
    en: 'Supplier not found',
    ar: 'المورّد غير موجود',
  },
  'finance.onlyDraftEditable': {
    fr: 'Seul un brouillon peut être modifié',
    en: 'Only a draft can be edited',
    ar: 'يمكن تعديل المسودة فقط',
  },
  'finance.onlyDraftSendable': {
    fr: 'Seul un brouillon peut être envoyé',
    en: 'Only a draft can be sent',
    ar: 'يمكن إرسال المسودة فقط',
  },
  'finance.poAlreadyClosed': {
    fr: 'Bon déjà clôturé / annulé',
    en: 'Order already closed / cancelled',
    ar: 'الأمر مغلق / ملغى بالفعل',
  },
  'finance.closeOnlyReceived': {
    fr: 'Clôture réservée aux bons reçus',
    en: 'Closing is reserved for received orders',
    ar: 'الإغلاق مخصص للأوامر المستلمة',
  },
  'finance.receiveWrongState': {
    fr: 'Réception impossible dans cet état',
    en: 'Cannot receive in this state',
    ar: 'الاستلام غير ممكن في هذه الحالة',
  },
  'finance.invalidAmount': {
    fr: 'Montant invalide',
    en: 'Invalid amount',
    ar: 'مبلغ غير صالح',
  },
  'finance.recordNotFound': {
    fr: 'Fiche introuvable',
    en: 'Record not found',
    ar: 'السجل غير موجود',
  },
  'finance.filePayloadRequired': {
    fr: 'Fichier requis (fileName, mimeType, contentBase64)',
    en: 'File required (fileName, mimeType, contentBase64)',
    ar: 'الملف مطلوب (fileName و mimeType و contentBase64)',
  },
  'finance.fileTooLarge': {
    fr: 'Fichier trop volumineux (max 8 Mo)',
    en: 'File too large (max 8 MB)',
    ar: 'الملف كبير جدًا (8 م.ب كحد أقصى)',
  },
  'finance.linkExpiredOrInvalid': {
    fr: 'Lien expiré ou invalide',
    en: 'Link expired or invalid',
    ar: 'الرابط منتهٍ أو غير صالح',
  },
  'finance.ownerOnlySetting': {
    fr: 'Seul le propriétaire peut modifier ce réglage.',
    en: 'Only the owner can change this setting.',
    ar: 'فقط المالك يمكنه تعديل هذا الإعداد.',
  },
  'finance.ownerOnlyPayroll': {
    fr: 'Salaires & commissions réservés au propriétaire.',
    en: 'Salaries & commissions reserved for the owner.',
    ar: 'الرواتب والعمولات مخصصة للمالك.',
  },
  'finance.payoutNotFound': {
    fr: 'Versement introuvable',
    en: 'Payout not found',
    ar: 'الدفعة غير موجودة',
  },
  'finance.salaryCategoryMissing': {
    fr: 'Catégorie salaires manquante',
    en: 'Salary category missing',
    ar: 'فئة الرواتب مفقودة',
  },
  'finance.unsupportedFileType': {
    fr: 'Type de fichier non supporté (image/PDF)',
    en: 'Unsupported file type (image/PDF)',
    ar: 'نوع الملف غير مدعوم (صورة/PDF)',
  },
  'finance.orderNotFound': {
    fr: 'Commande {orderId}',
    en: 'Order {orderId}',
    ar: 'الطلب {orderId}',
  },
} as const
