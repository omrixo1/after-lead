import { workspaceHubTabClass } from '@/lib/workspace-hub-tabs'

export const WEBSITES_HUB_TITLE = 'My Websites' as const

export const WEBSITES_HUB_NAV_HREF = '/websites' as const
export const WEBSITES_HUB_CATALOG_HREF = '/websites/catalog' as const

export type WebsitesHubTab = 'sites' | 'catalog'

export const WEBSITES_HUB_TAB_META: Array<{ id: WebsitesHubTab; label: string }> = [
  { id: 'sites', label: 'Sites' },
  { id: 'catalog', label: 'Catalogue' },
]

export function isWebsitesHubPath(pathname: string): boolean {
  return pathname === WEBSITES_HUB_NAV_HREF || pathname.startsWith(`${WEBSITES_HUB_NAV_HREF}/`)
}

export function websitesHubTabFromPath(pathname: string): WebsitesHubTab {
  if (pathname === WEBSITES_HUB_CATALOG_HREF || pathname.startsWith(`${WEBSITES_HUB_CATALOG_HREF}/`)) {
    return 'catalog'
  }
  return 'sites'
}

export function websitesHubHomePath(tab: WebsitesHubTab): string {
  return tab === 'catalog' ? WEBSITES_HUB_CATALOG_HREF : WEBSITES_HUB_NAV_HREF
}

export { workspaceHubTabClass as websitesHubTabClass }
