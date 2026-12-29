/**
 * Permission catalogue shared by the API and the merchant app.
 * Organised like the sidebar: module → page → actions.
 * Labels live in merchant i18n (`teamPerm.*`); this file is the key source of truth.
 */

export type PermissionDef = {
  key: string
  module: string
  page: string
  label: string
  description: string
  dangerous: boolean
  /** Page « Voir » key. Actions depend on it. */
  view?: boolean
}

export type PermissionPage = {
  id: string
  module: string
  viewKey: string
  actions: string[]
}

export type PermissionPresetId =
  | 'confirmation_agent'
  | 'confirmation_supervisor'
  | 'packing_lead'
  | 'picker'
  | 'shipping_lead'
  | 'warehouse'
  | 'accountant'
  | 'hr'
  | 'sub_admin'

const def = (
  key: string,
  module: string,
  page: string,
  label: string,
  description: string,
  dangerous = false,
  view = false,
): PermissionDef => ({ key, module, page, label, description, dangerous, view })

export const PERMISSIONS: PermissionDef[] = [
  def('home.view', 'home', 'home', 'Voir', 'Voir l’accueil.', false, true),
  def('home.view_amounts', 'home', 'home', 'Voir les montants', 'Voir le chiffre d’affaires et les marges sur l’accueil.', true),

  def('calendar.view', 'calendar', 'calendar', 'Voir', 'Voir le calendrier.', false, true),
  def('calendar.manage', 'calendar', 'calendar', 'Gérer les événements', 'Créer, modifier et supprimer les événements.'),

  def('orders.view', 'orders', 'orders', 'Voir toutes', 'Voir toutes les commandes.', false, true),
  def('orders.view_assigned', 'orders', 'orders', 'Voir assignées', 'Ne voir que les commandes assignées au membre.'),
  def('orders.create', 'orders', 'orders', 'Créer', 'Créer une commande.'),
  def('orders.edit', 'orders', 'orders', 'Modifier', 'Modifier une commande.'),
  def('orders.cancel', 'orders', 'orders', 'Annuler', 'Annuler une commande.', true),
  def('orders.delete', 'orders', 'orders', 'Supprimer', 'Supprimer définitivement une commande.', true),
  def('orders.assign', 'orders', 'orders', 'Assigner', 'Assigner les commandes aux membres.'),
  def('orders.export', 'orders', 'orders', 'Exporter', 'Exporter les commandes.'),
  def('orders.import_leads', 'orders', 'orders', 'Importer des leads', 'Importer des leads vers la file d’appels.'),
  def('orders.edit_delivery_fee', 'orders', 'orders', 'Frais de livraison', 'Modifier les frais de livraison.'),
  def('orders.change_carrier', 'orders', 'orders', 'Changer de transporteur', 'Changer le transporteur d’une commande.'),
  def('orders.unblock', 'orders', 'orders', 'Bloquées', 'Débloquer une commande bloquée.'),

  def('confirmation.view', 'confirmation', 'confirmation', 'Voir toutes', 'Voir toute la file d’appels.', false, true),
  def('confirmation.view_assigned', 'confirmation', 'confirmation', 'Voir assignées', 'Ne voir que les appels assignés au membre.'),
  def('confirmation.act', 'confirmation', 'confirmation', 'Appeler et agir', 'Appeler, confirmer, reporter ou annuler.'),
  def('confirmation.edit_lines', 'confirmation', 'confirmation', 'Quantités / produits', 'Modifier les quantités et les produits pendant l’appel.'),
  def('confirmation.supervise', 'confirmation', 'confirmation', 'Suivi des agents', 'Voir le suivi des agents.'),
  def('confirmation.points', 'confirmation', 'confirmation', 'Mes points', 'Voir ses points d’upsell.'),

  def('warehouse.prep.view', 'warehouse', 'prep', 'Voir', 'Voir la préparation.', false, true),
  def('warehouse.prep.pick', 'warehouse', 'prep', 'Préparer', 'Préparer les commandes.'),
  def('warehouse.prep.pack', 'warehouse', 'prep', 'Emballer', 'Emballer les commandes.'),
  def('warehouse.prep.manual_confirm', 'warehouse', 'prep', 'Confirmation manuelle', 'Confirmer +1 sans scan un article sans code-barres.'),

  def('warehouse.ready.view', 'warehouse', 'ready', 'Voir', 'Voir les colis prêts et les dotations.', false, true),
  def('warehouse.ready.plan', 'warehouse', 'ready', 'Planifier les dotations', 'Ouvrir et planifier une dotation.'),
  def('warehouse.ready.close', 'warehouse', 'ready', 'Clôturer les dotations', 'Clôturer une dotation.'),
  def('warehouse.ready.undo', 'warehouse', 'ready', 'Défaire les sacs', 'Défaire un colis prêt et remettre le stock en vrac.'),

  def('warehouse.reception.view', 'warehouse', 'reception', 'Voir', 'Voir et réceptionner les arrivages.', false, true),
  def('warehouse.putaway.view', 'warehouse', 'putaway', 'Voir', 'Voir et confirmer le rangement.', false, true),
  def('warehouse.locations.view', 'warehouse', 'locations', 'Voir', 'Voir les emplacements.', false, true),
  def('warehouse.locations.layout', 'warehouse', 'locations', 'Modifier la structure', 'Créer et modifier zones, racks et casiers.'),
  def('warehouse.counts.view', 'warehouse', 'counts', 'Voir', 'Voir et valider les comptages.', false, true),
  def('warehouse.movements.view', 'warehouse', 'movements', 'Voir', 'Voir les mouvements de stock.', false, true),
  def('warehouse.movements.move', 'warehouse', 'movements', 'Déplacer', 'Déplacer du stock entre emplacements.'),
  def('warehouse.all_warehouses', 'warehouse', 'prep', 'Tous les entrepôts', 'Voir et traiter les tâches de tous les entrepôts.'),

  def('shipping.view', 'shipping', 'shipping', 'Voir', 'Voir l’expédition.', false, true),
  def('shipping.print', 'shipping', 'shipping', 'Imprimer les bordereaux', 'Imprimer les bordereaux.'),
  def('shipping.scan', 'shipping', 'shipping', 'Scanner', 'Scanner les colis à l’expédition.'),
  def('shipping.transmit', 'shipping', 'shipping', 'Transmettre', 'Transmettre les lots au transporteur.'),
  def('shipping.handover', 'shipping', 'shipping', 'Remise / manifestes', 'Remettre les colis et gérer les manifestes.'),
  def('shipping.retry_cancel', 'shipping', 'shipping', 'Réessayer / annuler', 'Réessayer ou annuler chez le transporteur.', true),

  def('returns.view', 'shipping', 'returns', 'Voir', 'Voir les retours.', false, true),
  def('returns.manage', 'shipping', 'returns', 'Gérer', 'Traiter les retours.'),

  def('products.view', 'products', 'catalog', 'Voir', 'Voir le catalogue.', false, true),
  def('products.edit', 'products', 'catalog', 'Modifier', 'Créer et modifier les produits.'),
  def('products.delete', 'products', 'catalog', 'Supprimer', 'Supprimer des produits.', true),
  def('products.kits', 'products', 'catalog', 'Kits et offres', 'Gérer les kits et les offres de quantité.'),
  def('products.sellable_alone', 'products', 'catalog', 'Vendu seul', 'Activer ou désactiver « Vendu seul ».'),

  def('inventory.view', 'products', 'stock', 'Voir le stock', 'Voir le stock.', false, true),
  def('inventory.adjust', 'products', 'stock', 'Ajuster le stock', 'Ajuster les quantités en stock.'),

  def('internal_release.view', 'products', 'releases', 'Voir', 'Voir les sorties internes.', false, true),
  def('internal_release.create', 'products', 'releases', 'Créer', 'Créer et soumettre une sortie interne.'),
  def('internal_release.approve', 'products', 'releases', 'Approuver', 'Approuver une sortie interne.'),
  def('internal_release.handover', 'products', 'releases', 'Remettre', 'Remettre ou expédier une sortie interne.'),

  def('procurement.view', 'products', 'purchasing', 'Voir', 'Voir fournisseurs et bons de commande.', false, true),
  def('procurement.manage', 'products', 'purchasing', 'Gérer', 'Créer et modifier fournisseurs et bons.'),

  def('finance.overview', 'finance', 'overview', 'Voir', 'Voir la vue d’ensemble finance.', false, true),
  def('finance.remittances', 'finance', 'remittances', 'Voir', 'Voir les encaissements.', false, true),
  def('finance.expenses', 'finance', 'expenses', 'Voir', 'Voir les dépenses.', false, true),
  def('finance.payroll', 'finance', 'payroll', 'Voir', 'Voir les salaires.', true, true),
  def('finance.payables', 'finance', 'payables', 'Voir', 'Voir les fournisseurs à payer.', false, true),
  def('finance.reports', 'finance', 'reports', 'Voir', 'Voir les rapports finance.', false, true),
  def('finance.manage', 'finance', 'overview', 'Gérer', 'Créer et modifier les écritures finance.'),

  def('hr.view', 'hr', 'hr', 'Voir', 'Voir les employés, congés et réglages RH.', false, true),
  def('hr.manage', 'hr', 'hr', 'Gérer', 'Gérer les employés, congés et réglages RH.'),
  def('hr.payroll', 'hr', 'payroll', 'Paie', 'Voir et gérer la paie RH.', true, true),

  def('analytics.overview', 'analytics', 'overview', 'Voir', 'Voir la vue d’ensemble analytique.', false, true),
  def('analytics.orders', 'analytics', 'orders', 'Voir', 'Voir l’analytique commandes.', false, true),
  def('analytics.confirmations', 'analytics', 'confirmations', 'Voir', 'Voir l’analytique confirmations.', false, true),
  def('analytics.agents', 'analytics', 'agents', 'Voir', 'Voir l’analytique agents.', false, true),
  def('analytics.teams', 'analytics', 'teams', 'Voir', 'Voir l’analytique équipes.', false, true),
  def('analytics.presence', 'analytics', 'presence', 'Voir', 'Voir l’analytique présence.', false, true),
  def('analytics.warehouse', 'analytics', 'warehouse', 'Voir', 'Voir l’analytique entrepôt.', false, true),
  def('analytics.preparation', 'analytics', 'preparation', 'Voir', 'Voir l’analytique préparation.', false, true),
  def('analytics.delivery', 'analytics', 'delivery', 'Voir', 'Voir l’analytique livraison.', false, true),
  def('analytics.products', 'analytics', 'products', 'Voir', 'Voir l’analytique produits.', false, true),
  def('analytics.leads', 'analytics', 'leads', 'Voir', 'Voir l’analytique leads.', false, true),
  def('analytics.view_costs', 'analytics', 'overview', 'Voir coûts et marges', 'Voir les coûts et les marges.', true),

  def('pos.sell', 'pos', 'pos', 'Vendre', 'Ouvrir la caisse et encaisser.', false, true),
  def('pos.settings', 'pos', 'pos', 'Réglages caisse', 'Configurer la caisse.'),
  def('pos.price_edit', 'pos', 'pos', 'Modifier les prix', 'Modifier le prix d’une ligne.'),
  def('pos.discount', 'pos', 'pos', 'Remises', 'Appliquer une remise.'),
  def('pos.cancel', 'pos', 'pos', 'Annuler une vente', 'Annuler une vente POS et restocker.', true),

  def('ai.use', 'ai', 'ai', 'Utiliser', 'Utiliser l’assistant IA.', false, true),

  def('settings.company', 'settings', 'company', 'Entreprise', 'Modifier l’entreprise et les modules.', true, true),
  def('settings.brands', 'settings', 'brands', 'Marques & boutiques', 'Gérer les marques, boutiques et canaux.', true, true),
  def('settings.brands_delete', 'settings', 'brands', 'Supprimer la boutique', 'Supprimer une boutique.', true),
  def('settings.users', 'settings', 'users', 'Utilisateurs & équipes', 'Inviter, modifier et supprimer les utilisateurs et équipes.', true, true),
  def('settings.workflow', 'settings', 'workflow', 'Workflow', 'Modifier le workflow des commandes.', true, true),
  def('settings.confirmation', 'settings', 'confirmation', 'Confirmation', 'Modifier les réglages de confirmation.', true, true),
  def('settings.inventory', 'settings', 'inventory', 'Stock & entrepôts', 'Modifier les réglages stock et entrepôts.', true, true),
  def('settings.shipping', 'settings', 'shipping', 'Livraison', 'Modifier les réglages de livraison.', true, true),
  def('settings.ai', 'settings', 'ai', 'Assistant IA', 'Modifier l’accès à l’assistant IA.', true, true),
  def('settings.activity', 'settings', 'activity', 'Journal d’activité', 'Voir le journal d’activité.', true, true),
]

