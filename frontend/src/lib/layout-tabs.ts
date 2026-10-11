import {
  normalizeLayoutTabHref,
  WORKSPACE_HUB_NAV_HREF,
  WORKSPACE_HUB_TITLE,
} from '@/lib/workspace-hub-tabs'

const LEGACY_WORKSPACE_HUB_TITLES = new Set(['Drive et Notes', 'Idea Dump'])

export type LayoutTab = {
  href: string
  title: string
}

function normalizeTab(tab: LayoutTab): LayoutTab {
  const href = normalizeLayoutTabHref(tab.href)
  const title =
    href === WORKSPACE_HUB_NAV_HREF && LEGACY_WORKSPACE_HUB_TITLES.has(tab.title)
      ? WORKSPACE_HUB_TITLE
      : tab.title
  if (href === tab.href && title === tab.title) return tab
  return { href, title }
}

export const LAYOUT_TABS_STORAGE_KEY = 'erp_layout_tabs_v1'
export const LAYOUT_TAB_RECENTS_KEY = 'erp_layout_tab_recents_v1'
export const LAYOUT_BLANK_SESSION_KEY = 'erp_layout_blank_workspace_v1'
export const MAX_TAB_RECENTS = 28
export const MAX_OPEN_TABS = 7

/** Garde les onglets les plus récents ; supprime les plus anciens en tête de liste. */
export function capOpenTabs(tabs: LayoutTab[]): LayoutTab[] {
  if (tabs.length <= MAX_OPEN_TABS) return tabs
  return tabs.slice(tabs.length - MAX_OPEN_TABS)
}

export function loadStoredTabs(): LayoutTab[] {
  try {
    const raw = localStorage.getItem(LAYOUT_TABS_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((tab): tab is LayoutTab => {
        if (!tab || typeof tab !== 'object') return false
        const candidate = tab as Record<string, unknown>
        return typeof candidate.href === 'string' && typeof candidate.title === 'string'
      })
      .filter((tab) => tab.href.startsWith('/'))
      .map(normalizeTab)
      .filter((tab, index, all) => all.findIndex((t) => t.href === tab.href) === index)
      .slice(-MAX_OPEN_TABS)
  } catch {
    return []
  }
}

export function persistTabs(tabs: LayoutTab[]) {
  try {
    localStorage.setItem(LAYOUT_TABS_STORAGE_KEY, JSON.stringify(tabs))
  } catch {
    // ignore
  }
}

export function loadRecentTabStack(): LayoutTab[] {
  try {
    const raw = localStorage.getItem(LAYOUT_TAB_RECENTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((tab): tab is LayoutTab => {
        if (!tab || typeof tab !== 'object') return false
        const candidate = tab as Record<string, unknown>
        return typeof candidate.href === 'string' && typeof candidate.title === 'string'
      })
      .filter((tab) => tab.href.startsWith('/'))
      .map(normalizeTab)
  } catch {
    return []
  }
}

export function persistRecentTabStack(stack: LayoutTab[]) {
  try {
    localStorage.setItem(LAYOUT_TAB_RECENTS_KEY, JSON.stringify(stack))
  } catch {
    // ignore
  }
}

export function rememberTabVisit(tab: LayoutTab) {
  const prev = loadRecentTabStack()
  const next = [tab, ...prev.filter((t) => t.href !== tab.href)].slice(0, MAX_TAB_RECENTS)
  persistRecentTabStack(next)
}

export function readBlankWorkspaceSession(): boolean {
  try {
    return sessionStorage.getItem(LAYOUT_BLANK_SESSION_KEY) === '1'
  } catch {
    return false
  }
}

export function persistBlankWorkspaceSession(active: boolean) {
  try {
    if (active) sessionStorage.setItem(LAYOUT_BLANK_SESSION_KEY, '1')
    else sessionStorage.removeItem(LAYOUT_BLANK_SESSION_KEY)
  } catch {
    // ignore
  }
}
