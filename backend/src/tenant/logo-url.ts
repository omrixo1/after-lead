import { BadRequestException } from '@nestjs/common'
import {
  hasImagePathExtension,
  isKnownImageCdnUrl,
  isMyshopifyPageUrl,
  usableLogoUrl,
} from '@afterlead/shared'

const HEAD_TIMEOUT_MS = 4000

/**
 * Persistable logo: data:image, https known image CDN / image extension,
 * or https URL whose HEAD Content-Type is image/*. Otherwise null.
 */
export async function resolveStoredLogoUrl(
  raw: string | null | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const shaped = usableLogoUrl(raw)
  if (!shaped) return null
  if (shaped.startsWith('data:image/')) return shaped
  if (isKnownImageCdnUrl(shaped) || hasImagePathExtension(shaped)) return shaped
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), HEAD_TIMEOUT_MS)
    const res = await fetchImpl(shaped, { method: 'HEAD', redirect: 'follow', signal: ctrl.signal })
    clearTimeout(timer)
    const type = (res.headers.get('content-type') ?? '').toLowerCase()
    if (res.ok && type.startsWith('image/')) return shaped
  } catch {
    /* fall through */
  }
  return null
}

/** User-facing write: invalid logo is rejected (empty stays null). */
export async function requireStoredLogoUrl(
  raw: string | null | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const t = raw?.trim() ?? ''
  if (!t) return null
  const resolved = await resolveStoredLogoUrl(t, fetchImpl)
  if (!resolved) {
    throw new BadRequestException('Le logo doit être une image HTTPS (fichier image ou CDN).')
  }
  return resolved
}

export function logoUrlLooksLikeShopPage(raw: string | null | undefined): boolean {
  const t = raw?.trim() ?? ''
  return Boolean(t) && isMyshopifyPageUrl(t)
}