export const PERMISSION_KEYS: string[] = PERMISSIONS.map((row) => row.key)
const KEY_SET = new Set(PERMISSION_KEYS)
const BY_KEY = new Map(PERMISSIONS.map((row) => [row.key, row]))

export const PERMISSION_PAGES: PermissionPage[] = (() => {
  const pages = new Map<string, PermissionPage>()
  for (const row of PERMISSIONS) {
    const id = `${row.module}.${row.page}`
    const page = pages.get(id) ?? { id, module: row.module, viewKey: '', actions: [] }
    if (row.view) page.viewKey = row.key
    else page.actions.push(row.key)
    pages.set(id, page)
  }
  return [...pages.values()]
})()

export const PERMISSION_MODULES: Array<{ id: string; pages: PermissionPage[] }> = (() => {
  const order: string[] = []
  const byModule = new Map<string, PermissionPage[]>()
  for (const page of PERMISSION_PAGES) {
    if (!byModule.has(page.module)) {
      order.push(page.module)
      byModule.set(page.module, [])
    }
    byModule.get(page.module)!.push(page)
  }
  return order.map((id) => ({ id, pages: byModule.get(id)! }))
})()

/** Old catalogue key → new keys. Every old grant maps forward so nobody loses access. */
export const OLD_TO_NEW_PERMISSIONS: Record<string, readonly string[]> = {
  'orders.view': ['orders.view', 'home.view'],
  'orders.view_assigned': ['orders.view_assigned', 'home.view'],
  'orders.manage': [
    'orders.view',
    'orders.create',
    'orders.edit',
    'orders.cancel',
    'orders.export',
    'orders.import_leads',
    'orders.edit_delivery_fee',
    'orders.change_carrier',
    'orders.unblock',
  ],
  'orders.delete': ['orders.delete'],
  'orders.assign': ['orders.assign'],
  'orders.settings': ['settings.workflow'],
  'confirmation.view': ['confirmation.view', 'confirmation.points', 'home.view'],
  'confirmation.view_assigned': ['confirmation.view_assigned', 'confirmation.points', 'home.view'],
  'confirmation.act': ['confirmation.act'],
  'confirmation.edit_quantity': ['confirmation.edit_lines'],
  'confirmation.settings': ['settings.confirmation'],
  'supervision.view': ['confirmation.supervise', 'confirmation.view'],
  'returns.view': ['returns.view'],
  'returns.manage': ['returns.view', 'returns.manage'],
  'manifests.view': ['shipping.view'],
  'manifests.create': ['shipping.view', 'shipping.handover'],
  'manifests.manage': ['shipping.view', 'shipping.handover', 'shipping.transmit'],
  'products.view': ['products.view'],
  'products.manage': ['products.view', 'products.edit', 'products.kits', 'products.sellable_alone'],
  'products.delete': ['products.delete'],
  'products.settings': ['settings.inventory'],
  'inventory.view': ['inventory.view', 'warehouse.movements.view'],
  'inventory.adjust': ['inventory.view', 'inventory.adjust'],
  'internal_release.create': ['internal_release.view', 'internal_release.create'],
  'internal_release.approve': ['internal_release.view', 'internal_release.approve'],
  'internal_release.handover': ['internal_release.view', 'internal_release.handover'],
  'wms.view': ['warehouse.locations.view', 'warehouse.prep.view'],
  'wms.putaway': ['warehouse.putaway.view', 'warehouse.reception.view'],
  'wms.pick': ['warehouse.prep.view', 'warehouse.prep.pick'],
  'wms.pack': ['warehouse.prep.view', 'warehouse.prep.pack'],
  'wms.pack.manual_confirm': ['warehouse.prep.manual_confirm'],
  'wms.labels': ['warehouse.prep.view', 'shipping.print'],
  'wms.move': ['warehouse.movements.view', 'warehouse.movements.move'],
  'wms.counts': ['warehouse.counts.view'],
  'wms.all_warehouses': ['warehouse.all_warehouses'],
  'wms.team.view': ['analytics.warehouse'],
  'wms.handouts.manage': [
    'warehouse.ready.view',
    'warehouse.ready.plan',
    'warehouse.ready.close',
    'warehouse.ready.undo',
  ],
  'wms.layout': ['warehouse.locations.view', 'warehouse.locations.layout'],
  'delivery.view': ['shipping.view', 'settings.shipping'],
  'delivery.manage': [
    'shipping.view',
    'shipping.print',
    'shipping.scan',
    'shipping.transmit',
    'shipping.handover',
    'shipping.retry_cancel',
    'settings.shipping',
  ],
  'users.manage': ['settings.users'],
  'settings.manage': [
    'settings.company',
    'settings.brands',
    'settings.workflow',
    'settings.confirmation',
    'settings.inventory',
    'settings.shipping',
    'settings.ai',
  ],
  'activity.view': ['settings.activity'],
  'analytics.view': [
    'analytics.overview',
    'analytics.orders',
    'analytics.confirmations',
    'analytics.agents',
    'analytics.teams',
    'analytics.presence',
    'analytics.warehouse',
    'analytics.preparation',
    'analytics.delivery',
    'analytics.products',
    'analytics.leads',
  ],
  'procurement.view': ['procurement.view'],
  'procurement.manage': ['procurement.view', 'procurement.manage'],
  'finance.view': [
    'finance.overview',
    'finance.remittances',
    'finance.expenses',
    'finance.payables',
    'finance.reports',
  ],
  'finance.manage': [
    'finance.overview',
    'finance.remittances',
    'finance.expenses',
    'finance.payroll',
    'finance.payables',
    'finance.reports',
    'finance.manage',
  ],
  'pos.sell': ['pos.sell'],
  'pos.settings': ['pos.settings'],
  'pos.price_edit': ['pos.price_edit'],
  'pos.discount': ['pos.discount'],
  'pos.cancel': ['pos.cancel'],
}

