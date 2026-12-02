/**
 * Stage-generated order flow: Settings › Order workflow groups, Orders tab filter hint,
 * Home cards + filters — FR / EN / AR. Spread into `i18n.ts` so MessageKey stays unified.
 */
export const ORDER_FLOW_I18N = {
  fr: {
    'orders.flow.filterTip': 'Filtre : ce n’est pas une étape du flux.',
    'orders.flow.allTip': 'Commandes en cours + celles des 30 derniers jours. Le total exact est affiché en bas de la liste.',
    'settings.workflow.group.confirmation': 'Confirmation',
    'settings.workflow.group.preparation': 'Préparation',
    'settings.workflow.group.shipping': 'Expédition',
    'settings.workflow.group.delivery': 'Livraison',
    'settings.workflow.group.closing': 'Clôture',
    'settings.workflow.group.other': 'Autres statuts',
    'settings.workflow.otherMode': 'Autre mode',
    'settings.workflow.otherModeHelp':
      'Étapes de l’autre mode de réservation : inactives et absentes des onglets tant que vous ne changez pas de mode.',
    'settings.workflow.flowModeShelf': 'Flux classique (rayon)',
    'settings.workflow.flowModeParcel': 'Flux colis prêts uniquement',
    'settings.workflow.flowHelp':
      'Les étapes suivent l’ordre du flux. Vous pouvez réordonner seulement les étapes d’un même statut. Les onglets de Commandes et les cartes de l’Accueil sont générés d’ici (case « Visible »).',
    'settings.workflow.fulfillmentHidden':
      'Étapes « Envoyée au fulfillment » masquées (aucun centre de fulfillment utilisé), non supprimées : {names}.',
    'home.filters.title': 'Filtres',
    'home.filters.tip': 'Filtres transversaux : ce ne sont pas des étapes du flux.',
    'home.filters.blocked': 'Bloquées',
    'home.filters.late': 'En retard',
  },
  en: {
    'orders.flow.filterTip': 'Filter: not a stage of the flow.',
    'orders.flow.allTip': 'Open orders + those of the last 30 days. The exact total is shown below the list.',
    'settings.workflow.group.confirmation': 'Confirmation',
    'settings.workflow.group.preparation': 'Preparation',
    'settings.workflow.group.shipping': 'Shipping',
    'settings.workflow.group.delivery': 'Delivery',
    'settings.workflow.group.closing': 'Closing',
    'settings.workflow.group.other': 'Other statuses',
    'settings.workflow.otherMode': 'Other mode',
    'settings.workflow.otherModeHelp':
      'Stages of the other reservation mode: inactive and absent from the tabs until you switch mode.',
    'settings.workflow.flowModeShelf': 'Classic flow (shelf)',
    'settings.workflow.flowModeParcel': 'Ready parcels only flow',
    'settings.workflow.flowHelp':
      'Stages follow the flow order. You can only reorder stages that share a status. The Orders tabs and the Home cards are generated from here (“Visible” switch).',
    'settings.workflow.fulfillmentHidden':
      '“At fulfillment” stages hidden (no fulfillment center used), not deleted: {names}.',
    'home.filters.title': 'Filters',
    'home.filters.tip': 'Cross-cutting filters: they are not stages of the flow.',
    'home.filters.blocked': 'Blocked',
    'home.filters.late': 'Late',
  },
  ar: {
    'orders.flow.filterTip': 'مرشّح: ليس مرحلة من مراحل المسار.',
    'orders.flow.allTip': 'الطلبات الجارية + طلبات آخر 30 يومًا. المجموع الدقيق معروض أسفل القائمة.',
    'settings.workflow.group.confirmation': 'التأكيد',
    'settings.workflow.group.preparation': 'التحضير',
    'settings.workflow.group.shipping': 'الشحن',
    'settings.workflow.group.delivery': 'التوصيل',
    'settings.workflow.group.closing': 'الإغلاق',
    'settings.workflow.group.other': 'حالات أخرى',
    'settings.workflow.otherMode': 'وضع آخر',
    'settings.workflow.otherModeHelp':
      'مراحل وضع الحجز الآخر: غير نشطة وغير ظاهرة في التبويبات حتى تغيّر الوضع.',
    'settings.workflow.flowModeShelf': 'المسار الكلاسيكي (الرفوف)',
    'settings.workflow.flowModeParcel': 'مسار الطرود الجاهزة فقط',
    'settings.workflow.flowHelp':
      'تتبع المراحل ترتيب المسار. يمكنك فقط إعادة ترتيب المراحل التي تشترك في الحالة نفسها. تُنشأ تبويبات الطلبات وبطاقات الصفحة الرئيسية من هنا (مفتاح «ظاهر»).',
    'settings.workflow.fulfillmentHidden':
      'مراحل «أُرسلت إلى مركز التنفيذ» مخفية (لا يُستخدم أي مركز تنفيذ) وغير محذوفة: {names}.',
    'home.filters.title': 'المرشّحات',
    'home.filters.tip': 'مرشّحات شاملة: ليست مراحل من المسار.',
    'home.filters.blocked': 'معلّقة',
    'home.filters.late': 'متأخرة',
  },
} as const
