/**
 * Catalogue unique des permissions d’équipe (côté serveur).
 * Le frontend miroite cette liste dans merchant-app/src/lib/team-permissions.ts.
 * Pour ajouter une permission : une ligne ici + une ligne dans le miroir.
 */
export type PermissionDef = {
  key: string
  module: string
  moduleLabel: string
  label: string
  description: string
}

export const PERMISSIONS: PermissionDef[] = [
  // Commandes
  { key: 'orders.view', module: 'orders', moduleLabel: 'Commandes', label: 'Voir', description: 'Voir la liste et le détail des commandes.' },
  { key: 'orders.view_assigned', module: 'orders', moduleLabel: 'Commandes', label: 'Voir uniquement assignées', description: 'Ne voir que les commandes assignées au membre.' },
  { key: 'orders.manage', module: 'orders', moduleLabel: 'Commandes', label: 'Gérer', description: 'Modifier les commandes et changer leur étape.' },
  { key: 'orders.delete', module: 'orders', moduleLabel: 'Commandes', label: 'Supprimer', description: 'Supprimer définitivement des commandes.' },
  { key: 'orders.assign', module: 'orders', moduleLabel: 'Commandes', label: 'Gérer les assignations', description: 'Assigner les commandes aux membres et aux équipes.' },
  { key: 'orders.settings', module: 'orders', moduleLabel: 'Commandes', label: 'Réglages', description: 'Modifier le workflow des commandes.' },
  // Confirmation
  { key: 'confirmation.view', module: 'confirmation', moduleLabel: 'Confirmation', label: 'Voir', description: 'Voir la file de confirmation.' },
  { key: 'confirmation.view_assigned', module: 'confirmation', moduleLabel: 'Confirmation', label: 'Voir uniquement assignées', description: 'Ne voir que les commandes assignées au membre dans la file.' },
  { key: 'confirmation.act', module: 'confirmation', moduleLabel: 'Confirmation', label: 'Confirmer/Annuler', description: 'Confirmer, reporter ou annuler après un appel.' },
  { key: 'confirmation.edit_quantity', module: 'confirmation', moduleLabel: 'Confirmation', label: 'Modifier la quantité librement', description: 'Garder le −/+ libre sur les lignes (sinon l’agent choisit une offre prédéfinie). Par défaut : propriétaire / admin.' },
  { key: 'confirmation.settings', module: 'confirmation', moduleLabel: 'Confirmation', label: 'Réglages', description: 'Modifier les réglages de confirmation.' },
  // Supervision
  { key: 'supervision.view', module: 'supervision', moduleLabel: 'Supervision', label: 'Voir', description: 'Voir les écrans de supervision des appels.' },
  // Retours
  { key: 'returns.view', module: 'returns', moduleLabel: 'Retours', label: 'Voir', description: 'Voir les retours et échanges.' },
  { key: 'returns.manage', module: 'returns', moduleLabel: 'Retours', label: 'Gérer', description: 'Traiter les retours : réception, contrôle, décision.' },
  // Manifestes
  { key: 'manifests.view', module: 'manifests', moduleLabel: 'Manifestes', label: 'Voir', description: 'Voir les manifestes.' },
  { key: 'manifests.create', module: 'manifests', moduleLabel: 'Manifestes', label: 'Créer', description: 'Créer des manifestes.' },
  { key: 'manifests.manage', module: 'manifests', moduleLabel: 'Manifestes', label: 'Gérer', description: 'Modifier et clôturer les manifestes.' },
  // Produits
  { key: 'products.view', module: 'products', moduleLabel: 'Produits', label: 'Voir', description: 'Voir le catalogue produits.' },
  { key: 'products.manage', module: 'products', moduleLabel: 'Produits', label: 'Gérer', description: 'Créer et modifier les produits.' },
  { key: 'products.delete', module: 'products', moduleLabel: 'Produits', label: 'Supprimer', description: 'Supprimer des produits.' },
  { key: 'products.settings', module: 'products', moduleLabel: 'Produits', label: 'Réglages', description: 'Modifier les réglages produits.' },
  // Inventaire & Mouvements
  { key: 'inventory.view', module: 'inventory', moduleLabel: 'Inventaire & Mouvements', label: 'Voir', description: 'Voir le stock et les mouvements.' },
  { key: 'inventory.adjust', module: 'inventory', moduleLabel: 'Inventaire & Mouvements', label: 'Ajuster le stock', description: 'Ajuster les quantités en stock.' },
  { key: 'internal_release.create', module: 'inventory', moduleLabel: 'Inventaire & Mouvements', label: 'Sortie interne › Créer', description: 'Créer et soumettre une sortie interne (échantillon, UGC, agence, staff).' },
  { key: 'internal_release.approve', module: 'inventory', moduleLabel: 'Inventaire & Mouvements', label: 'Sortie interne › Approuver', description: 'Approuver une sortie interne. Le demandeur ne peut pas approuver sa propre demande.' },
  { key: 'internal_release.handover', module: 'inventory', moduleLabel: 'Inventaire & Mouvements', label: 'Sortie interne › Remettre', description: 'Remettre ou expédier une sortie interne et enregistrer le bon signé.' },
  // WMS
  { key: 'wms.view', module: 'wms', moduleLabel: 'WMS', label: 'Voir', description: 'Voir les écrans entrepôt (emplacements, tâches).' },
  { key: 'wms.putaway', module: 'wms', moduleLabel: 'WMS', label: 'Rangement', description: 'Confirmer le rangement (putaway).' },
  { key: 'wms.pick', module: 'wms', moduleLabel: 'WMS', label: 'Préparation', description: 'Préparer les commandes (picking).' },
  { key: 'wms.pack', module: 'wms', moduleLabel: 'WMS', label: 'Colisage', description: 'Vérifier le colisage.' },
  {
    key: 'wms.pack.manual_confirm',
    module: 'wms',
    moduleLabel: 'WMS',
    label: 'Colisage : confirmation manuelle',
    description: 'Confirmer +1 sans scan un article sans SKU / code-barres (tracé dans l’historique).',
  },
  { key: 'wms.labels', module: 'wms', moduleLabel: 'WMS', label: 'Étiquettes', description: 'Imprimer les étiquettes emplacement / produit.' },
  { key: 'wms.move', module: 'wms', moduleLabel: 'WMS', label: 'Déplacer', description: 'Déplacer du stock entre emplacements.' },
  { key: 'wms.counts', module: 'wms', moduleLabel: 'WMS', label: 'Inventaires', description: 'Lancer et valider les inventaires cycliques.' },
  {
    key: 'wms.all_warehouses',
    module: 'wms',
    moduleLabel: 'WMS',
    label: 'Tous les entrepôts',
    description: 'Responsable entrepôt : voir et traiter les tâches de tous les entrepôts, sans affectation.',
  },
  {
    key: 'wms.team.view',
    module: 'wms',
    moduleLabel: 'WMS',
    label: 'Équipe entrepôt › Voir',
    description: 'Voir les performances des préparateurs et emballeurs (Équipe entrepôt).',
  },
  {
    key: 'wms.handouts.manage',
    module: 'wms',
    moduleLabel: 'WMS',
    label: 'Dotations › Gérer',
    description: 'Ouvrir et clôturer les dotations, gérer les modèles et le stock de colis prêts.',
  },
  {
    key: 'wms.layout',
    module: 'wms',
    moduleLabel: 'WMS',
    label: 'Structure d’entrepôt',
    description: 'Créer et modifier la structure (zones, racks, niveaux, casiers).',
  },
  // Livraison
  { key: 'delivery.view', module: 'delivery', moduleLabel: 'Livraison', label: 'Voir', description: 'Voir les réglages et écrans de livraison.' },
  { key: 'delivery.manage', module: 'delivery', moduleLabel: 'Livraison', label: 'Gérer', description: 'Gérer les livreurs et expéditions.' },
  // Utilisateurs
  { key: 'users.manage', module: 'users', moduleLabel: 'Utilisateurs', label: 'Gérer', description: 'Inviter, modifier et supprimer les utilisateurs et équipes.' },
  // Réglages
  { key: 'settings.manage', module: 'settings', moduleLabel: 'Réglages', label: 'Gérer', description: 'Modifier les réglages de l’espace.' },
  { key: 'activity.view', module: 'settings', moduleLabel: 'Réglages', label: 'Journal d’activité', description: 'Voir le journal d’activité de l’espace (les agents ne voient que leur propre activité).' },
  // Analytique
  { key: 'analytics.view', module: 'analytics', moduleLabel: 'Analytique', label: 'Voir', description: 'Voir les rapports analytiques (AGENT : uniquement le sien).' },
  // Approvisionnement
  { key: 'procurement.view', module: 'procurement', moduleLabel: 'Approvisionnement', label: 'Voir', description: 'Voir fournisseurs, bons de commande et réceptions.' },
  { key: 'procurement.manage', module: 'procurement', moduleLabel: 'Approvisionnement', label: 'Gérer', description: 'Créer et modifier fournisseurs, bons de commande et réceptions.' },
  // Finance (gestion — OWNER / TENANT_ADMIN par défaut via rôles)
  { key: 'finance.view', module: 'finance', moduleLabel: 'Finance', label: 'Voir', description: 'Voir Finance (P&L, encaissements, dépenses, payables, rapports).' },
  { key: 'finance.manage', module: 'finance', moduleLabel: 'Finance', label: 'Gérer', description: 'Créer et modifier Finance (dépenses, paiements fournisseurs, paie).' },
  // Point de vente
  { key: 'pos.sell', module: 'pos', moduleLabel: 'Point de vente', label: 'Vendre', description: 'Ouvrir la caisse, encaisser et consulter les ventes du jour.' },
  { key: 'pos.settings', module: 'pos', moduleLabel: 'Point de vente', label: 'Réglages caisse', description: 'Configurer la caisse (boutique, emplacement, ticket).' },
  { key: 'pos.price_edit', module: 'pos', moduleLabel: 'Point de vente', label: 'Modifier les prix', description: 'Modifier le prix unitaire d’une ligne au panier.' },
  { key: 'pos.discount', module: 'pos', moduleLabel: 'Point de vente', label: 'Remises', description: 'Appliquer une remise (montant ou %).' },
  { key: 'pos.cancel', module: 'pos', moduleLabel: 'Point de vente', label: 'Annuler une vente', description: 'Annuler une vente POS et restocker (OWNER/ADMIN ou permission).' },
]

