/**
 * Miroir frontend du catalogue serveur (backend/src/team/permissions.ts).
 * Une permission = une ligne ici + une ligne côté serveur.
 */
export type PermissionDef = {
  key: string
  label: string
  description: string
}

export type PermissionModule = {
  id: string
  label: string
  permissions: PermissionDef[]
}

export const PERMISSION_MODULES: PermissionModule[] = [
  {
    id: 'orders',
    label: 'Commandes',
    permissions: [
      { key: 'orders.view', label: 'Voir', description: 'Voir la liste et le détail des commandes.' },
      { key: 'orders.view_assigned', label: 'Voir uniquement assignées', description: 'Ne voir que les commandes assignées au membre.' },
      { key: 'orders.manage', label: 'Gérer', description: 'Modifier les commandes et changer leur étape.' },
      { key: 'orders.delete', label: 'Supprimer', description: 'Supprimer définitivement des commandes.' },
      { key: 'orders.assign', label: 'Gérer les assignations', description: 'Assigner les commandes aux membres et aux équipes.' },
      { key: 'orders.settings', label: 'Réglages', description: 'Modifier le workflow des commandes.' },
    ],
  },
  {
    id: 'confirmation',
    label: 'Confirmation',
    permissions: [
      { key: 'confirmation.view', label: 'Voir', description: 'Voir la file de confirmation.' },
      { key: 'confirmation.view_assigned', label: 'Voir uniquement assignées', description: 'Ne voir que les commandes assignées au membre dans la file.' },
      { key: 'confirmation.act', label: 'Confirmer/Annuler', description: 'Confirmer, reporter ou annuler après un appel.' },
      { key: 'confirmation.settings', label: 'Réglages', description: 'Modifier les réglages de confirmation.' },
    ],
  },
  {
    id: 'supervision',
    label: 'Supervision',
    permissions: [{ key: 'supervision.view', label: 'Voir', description: 'Voir les écrans de supervision des appels.' }],
  },
  {
    id: 'returns',
    label: 'Retours',
    permissions: [
      { key: 'returns.view', label: 'Voir', description: 'Voir les retours et échanges.' },
      { key: 'returns.manage', label: 'Gérer', description: 'Traiter les retours : réception, contrôle, décision.' },
    ],
  },
  {
    id: 'manifests',
    label: 'Manifestes',
    permissions: [
      { key: 'manifests.view', label: 'Voir', description: 'Voir les manifestes d’expédition.' },
      { key: 'manifests.create', label: 'Créer', description: 'Créer des manifestes.' },
      { key: 'manifests.manage', label: 'Gérer', description: 'Modifier et clôturer les manifestes.' },
    ],
  },
  {
    id: 'products',
    label: 'Produits',
    permissions: [
      { key: 'products.view', label: 'Voir', description: 'Voir le catalogue produits.' },
      { key: 'products.manage', label: 'Gérer', description: 'Créer et modifier les produits.' },
      { key: 'products.delete', label: 'Supprimer', description: 'Supprimer des produits.' },
      { key: 'products.settings', label: 'Réglages', description: 'Modifier les réglages produits.' },
    ],
  },
  {
    id: 'inventory',
    label: 'Inventaire & Mouvements',
    permissions: [
      { key: 'inventory.view', label: 'Voir', description: 'Voir le stock et les mouvements.' },
      { key: 'inventory.adjust', label: 'Ajuster le stock', description: 'Ajuster les quantités en stock.' },
    ],
  },
  {
    id: 'delivery',
    label: 'Livraison',
    permissions: [
      { key: 'delivery.view', label: 'Voir', description: 'Voir les réglages et écrans de livraison.' },
      { key: 'delivery.manage', label: 'Gérer', description: 'Gérer les transporteurs et expéditions.' },
    ],
  },
  {
    id: 'users',
    label: 'Utilisateurs',
    permissions: [{ key: 'users.manage', label: 'Gérer', description: 'Inviter, modifier et supprimer les utilisateurs et équipes.' }],
  },
  {
    id: 'settings',
    label: 'Réglages',
    permissions: [{ key: 'settings.manage', label: 'Gérer', description: 'Modifier les réglages de l’espace.' }],
  },
]

export const ALL_PERMISSION_KEYS: string[] = PERMISSION_MODULES.flatMap((module) =>
  module.permissions.map((permission) => permission.key),
)
