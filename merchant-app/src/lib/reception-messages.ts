/** Entrepôt › Réception › Réceptionner — from a purchase order or « Réception libre » — FR / EN / AR. */
export const RECEPTION_I18N = {
  fr: {
    'reception.help': 'Enregistrez la marchandise reçue : depuis un bon de commande, ou librement (produit + quantité).',
    'reception.mode.po': 'Depuis un bon de commande',
    'reception.mode.libre': 'Réception libre',
    'reception.po.noOpen': 'Aucun bon de commande en attente de réception.',
    'reception.libre.title': 'Réception libre',
    'reception.libre.desc':
      'Ajoutez des produits et leurs quantités sans bon de commande. Le stock entre dans l’entrepôt choisi et apparaît dans Stock › Mouvements.',
    'reception.libre.start': 'Ajouter des produits',
    'reception.libre.viewMovements': 'Voir les mouvements',
    'reception.libre.noPermission': 'Seul un administrateur peut faire une réception libre.',
  },
  en: {
    'reception.help': 'Record goods received: from a purchase order, or freely (product + quantity).',
    'reception.mode.po': 'From a purchase order',
    'reception.mode.libre': 'Free receipt',
    'reception.po.noOpen': 'No purchase order is waiting to be received.',
    'reception.libre.title': 'Free receipt',
    'reception.libre.desc':
      'Add products and quantities without a purchase order. The stock goes into the chosen warehouse and shows in Stock › Movements.',
    'reception.libre.start': 'Add products',
    'reception.libre.viewMovements': 'View movements',
    'reception.libre.noPermission': 'Only an admin can record a free receipt.',
  },
  ar: {
    'reception.help': 'سجّل البضاعة المستلمة: من أمر شراء، أو بشكل حر (منتج + كمية).',
    'reception.mode.po': 'من أمر شراء',
    'reception.mode.libre': 'استلام حر',
    'reception.po.noOpen': 'لا يوجد أمر شراء في انتظار الاستلام.',
    'reception.libre.title': 'استلام حر',
    'reception.libre.desc':
      'أضف المنتجات وكمياتها بدون أمر شراء. يدخل المخزون إلى المستودع المختار ويظهر في المخزون › الحركات.',
    'reception.libre.start': 'إضافة منتجات',
    'reception.libre.viewMovements': 'عرض الحركات',
    'reception.libre.noPermission': 'يمكن للمسؤول فقط تسجيل استلام حر.',
  },
} as const