export const PERMISSION_KEYS: string[] = PERMISSIONS.map((row) => row.key)

const KEY_SET = new Set(PERMISSION_KEYS)

export function sanitizePermissionKeys(input: unknown): string[] {
  if (!Array.isArray(input)) return []
  const keys = [...new Set(input.filter((key): key is string => typeof key === 'string' && KEY_SET.has(key)))]
  // Legacy : finance.* incluait Approvisionnement — propager vers procurement.*.
  if (keys.includes('finance.view') && !keys.includes('procurement.view') && KEY_SET.has('procurement.view')) {
    keys.push('procurement.view')
  }
  if (keys.includes('finance.manage') && !keys.includes('procurement.manage') && KEY_SET.has('procurement.manage')) {
    keys.push('procurement.manage')
  }
  return keys
}

export type TeamAccessInput = {
  id: string
  permissions: string[]
  restrictStages: boolean
  stageAccess: Array<{ stageId: string; canView: boolean; canManage: boolean }>
}

export type EffectiveAccess = {
  isAdmin: boolean
  permissions: string[]
  /** true = aucune restriction d’étapes (toutes visibles/gérables). */
  stagesUnrestricted: boolean
  /** Quand restreint : étapes visibles (Gérer implique Voir). null si non restreint. */
  stageView: string[] | null
  stageManage: string[] | null
  /** orders.view_assigned sans orders.view : listes limitées aux assignées. */
  viewAssignedOnly: boolean
}

