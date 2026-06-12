import { sanitizeSectionAnchorId } from '@/lib/appearance-style'
import type { DashboardStorePage } from '@/lib/dashboard-api'
import { SECTION_REGISTRY, type SectionType } from '@/registry'
import { str } from '@/lib/props'
import type { Section } from '@/types'

export type HeaderNavLinkType = 'page' | 'anchor'

export type HeaderNavItem = {
  label: string
  linkType: HeaderNavLinkType
  /** ID page API ou systemKey (`home`, `product`, …). */
  pageRef: string
  /** ID ancre section (`sectionAnchorId` sanitizé) — si linkType === `anchor`. */
  anchor?: string
  /** @deprecated Migré vers linkType / pageRef / anchor */
  url?: string
}

export type StoreNavigationKind = 'off' | 'hash' | 'path'

export type NavHrefContext = {
  mode: 'editor' | 'preview'
  navigationKind: StoreNavigationKind
  websiteId: string | null
  pages: DashboardStorePage[]
  currentPageId: string | null
}

export function resolvePageByRef(
  pageRef: string,
  pages: DashboardStorePage[],
): DashboardStorePage | undefined {
  const ref = pageRef.trim()
  if (!ref) return undefined
  return (
    pages.find((p) => p.id === ref) ??
    pages.find((p) => p.systemKey === ref) ??
    pages.find((p) => p.slug === ref || p.slug === `/${ref}`)
  )
}

export function pageSlugPath(slug: string): string {
  const s = slug.trim() || '/'
  return s.startsWith('/') ? s : `/${s}`
}

/** Route vitrine dev `#/store/:websiteId/...` */
export function buildHashStoreHref(
  websiteId: string,
  slug: string,
  anchor?: string,
): string {
  const path = pageSlugPath(slug)
  const base =
    path === '/' ? `#/store/${websiteId}` : `#/store/${websiteId}${path}`
  if (!anchor?.trim()) return base
  const sep = base.includes('?') ? '&' : '?'
  return `${base}${sep}anchor=${encodeURIComponent(anchor.trim())}`
}

/** Chemin public (sous-domaine publié). */
export function buildPublicStoreHref(slug: string, anchor?: string): string {
  const path = pageSlugPath(slug)
  const href = path === '/' ? '/' : path
  return anchor?.trim() ? `${href}#${anchor.trim()}` : href
}

export function migrateLegacyNavItem(
  raw: Record<string, unknown>,
  index: number,
): HeaderNavItem {
  const label = str(raw.label)
  const linkType = raw.linkType === 'anchor' ? 'anchor' : 'page'
  const pageRef = str(raw.pageRef)
  const anchor = str(raw.anchor)

  if (pageRef) {
    return {
      label,
      linkType,
      pageRef,
      ...(linkType === 'anchor' && anchor ? { anchor } : {}),
    }
  }

  const url = str(raw.url, '#')
  if (url.startsWith('#') && url.length > 1) {
    return {
      label,
      linkType: 'anchor',
      pageRef: 'home',
      anchor: url.slice(1),
    }
  }

  const lower = label.toLowerCase()
  if (lower.includes('accueil') || lower === 'home') {
    return { label, linkType: 'page', pageRef: 'home' }
  }
  if (lower.includes('panier') || lower === 'cart') {
    return { label, linkType: 'page', pageRef: 'cart' }
  }
  if (lower.includes('produit') || lower.includes('collection') || lower.includes('catalog')) {
    return { label, linkType: 'page', pageRef: 'collection' }
  }

  return {
    label,
    linkType: 'page',
    pageRef: index === 0 ? 'home' : 'collection',
  }
}

export function parseHeaderNavItems(value: unknown): HeaderNavItem[] {
  if (!Array.isArray(value)) return []
  return value
    .map((row, index) =>
      row && typeof row === 'object'
        ? migrateLegacyNavItem(row as Record<string, unknown>, index)
        : null,
    )
    .filter((item): item is HeaderNavItem => Boolean(item?.label?.trim()))
}

export function collectSectionAnchors(
  sections: Section[],
): Array<{ id: string; label: string }> {
  const out: Array<{ id: string; label: string }> = []
  for (const section of sections) {
    const anchor = sanitizeSectionAnchorId(section.props?.sectionAnchorId)
    if (!anchor) continue
    const typeLabel =
      SECTION_REGISTRY[section.type as SectionType]?.label ?? section.type
    out.push({ id: anchor, label: `${typeLabel} (#${anchor})` })
  }
  return out
}

export function navItemTargetLabel(
  item: HeaderNavItem,
  pages: DashboardStorePage[],
): string {
  const page = resolvePageByRef(item.pageRef, pages)
  const pageName = page?.name ?? item.pageRef
  if (item.linkType === 'anchor' && item.anchor) {
    return `${pageName} → #${item.anchor}`
  }
  return pageName
}

export function resolveNavItemHref(
  item: HeaderNavItem,
  ctx: NavHrefContext,
): string {
  if (ctx.mode === 'editor' || ctx.navigationKind === 'off') {
    return '#'
  }

  const page = resolvePageByRef(item.pageRef, ctx.pages)
  if (!page) return '#'

  const slug = pageSlugPath(page.slug)
  const anchor = item.linkType === 'anchor' ? item.anchor?.trim() : undefined
  const samePage = Boolean(
    ctx.currentPageId && page.id === ctx.currentPageId,
  )

  if (anchor && samePage) {
    return `#${anchor}`
  }

  if (ctx.navigationKind === 'hash' && ctx.websiteId) {
    return buildHashStoreHref(ctx.websiteId, slug, anchor)
  }

  return buildPublicStoreHref(slug, anchor)
}

export function serializeHeaderNavItems(items: HeaderNavItem[]): Array<Record<string, string>> {
  return items.map((item) => {
    const row: Record<string, string> = {
      label: item.label,
      linkType: item.linkType,
      pageRef: item.pageRef,
    }
    if (item.linkType === 'anchor' && item.anchor) {
      row.anchor = item.anchor
    }
    return row
  })
}
