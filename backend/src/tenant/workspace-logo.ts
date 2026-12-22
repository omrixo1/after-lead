/**
 * Workspace display logo resolution.
 * Manual Entreprise (TenantCompany.logo) always wins when set.
 * Then cached Tenant.logoUrl (Shopify Brand GraphQL).
 * Then create-time appearanceDefaults.workspaceLogo.
 */

import { usableLogoUrl } from '@afterlead/shared'

export function workspaceLogoFromAppearance(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const logo = (raw as { workspaceLogo?: unknown }).workspaceLogo
  return typeof logo === 'string' ? usableLogoUrl(logo) : null
}

export function pickWorkspaceLogo(opts: {
  companyLogo?: string | null
  tenantLogoUrl?: string | null
  appearanceLogo?: string | null
}): string | null {
  return (
    usableLogoUrl(opts.companyLogo) ||
    usableLogoUrl(opts.tenantLogoUrl) ||
    usableLogoUrl(opts.appearanceLogo)
  )
}

/** Stable pastel-ish HSL from a string (tenant id / name) for initial avatars. */
export function stableLogoColor(seed: string): string {
  let h = 0
  const s = seed.trim() || '?'
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  const hue = h % 360
  return `hsl(${hue} 42% 42%)`
}