/**
 * New key → old handler keys. Explicit, not an invert of OLD_TO_NEW:
 * home.view must not restore orders.view, and assigned-only must not restore full view.
 */
export const NEW_TO_OLD_PERMISSIONS: Record<string, readonly string[]> = {
  'orders.view': ['orders.view'],
  'orders.view_assigned': ['orders.view_assigned'],
  'orders.create': ['orders.manage'],
  'orders.edit': ['orders.manage'],
  'orders.cancel': ['orders.manage'],
  'orders.export': ['orders.manage'],
  'orders.import_leads': ['orders.manage'],
  'orders.edit_delivery_fee': ['orders.manage'],
  'orders.change_carrier': ['orders.manage'],
  'orders.unblock': ['orders.manage'],
  'orders.delete': ['orders.delete'],
  'orders.assign': ['orders.assign'],
  'settings.workflow': ['orders.settings'],
  'confirmation.view': ['confirmation.view'],
  'confirmation.view_assigned': ['confirmation.view_assigned'],
  'confirmation.act': ['confirmation.act'],
  'confirmation.edit_lines': ['confirmation.edit_quantity'],
  'settings.confirmation': ['confirmation.settings'],
  'confirmation.supervise': ['supervision.view'],
  'returns.view': ['returns.view'],
  'returns.manage': ['returns.manage'],
  'shipping.view': ['manifests.view', 'delivery.view'],
  'shipping.print': ['wms.labels', 'delivery.manage'],
  'shipping.scan': ['delivery.manage'],
  'shipping.transmit': ['manifests.manage', 'delivery.manage'],
  'shipping.handover': ['manifests.create', 'manifests.manage', 'delivery.manage'],
  'shipping.retry_cancel': ['delivery.manage'],
  'settings.shipping': ['delivery.view'],
  'products.view': ['products.view'],
  'products.edit': ['products.manage'],
  'products.kits': ['products.manage'],
  'products.sellable_alone': ['products.manage'],
  'products.delete': ['products.delete'],
  'settings.inventory': ['products.settings'],
  'inventory.view': ['inventory.view'],
  'inventory.adjust': ['inventory.adjust'],
  'internal_release.create': ['internal_release.create'],
  'internal_release.approve': ['internal_release.approve'],
  'internal_release.handover': ['internal_release.handover'],
  'warehouse.locations.view': ['wms.view'],
  'warehouse.prep.view': ['wms.view'],
  'warehouse.putaway.view': ['wms.putaway'],
  'warehouse.reception.view': ['wms.putaway'],
  'warehouse.prep.pick': ['wms.pick'],
  'warehouse.prep.pack': ['wms.pack'],
  'warehouse.prep.manual_confirm': ['wms.pack.manual_confirm'],
  'warehouse.movements.view': ['wms.move'],
  'warehouse.movements.move': ['wms.move'],
  'warehouse.counts.view': ['wms.counts'],
  'warehouse.all_warehouses': ['wms.all_warehouses'],
  'analytics.warehouse': ['wms.team.view'],
  'warehouse.ready.view': ['wms.handouts.manage'],
  'warehouse.ready.plan': ['wms.handouts.manage'],
  'warehouse.ready.close': ['wms.handouts.manage'],
  'warehouse.ready.undo': ['wms.handouts.manage'],
  'warehouse.locations.layout': ['wms.layout'],
  'settings.users': ['users.manage'],
  'settings.company': ['settings.manage'],
  'settings.brands': ['settings.manage'],
  'settings.ai': ['settings.manage'],
  'settings.activity': ['activity.view'],
  'analytics.overview': ['analytics.view'],
  'analytics.orders': ['analytics.view'],
  'analytics.confirmations': ['analytics.view'],
  'analytics.agents': ['analytics.view'],
  'analytics.teams': ['analytics.view'],
  'analytics.presence': ['analytics.view'],
  'analytics.preparation': ['analytics.view'],
  'analytics.delivery': ['analytics.view'],
  'analytics.products': ['analytics.view'],
  'analytics.leads': ['analytics.view'],
  'procurement.view': ['procurement.view'],
  'procurement.manage': ['procurement.manage'],
  'finance.overview': ['finance.view'],
  'finance.remittances': ['finance.view'],
  'finance.expenses': ['finance.view'],
  'finance.payables': ['finance.view'],
  'finance.reports': ['finance.view'],
  'finance.payroll': ['finance.manage'],
  'finance.manage': ['finance.manage'],
  'pos.sell': ['pos.sell'],
  'pos.settings': ['pos.settings'],
  'pos.price_edit': ['pos.price_edit'],
  'pos.discount': ['pos.discount'],
  'pos.cancel': ['pos.cancel'],
}

