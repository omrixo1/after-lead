/** Origines CORS marchand (afterlead.io / app). */
export function resolveMerchantCorsOrigins(): string[] {
  const defaults = [
    'http://localhost:3000',
    'http://localhost:3003',
    'http://localhost:3005',
    'https://afterlead.io',
    'https://app.afterlead.io',
  ]
  return uniqueOrigins([
    ...defaults,
    ...splitEnv('CORS_ORIGINS'),
    ...envOne('FRONTEND_PUBLIC_URL'),
    ...envOne('FRONTEND_URL'),
  ])
}

/** Origines CORS admin (admin.afterlead.io) — utilisées surtout pour /platform/* et /auth/admin/*. */
export function resolveAdminCorsOrigins(): string[] {
  const defaults = [
    'http://localhost:3004',
    'https://admin.afterlead.io',
  ]
  return uniqueOrigins([
    ...defaults,
    ...splitEnv('ADMIN_CORS_ORIGINS'),
    ...envOne('ADMIN_PUBLIC_URL'),
  ])
}

/** Toutes les origines autorisées (login/refresh partagés). */
export function resolveCorsOrigins(): string[] {
  return uniqueOrigins([...resolveMerchantCorsOrigins(), ...resolveAdminCorsOrigins()])
}

/**
 * Pour une requête donnée : si le path est admin-only, n’autoriser que les origines admin.
 * Sinon autoriser merchant (+ admin pour outils partagés type /apps en console admin).
 */
export function isOriginAllowedForPath(origin: string | undefined, path: string): boolean {
  if (!origin) return true
  const normalized = origin.replace(/\/$/, '')
  const adminOnly =
    path.startsWith('/platform') ||
    path.startsWith('/auth/admin')
  if (adminOnly) {
    return resolveAdminCorsOrigins().includes(normalized)
  }
  // Routes API métier : merchant + admin (la console admin appelle /apps, /orders).
  return resolveCorsOrigins().includes(normalized)
}

function splitEnv(key: string): string[] {
  const raw = process.env[key]?.trim()
  if (!raw) return []
  return raw.split(',').map((s) => s.trim()).filter(Boolean)
}

function envOne(key: string): string[] {
  const v = process.env[key]?.trim()
  return v ? [v] : []
}

function uniqueOrigins(list: string[]): string[] {
  const seen = new Set<string>()
  for (const o of list) {
    const normalized = o.replace(/\/$/, '')
    if (normalized) seen.add(normalized)
  }
  return [...seen]
}
