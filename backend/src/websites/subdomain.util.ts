export const SUBDOMAIN_PATTERN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/

export function normalizeSubdomain(raw: string): string {
  return raw.trim().toLowerCase()
}

export function isValidSubdomain(value: string): boolean {
  return SUBDOMAIN_PATTERN.test(value)
}

export function normalizeSubdomainStem(subdomain: string): string {
  let stem = normalizeSubdomain(subdomain)
  while (/-copie(-\d+)?$/.test(stem)) {
    stem = stem.replace(/-copie(-\d+)?$/, '')
  }
  stem = stem.replace(/-+/g, '-').replace(/^-|-$/g, '')
  return stem || 'site'
}