export const PERMISSION_PRESETS: Record<PermissionPresetId, readonly string[]> = {
  confirmation_agent: [
    'home.view',
    'calendar.view',
    'orders.view_assigned',
    'confirmation.view_assigned',
    'confirmation.act',
    'confirmation.points',
  ],
  confirmation_supervisor: [
    'home.view',
    'home.view_amounts',
    'calendar.view',
    'calendar.manage',
    'orders.view',
    'orders.edit',
    'orders.assign',
    'orders.export',
    'orders.import_leads',
    'orders.unblock',
    'confirmation.view',
    'confirmation.act',
    'confirmation.edit_lines',
    'confirmation.supervise',
    'confirmation.points',
    'analytics.confirmations',
    'analytics.agents',
  ],
  packing_lead: [
    'home.view',
    'warehouse.prep.view',
    'warehouse.prep.pack',
    'warehouse.prep.manual_confirm',
    'warehouse.ready.view',
    'warehouse.ready.plan',
    'warehouse.ready.close',
    'warehouse.ready.undo',
    'shipping.view',
    'shipping.print',
  ],
  picker: [
    'home.view',
    'warehouse.prep.view',
    'warehouse.prep.pick',
    'warehouse.locations.view',
    'inventory.view',
  ],
  shipping_lead: [
    'home.view',
    'orders.view',
    'orders.change_carrier',
    'shipping.view',
    'shipping.print',
    'shipping.scan',
    'shipping.transmit',
    'shipping.handover',
    'shipping.retry_cancel',
    'returns.view',
    'returns.manage',
  ],
  warehouse: [
    'home.view',
    'warehouse.reception.view',
    'warehouse.putaway.view',
    'warehouse.locations.view',
    'warehouse.counts.view',
    'warehouse.movements.view',
    'warehouse.movements.move',
    'inventory.view',
    'inventory.adjust',
    'procurement.view',
  ],
  accountant: [
    'home.view',
    'home.view_amounts',
    'finance.overview',
    'finance.remittances',
    'finance.expenses',
    'finance.payroll',
    'finance.payables',
    'finance.reports',
    'finance.manage',
    'analytics.overview',
    'analytics.view_costs',
  ],
  hr: ['home.view', 'hr.view', 'hr.manage', 'hr.payroll', 'calendar.view'],
  sub_admin: PERMISSION_KEYS.filter(
    (key) => key !== 'settings.users' && key !== 'finance.payroll' && key !== 'hr.payroll' && key !== 'settings.brands_delete',
  ),
}

