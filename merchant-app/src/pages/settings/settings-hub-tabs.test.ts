import { describe, expect, it } from 'vitest'

import {
  allPathHubTabTargets,
  allSettingsLeafRoutes,
  CONFIRMATION_HUB_TABS,
  confirmationHubTabId,
  INVENTORY_HUB_TABS,
  inventoryHubTabId,
  inventoryHubTabsFor,
  QUERY_TAB_HUBS,
  WORKFLOW_HUB_TABS,
  workflowHubTabId,
} from '@/pages/settings/settings-hub-tabs'

/** Nested settings pages that must appear on a hub tab strip (no orphan routes). */
const REQUIRED_PATH_PAGES = [
  '/app/settings/inventaire/source',
  '/app/settings/inventaire/regles-stock',
  '/app/settings/inventaire/alertes',
  '/app/settings/inventaire/entrepot',
  '/app/settings/inventaire/codes-emplacements',
  '/app/settings/inventaire/entrepots',
  '/app/settings/confirmation/horaires',
  '/app/settings/confirmation/file',
  '/app/settings/confirmation/resultats',
  '/app/settings/confirmation/priorisation',
  '/app/settings/confirmation/points',
  '/app/settings/workflow',
  '/app/settings/workflow/transporteurs',
  '/app/settings/workflow/creation',
] as const

describe('settings hub tabs — no orphan settings sub-pages', () => {
  it('exposes every inventaire / confirmation / workflow sub-page on a path tab', () => {
    const reachable = new Set(allPathHubTabTargets())
    for (const path of REQUIRED_PATH_PAGES) {
      expect(reachable.has(path), `orphan settings route (not in hub tabs): ${path}`).toBe(true)
    }
  })

  it('selects the matching inventaire tab for deep-link URLs', () => {
    expect(inventoryHubTabId('/app/settings/inventaire/source')).toBe('source')
    expect(inventoryHubTabId('/app/settings/inventaire/regles-stock')).toBe('regles-stock')
    expect(inventoryHubTabId('/app/settings/inventaire/alertes')).toBe('alertes')
    expect(inventoryHubTabId('/app/settings/inventaire/entrepot')).toBe('entrepot')
    expect(inventoryHubTabId('/app/settings/inventaire/codes-emplacements')).toBe(
      'codes-emplacements',
    )
    expect(inventoryHubTabId('/app/settings/inventaire/entrepots')).toBe('entrepots')
  })

  it('selects the matching confirmation / workflow tab for deep-link URLs', () => {
    expect(confirmationHubTabId('/app/settings/confirmation/horaires')).toBe('horaires')
    expect(confirmationHubTabId('/app/settings/confirmation/file')).toBe('file')
    expect(confirmationHubTabId('/app/settings/confirmation/resultats')).toBe('resultats')
    expect(confirmationHubTabId('/app/settings/confirmation/priorisation')).toBe('priorisation')
    expect(confirmationHubTabId('/app/settings/confirmation/points')).toBe('points')
    expect(workflowHubTabId('/app/settings/workflow')).toBe('stages')
    expect(workflowHubTabId('/app/settings/workflow/transporteurs')).toBe('transporteurs')
    expect(workflowHubTabId('/app/settings/workflow/creation')).toBe('creation')
    // Release modes are disabled: the old transmission tab is gone.
    expect(workflowHubTabId('/app/settings/workflow/transmission')).toBe('stages')
  })

  it('keeps hub tab ids unique within each strip', () => {
    for (const tabs of [INVENTORY_HUB_TABS, CONFIRMATION_HUB_TABS, WORKFLOW_HUB_TABS]) {
      const ids = tabs.map((t) => t.id)
      expect(new Set(ids).size).toBe(ids.length)
    }
  })

  it('documents query-tab hubs so compte / marques / livraison stay covered', () => {
    const hubs = QUERY_TAB_HUBS.map((h) => h.hub)
    expect(hubs).toEqual(
      expect.arrayContaining([
        '/app/settings/compte',
        '/app/settings/marques',
        '/app/settings/entreprise',
        '/app/settings/equipe',
        '/app/settings/livraison',
      ]),
    )
    for (const hub of QUERY_TAB_HUBS) {
      expect(hub.tabs.length).toBeGreaterThan(0)
      expect(new Set(hub.tabs).size).toBe(hub.tabs.length)
    }
  })

  it('allSettingsLeafRoutes covers every hub tab target plus standalone pages', () => {
    const leaves = new Set(allSettingsLeafRoutes())
    for (const path of REQUIRED_PATH_PAGES) {
      expect(leaves.has(path), `missing settings leaf: ${path}`).toBe(true)
    }
    expect(leaves.has('/app/settings/assistant-ia')).toBe(true)
    expect(leaves.has('/app/settings/activite')).toBe(true)
    expect(leaves.has('/app/settings/compte?tab=profil')).toBe(true)
  })
})

describe('inventoryHubTabsFor', () => {
  const ids = (wms: boolean | undefined) => inventoryHubTabsFor(wms).map((t) => t.id)

  it('locations on: every tab', () => {
    expect(ids(true)).toEqual(INVENTORY_HUB_TABS.map((t) => t.id))
  })

  it('locations off (or still unknown): « Codes des emplacements » and « Entrepôts/Zones » are hidden', () => {
    for (const wms of [false, undefined]) {
      expect(ids(wms)).toEqual(['source', 'regles-stock', 'alertes', 'entrepot'])
    }
  })
})
