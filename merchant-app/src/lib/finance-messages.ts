/**
 * Finance module UI (cash, reconciliation, payroll widgets) — FR / EN / AR.
 * Spread into `i18n.ts` messages so MessageKey stays unified.
 */
export const FINANCE_UI_I18N = {
  fr: {
    'financeUi.referencePh': 'NID / réf. virement',
    'financeUi.active': 'Actif',
    'financeUi.inactive': 'Inactif',
    'financeUi.legend.revenue': 'CA',
    'financeUi.legend.costs': 'Coûts',
    'financeUi.legend.net': 'Net',
    'financeUi.match.matched': 'Apparié',
    'financeUi.match.partial': 'Partiel',
    'financeUi.match.unmatched': 'Non apparié',
  },
  en: {
    'financeUi.referencePh': 'NID / transfer ref.',
    'financeUi.active': 'Active',
    'financeUi.inactive': 'Inactive',
    'financeUi.legend.revenue': 'Revenue',
    'financeUi.legend.costs': 'Costs',
    'financeUi.legend.net': 'Net',
    'financeUi.match.matched': 'Matched',
    'financeUi.match.partial': 'Partial',
    'financeUi.match.unmatched': 'Unmatched',
  },
  ar: {
    'financeUi.referencePh': 'NID / مرجع التحويل',
    'financeUi.active': 'نشط',
    'financeUi.inactive': 'غير نشط',
    'financeUi.legend.revenue': 'رقم المعاملات',
    'financeUi.legend.costs': 'التكاليف',
    'financeUi.legend.net': 'الصافي',
    'financeUi.match.matched': 'مطابق',
    'financeUi.match.partial': 'جزئي',
    'financeUi.match.unmatched': 'غير مطابق',
  },
} as const