export function permissionDef(key: string): PermissionDef | undefined {
  return BY_KEY.get(key)
}

export function pageViewKey(key: string): string | null {
  const row = BY_KEY.get(key)
  if (!row) return null
  const page = PERMISSION_PAGES.find((item) => item.module === row.module && item.id === `${row.module}.${row.page}`)
  return page?.viewKey || null
}

const ASSIGNED_VIEW: Record<string, string> = {
  'orders.view': 'orders.view_assigned',
  'confirmation.view': 'confirmation.view_assigned',
}

function assignedViewKey(viewKey: string): string | null {
  return ASSIGNED_VIEW[viewKey] ?? null
}

/** Tick an action → also tick Voir. Untick Voir → clear the page. Assigned-only stays assigned-only. */
export function applyPermissionToggle(current: string[], key: string, on: boolean): string[] {
  const set = new Set(current.filter((item) => KEY_SET.has(item)))
  const row = BY_KEY.get(key)
  if (!row) return [...set]
  const page = PERMISSION_PAGES.find((item) => item.module === row.module && item.id === `${row.module}.${row.page}`)
  if (!page) return [...set]
  const assignedKey = assignedViewKey(page.viewKey)
  if (on) {
    set.add(key)
    if (key === assignedKey) {
      // Assigned-only is its own view of the page.
    } else if (page.viewKey) {
      const assignedOnly = Boolean(assignedKey && set.has(assignedKey) && !set.has(page.viewKey))
      if (!assignedOnly) set.add(page.viewKey)
    }
  } else if (key === page.viewKey) {
    set.delete(page.viewKey)
    for (const action of page.actions) set.delete(action)
    if (assignedKey) set.delete(assignedKey)
  } else {
    set.delete(key)
  }
  return [...set]
}

