/**
 * Review API (`npm run test-server:api`, reachable from devices through the Cloudflare tunnel)
 * runs on the Supabase DB from backend/.env: merchant logins are limited to the demo tenants.
 * Set only by scripts/test-server.mjs; never active with NODE_ENV=production.
 */
export const REVIEW_TENANT_ALLOWLIST_ENV = 'REVIEW_TENANT_ALLOWLIST'

/** Allowed tenant slugs, or null when the restriction is off. */
export function reviewTenantAllowlist(env: NodeJS.ProcessEnv = process.env): ReadonlySet<string> | null {
  if ((env.NODE_ENV ?? '').trim().toLowerCase() === 'production') return null
  const slugs = (env[REVIEW_TENANT_ALLOWLIST_ENV] ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
  return slugs.length ? new Set(slugs) : null
}

export function isReviewTenantAllowed(
  slug: string | null | undefined,
  allowlist: ReadonlySet<string> | null = reviewTenantAllowlist(),
): boolean {
  if (!allowlist) return true
  return Boolean(slug) && allowlist.has(slug!.trim().toLowerCase())
}
