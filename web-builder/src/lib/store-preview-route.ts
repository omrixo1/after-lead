export type StorePreviewRoute = {
  websiteId: string
  /** Slug page (`/`, `/collection`, …) */
  pageSlug: string
  /** Ancre section (`sectionAnchorId`) */
  anchor: string | null
}

function parseHashQuery(hash: string): URLSearchParams {
  const qIndex = hash.indexOf('?')
  if (qIndex === -1) return new URLSearchParams()
  return new URLSearchParams(hash.slice(qIndex + 1))
}

/** Parse `#/store/:websiteId`, `#/store/:websiteId/collection`, `?anchor=faq`. */
export function parseStorePreviewRoute(): StorePreviewRoute | null {
  const hash = window.location.hash.replace(/^#/, '')
  const path = hash || window.location.pathname
  const match = path.match(/\/store\/([^/?#]+)(\/[^?#]*)?/)
  if (!match) return null

  const websiteId = match[1]
  const pagePath = match[2] ?? '/'
  const pageSlug = pagePath === '' ? '/' : pagePath.startsWith('/') ? pagePath : `/${pagePath}`
  const anchor = parseHashQuery(hash).get('anchor')?.trim() || null

  return { websiteId, pageSlug, anchor }
}

export function isStorePreviewRoute(): boolean {
  return parseStorePreviewRoute() != null
}

export function buildStorePreviewLocation(
  websiteId: string,
  pageSlug: string,
  anchor?: string | null,
): string {
  const slug = pageSlug.trim() || '/'
  const base =
    slug === '/' ? `#/store/${websiteId}` : `#/store/${websiteId}${slug.startsWith('/') ? slug : `/${slug}`}`
  if (!anchor?.trim()) return base
  const sep = base.includes('?') ? '&' : '?'
  return `${base}${sep}anchor=${encodeURIComponent(anchor.trim())}`
}