/** Packers with no team keep today's floor permissions until they are put on a team. */
export const PREPARATEUR_FALLBACK_PERMISSIONS = [
  'inventory.view',
  'inventory.adjust',
  'wms.view',
  'wms.putaway',
  'wms.pick',
  'wms.pack',
  'wms.labels',
  'wms.move',
  'wms.counts',
] as const

/** Permissions effectives = union des équipes. Admin = tout, sans restriction. */
export function computeEffectiveAccess(isAdmin: boolean, teams: TeamAccessInput[]): EffectiveAccess {
  if (isAdmin) {
    return {
      isAdmin: true,
      permissions: [...PERMISSION_KEYS],
      stagesUnrestricted: true,
      stageView: null,
      stageManage: null,
      viewAssignedOnly: false,
    }
  }
  const permissions = [...new Set(teams.flatMap((team) => team.permissions))]
  const hasRestrictedTeam = teams.some((team) => team.restrictStages)
  const hasUnrestrictedTeam = teams.some((team) => !team.restrictStages)
  if (!hasRestrictedTeam || hasUnrestrictedTeam) {
    return {
      isAdmin: false,
      permissions,
      stagesUnrestricted: true,
      stageView: null,
      stageManage: null,
      viewAssignedOnly: permissions.includes('orders.view_assigned') && !permissions.includes('orders.view'),
    }
  }
  const view = new Set<string>()
  const manage = new Set<string>()
  for (const team of teams) {
    if (!team.restrictStages) continue
    for (const row of team.stageAccess) {
      if (row.canManage) {
        manage.add(row.stageId)
        view.add(row.stageId)
      } else if (row.canView) {
        view.add(row.stageId)
      }
    }
  }
  return {
    isAdmin: false,
    permissions,
    stagesUnrestricted: false,
    stageView: [...view],
    stageManage: [...manage],
    viewAssignedOnly: permissions.includes('orders.view_assigned') && !permissions.includes('orders.view'),
  }
}
