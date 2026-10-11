/** Handle URL-safe pour produits / collections vitrine. */
export function slugifyStorefrontHandle(raw: string): string {
  const base = raw
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-+/g, '-')
    .slice(0, 120)
  return base.length >= 2 ? base : 'item'
}
