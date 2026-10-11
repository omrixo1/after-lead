import { StorefrontPublicException } from './storefront-public.exception'

/** Param route → slug DB (ex. "product" → "/product", "" → "/"). */
export function pageSlugFromRouteParam(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim()
  if (!trimmed || trimmed === '_') return '/'
  try {
    const decoded = decodeURIComponent(trimmed)
    return decoded.startsWith('/') ? decoded : `/${decoded}`
  } catch {
    throw new StorefrontPublicException('STOREFRONT_BAD_REQUEST')
  }
}