export function mapStoredPermissionKeys(input: unknown): string[] {
  if (!Array.isArray(input)) return []
  const out = new Set<string>()
  for (const raw of input) {
    if (typeof raw !== 'string') continue
    if (KEY_SET.has(raw)) out.add(raw)
    for (const next of OLD_TO_NEW_PERMISSIONS[raw] ?? []) out.add(next)
  }
  if (out.size > 0) {
    out.add('home.view')
    out.add('calendar.view')
  }
  return [...out]
}

/** Effective keys: new catalogue + old aliases so existing @RequirePermission checks keep working. */
export function expandPermissionKeys(input: unknown): string[] {
  const mapped = mapStoredPermissionKeys(input)
  const out = new Set(mapped)
  for (const key of mapped) {
    for (const oldKey of NEW_TO_OLD_PERMISSIONS[key] ?? []) out.add(oldKey)
  }
  // Legacy finance → procurement, same as the previous sanitizer.
  if (out.has('finance.view') || out.has('finance.overview')) out.add('procurement.view')
  if (out.has('finance.manage')) out.add('procurement.manage')
  return [...out]
}

export function sanitizePermissionKeys(input: unknown): string[] {
  return expandPermissionKeys(input)
}

export function persistPermissionKeys(input: unknown): string[] {
  return mapStoredPermissionKeys(input).filter((key) => KEY_SET.has(key))
}
