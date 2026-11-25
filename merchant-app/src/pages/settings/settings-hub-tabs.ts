import type { MessageKey } from '@/lib/i18n'

/** Path tabs for nested settings hubs (ChannelsGroupLayout pattern). */
export type SettingsHubTab = {
  id: string
  to: string
  label: MessageKey
}

/** Stock & entrepôts — old `/inventaire/*` URLs select the matching tab. */
export const INVENTORY_HUB_TABS: readonly SettingsHubTab[] = [
  { id: 'source', to: '/app/settings/inventaire/source', label: 'settings.inv.tab.source' },
  { id: 'regles-stock', to: '/app/settings/inventaire/regles-stock', label: 'settings.inv.tab.stockRules' },
  { id: 'alertes', to: '/app/settings/inventaire/alertes', label: 'settings.inv.tab.alerts' },
  { id: 'entrepot', to: '/app/settings/inventaire/entrepot', label: 'settings.inv.tab.wms' },
  {
    id: 'codes-emplacements',
    to: '/app/settings/inventaire/codes-emplacements',
    label: 'settings.inv.tab.locationCodes',
  },
  { id: 'entrepots', to: '/app/settings/inventaire/entrepots', label: 'settings.inv.tab.warehouses' },
] as const

/** Confirmation — `/confirmation/*` paths. */
export const CONFIRMATION_HUB_TABS: readonly SettingsHubTab[] = [
  {
    id: 'horaires',
    to: '/app/settings/confirmation/horaires',
    label: 'settings.confirmationGroup.tab.horaires',
  },
  { id: 'file', to: '/app/settings/confirmation/file', label: 'settings.confirmationGroup.tab.file' },
  {
    id: 'resultats',
    to: '/app/settings/confirmation/resultats',
    label: 'settings.confirmationGroup.tab.resultats',
  },
  {
    id: 'priorisation',
    to: '/app/settings/confirmation/priorisation',
    label: 'settings.confirmationGroup.tab.priorisation',
  },
  { id: 'points', to: '/app/settings/confirmation/points', label: 'settings.confirmationGroup.tab.points' },
] as const

/** Workflow des commandes — `/workflow` + nested paths. */
export const WORKFLOW_HUB_TABS: readonly SettingsHubTab[] = [
  { id: 'stages', to: '/app/settings/workflow', label: 'settings.workflowGroup.tab.stages' },
  {
    id: 'transporteurs',
    to: '/app/settings/workflow/transporteurs',
    label: 'settings.workflowGroup.tab.carrierStages',
  },
  {
    id: 'creation',
    to: '/app/settings/workflow/creation',
    label: 'settings.workflowGroup.tab.orderCreation',
  },
  {
    id: 'transmission',
    to: '/app/settings/workflow/transmission',
    label: 'settings.workflowGroup.tab.warehouseRelease',
  },
] as const

/** Hubs that use `?tab=` workspaces (Mon compte, Marques, Entreprise, Équipe, Livraison). */
export const QUERY_TAB_HUBS = [
  {
    hub: '/app/settings/compte',
    tabs: ['profil', 'apparence', 'notifications', 'securite'],
    legacy: [
      ['/app/settings/profil', 'profil'],
      ['/app/settings/apparence', 'apparence'],
      ['/app/settings/notifications', 'notifications'],
      ['/app/settings/securite', 'securite'],
    ],
  },
  {
    hub: '/app/settings/marques',
    tabs: ['marques', 'canaux', 'connexions', 'sync-stock', 'sync-catalogue'],
    legacy: [
      ['/app/settings/canaux', 'marques'],
      ['/app/settings/integrations', 'connexions'],
      ['/app/settings/integrations/connexions', 'connexions'],
      ['/app/products/stock-sync', 'sync-stock'],
    ],
  },
  {
    hub: '/app/settings/entreprise',
    tabs: ['entreprise', 'modules'],
    legacy: [['/app/settings/modules', 'modules']],
  },
  {
    hub: '/app/settings/equipe',
    tabs: ['users', 'teams', 'presence'],
    legacy: [
      ['/app/settings/users', 'users'],
      ['/app/settings/teams', 'teams'],
      ['/app/settings/presence', 'presence'],
    ],
  },
  {
    hub: '/app/settings/livraison',
    tabs: ['options', 'transporteurs'],
    legacy: [],
  },
] as const

/** Warehouse structure tabs: only meaningful with « Emplacements (zones & casiers) » on. */
export const INVENTORY_STRUCTURE_TAB_IDS = ['codes-emplacements', 'entrepots'] as const

/** Tabs to show: the structure tabs are hidden unless locations are on. */
export function inventoryHubTabsFor(wmsEnabled: boolean | undefined): readonly SettingsHubTab[] {
  if (wmsEnabled === true) return INVENTORY_HUB_TABS
  return INVENTORY_HUB_TABS.filter(
    (tab) => !(INVENTORY_STRUCTURE_TAB_IDS as readonly string[]).includes(tab.id),
  )
}

export function inventoryHubTabId(pathname: string): string {
  if (pathname.includes('/regles-stock')) return 'regles-stock'
  if (pathname.includes('/alertes')) return 'alertes'
  if (pathname.includes('/codes-emplacements')) return 'codes-emplacements'
  if (pathname.includes('/entrepots')) return 'entrepots'
  if (pathname.includes('/entrepot')) return 'entrepot'
  return 'source'
}

export function confirmationHubTabId(pathname: string): string {
  if (pathname.includes('/file')) return 'file'
  if (pathname.includes('/resultats')) return 'resultats'
  if (pathname.includes('/priorisation')) return 'priorisation'
  if (pathname.includes('/points')) return 'points'
  return 'horaires'
}

export function workflowHubTabId(pathname: string): string {
  if (pathname.includes('/transporteurs')) return 'transporteurs'
  if (pathname.includes('/creation')) return 'creation'
  if (pathname.includes('/transmission')) return 'transmission'
  return 'stages'
}

/** Every settings sub-path that must be reachable from a hub tab strip. */
export function allPathHubTabTargets(): string[] {
  return [
    ...INVENTORY_HUB_TABS.map((t) => t.to),
    ...CONFIRMATION_HUB_TABS.map((t) => t.to),
    ...WORKFLOW_HUB_TABS.map((t) => t.to),
  ]
}

/**
 * Every leaf settings URL the app should open without crashing
 * (hub roots + path tabs + query-tab hubs + standalone pages).
 */
export function allSettingsLeafRoutes(): string[] {
  const hubs = QUERY_TAB_HUBS.map((h) => h.hub)
  const queryLeaves = QUERY_TAB_HUBS.flatMap((h) => h.tabs.map((tab) => `${h.hub}?tab=${tab}`))
  return [
    ...hubs,
    ...queryLeaves,
    ...allPathHubTabTargets(),
    '/app/settings/assistant-ia',
    '/app/settings/activite',
  ]
}
