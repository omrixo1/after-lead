/**
 * Shared chrome (menus, sidebar flyouts) — FR / EN / AR.
 * Spread into `i18n.ts` messages so MessageKey stays unified.
 */
export const UI_CHROME_I18N = {
  fr: {
    'uiChrome.menu.search': 'Rechercher…',
    'uiChrome.menu.noResults': 'Aucun résultat',
    'assistant.prompt.daySummary': 'Fais-moi un résumé de la journée : KPIs, points d’attention.',
    'assistant.prompt.lateConfirm': 'Quelles commandes sont en retard de confirmation ?',
    'assistant.prompt.orderStatus': 'Où en est la commande — utilise @ pour en citer une.',
    'assistant.prompt.deliveryGov': 'Quel est le taux de livraison par gouvernorat ?',
    'assistant.prompt.connectCarrier': 'Comment connecter un transporteur dans After Lead ?',
    'assistant.prompt.lowStock': 'Quels produits ont un stock bas ?',
    'assistant.prompt.financeSnap': 'Donne-moi un aperçu finance COD (encaissements, dépenses).',
    'assistant.prompt.metrics': 'Donne-moi les métriques du jour (confirmation, livraison, CA).',
    'assistant.prompt.connectCarrierShort': 'Comment connecter un transporteur ?',
    'assistant.viz.instruction': 'Génère une visualisation concise (tableau markdown et/ou KPIs) pour : {prompt}. Pas de prose longue.',
  },
  en: {
    'uiChrome.menu.search': 'Search…',
    'uiChrome.menu.noResults': 'No results',
    'assistant.prompt.daySummary': 'Give me a summary of the day: KPIs and points to watch.',
    'assistant.prompt.lateConfirm': 'Which orders are late for confirmation?',
    'assistant.prompt.orderStatus': 'Where is the order at? Use @ to mention one.',
    'assistant.prompt.deliveryGov': 'What is the delivery rate by governorate?',
    'assistant.prompt.connectCarrier': 'How do I connect a carrier in After Lead?',
    'assistant.prompt.lowStock': 'Which products are low on stock?',
    'assistant.prompt.financeSnap': 'Give me a COD finance overview (collections, expenses).',
    'assistant.prompt.metrics': 'Give me today\'s metrics (confirmation, delivery, revenue).',
    'assistant.prompt.connectCarrierShort': 'How do I connect a carrier?',
    'assistant.viz.instruction': 'Generate a concise visualization (markdown table and/or KPIs) for: {prompt}. No long prose.',
  },
  ar: {
    'uiChrome.menu.search': 'بحث…',
    'uiChrome.menu.noResults': 'لا توجد نتائج',
    'assistant.prompt.daySummary': 'قدّم لي ملخص اليوم: المؤشرات والنقاط التي تتطلب الانتباه.',
    'assistant.prompt.lateConfirm': 'ما الطلبات المتأخرة في التأكيد؟',
    'assistant.prompt.orderStatus': 'أين وصل الطلب؟ استخدم @ للإشارة إلى طلب.',
    'assistant.prompt.deliveryGov': 'ما نسبة التسليم حسب الولاية؟',
    'assistant.prompt.connectCarrier': 'كيف أربط شركة توصيل في After Lead؟',
    'assistant.prompt.lowStock': 'ما المنتجات ذات المخزون المنخفض؟',
    'assistant.prompt.financeSnap': 'قدّم لي نظرة عامة على مالية الدفع عند الاستلام (التحصيلات والمصاريف).',
    'assistant.prompt.metrics': 'قدّم لي مؤشرات اليوم (التأكيد، التسليم، رقم المعاملات).',
    'assistant.prompt.connectCarrierShort': 'كيف أربط شركة توصيل؟',
    'assistant.viz.instruction': 'أنشئ تمثيلًا مرئيًا موجزًا (جدول markdown و/أو مؤشرات) لـ: {prompt}. بدون نص طويل.',
  },
} as const
