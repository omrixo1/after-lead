export function normalizePageSlug(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return '/page'
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`
}

export function normalizeSlugStem(slug: string): string {
  let stem = slug.trim() || '/page'
  while (/-copie(-\d+)?$/.test(stem)) {
    stem = stem.replace(/-copie(-\d+)?$/, '')
  }
  return stem || '/page'
}
