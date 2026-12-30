import type { MessageKey } from '@/lib/i18n'
import type { SettingsNavItem } from '@/lib/nav-config'
import {
  canSeeKitsSearch,
  canSeeSettingsPoints,
  type SettingsAccess,
} from '@/pages/settings/settings-nav-access'

export type SettingsSearchEntry = {
  id: string
  to: string
  hash?: string
  labelKey: MessageKey
  parentKey?: MessageKey
  extraKeys?: readonly MessageKey[]
}

export type SettingsSearchHit = SettingsSearchEntry & {
  label: string
  parentLabel?: string
}

const EXTRA: readonly (SettingsSearchEntry & {
  visible: (access: SettingsAccess) => boolean
})[] = [
  {
    id: 'sell-without-stock',
    to: '/app/settings/inventaire/regles-stock',
    hash: 'sell-without-stock',
    labelKey: 'settings.inv.sellWithoutStock.title',
    parentKey: 'settings.nav.stockHub',
    visible: (access) =>
      access.isAdmin || access.can('inventory.view') || access.can('settings.inventory'),
  },
  {
    id: 'point-worth',
    to: '/app/settings/confirmation/points',
    hash: 'point-worth',
    labelKey: 'settings.search.alias.pointWorth',
    parentKey: 'settings.confirmationGroup.tab.points',
    extraKeys: ['settings.upsell.base.pointWorth'],
    visible: (access) =>
      canSeeSettingsPoints(access) &&
      (access.isAdmin || access.can('settings.confirmation')),
  },
  {
    id: 'kits',
    to: '/app/products?tab=packs',
    labelKey: 'settings.search.alias.kits',
    extraKeys: ['nav.tab.packs', 'packs.title'],
    visible: canSeeKitsSearch,
  },
]

function tabHref(item: SettingsNavItem, tab: { query?: string; to?: string }): string {
  if (tab.to) return tab.to
  if (tab.query) return `${item.to}?tab=${tab.query}`
  return item.to
}

export function settingsSearchIndex(
  visible: readonly SettingsNavItem[],
  access: SettingsAccess,
): SettingsSearchEntry[] {
  const out: SettingsSearchEntry[] = []
  const visibleIds = new Set(visible.map((item) => item.id))
  for (const item of visible) {
    out.push({ id: item.id, to: item.to, labelKey: item.labelKey })
    for (const tab of item.tabs ?? []) {
      out.push({
        id: `${item.id}.${tab.id}`,
        to: tabHref(item, tab),
        labelKey: tab.labelKey,
        parentKey: item.labelKey,
      })
    }
  }
  for (const extra of EXTRA) {
    if (!extra.visible(access)) continue
    if (extra.id === 'sell-without-stock' && !visibleIds.has('settings.inventory')) continue
    if (extra.id === 'point-worth' && !visibleIds.has('settings.confirmation')) continue
    out.push(extra)
  }
  return out
}

export function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/['’`]/g, '')
    .toLowerCase()
    .trim()
}

export function matchSettingsSearch(
  entries: readonly SettingsSearchEntry[],
  query: string,
  t: (key: MessageKey) => string,
): SettingsSearchHit[] {
  const q = normalizeSearch(query)
  if (!q) return []
  const hits: SettingsSearchHit[] = []
  for (const entry of entries) {
    const label = t(entry.labelKey)
    const parentLabel = entry.parentKey ? t(entry.parentKey) : undefined
    const hay = [label, parentLabel, ...(entry.extraKeys ?? []).map((k) => t(k))]
      .filter(Boolean)
      .map((s) => normalizeSearch(s!))
    if (hay.some((h) => h.includes(q))) {
      hits.push({ ...entry, label, parentLabel })
    }
  }
  return hits
}

export function highlightMatch(text: string, query: string): { before: string; match: string; after: string } | null {
  const q = query.trim()
  if (!q) return null
  const normText = normalizeSearch(text)
  const normQ = normalizeSearch(q)
  const idx = normText.indexOf(normQ)
  if (idx < 0) return null
  // Map normalized index back approximately by walking original chars.
  let n = 0
  let start = 0
  let end = text.length
  for (let i = 0; i < text.length; i++) {
    const piece = normalizeSearch(text[i] ?? '')
    if (n === idx) start = i
    n += piece.length
    if (n >= idx + normQ.length) {
      end = i + 1
      break
    }
  }
  return { before: text.slice(0, start), match: text.slice(start, end), after: text.slice(end) }
}
