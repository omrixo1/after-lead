/**
 * Environment guard, shared by app.config.ts (build time) and the app (runtime).
 * Non-production builds talk to an API backed by the Supabase DB with the demo tenant only:
 * they must never point at the production API, and production builds must point at nothing else.
 * Pure (no URL global: React Native's URL is incomplete).
 */

export const APP_ENVS = ['development', 'review', 'production'] as const

export type AppEnv = (typeof APP_ENVS)[number]

export const PROD_API_HOSTS = ['api.afterlead.io', 'app.afterlead.io', 'afterlead.io'] as const

/** Tenants a non-production build may sign in to. */
export const NON_PROD_TENANT_SLUGS = ['wms-demo', 'demo'] as const

export type EnvProblem =
  | 'unknown_app_env'
  | 'invalid_api_url'
  | 'prod_api_in_non_prod'
  | 'non_prod_api_in_prod'
  | 'insecure_api_in_prod'
  | 'prod_env_in_debug'

export type EnvCheck = { ok: true } | { ok: false; problem: EnvProblem }

export function parseAppEnv(value: string | null | undefined): AppEnv | null {
  return (APP_ENVS as readonly string[]).includes(value ?? '') ? (value as AppEnv) : null
}

export type ParsedApiUrl = { protocol: 'http' | 'https'; host: string; port: number | null }

export function parseApiUrl(url: string): ParsedApiUrl | null {
  const m = /^(https?):\/\/([^/:?#\s]+)(?::(\d{1,5}))?(?:[/?#]|$)/i.exec(url.trim())
  if (!m) return null
  return {
    protocol: m[1].toLowerCase() as 'http' | 'https',
    host: m[2].toLowerCase().replace(/\.$/, ''),
    port: m[3] ? Number(m[3]) : null,
  }
}

/** afterlead.io and its subdomains are production, except explicit staging hosts. */
export function isProdApiHost(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '')
  if ((PROD_API_HOSTS as readonly string[]).includes(h)) return true
  if (!h.endsWith('.afterlead.io')) return false
  return !/(^|[.-])staging([.-]|$)/.test(h.slice(0, -'.afterlead.io'.length))
}

export function checkApiUrl(appEnv: AppEnv, apiUrl: string): EnvCheck {
  const parsed = parseApiUrl(apiUrl)
  if (!parsed) return { ok: false, problem: 'invalid_api_url' }
  const prodHost = isProdApiHost(parsed.host)
  if (appEnv === 'production') {
    if (!prodHost) return { ok: false, problem: 'non_prod_api_in_prod' }
    if (parsed.protocol !== 'https') return { ok: false, problem: 'insecure_api_in_prod' }
    return { ok: true }
  }
  if (prodHost) return { ok: false, problem: 'prod_api_in_non_prod' }
  return { ok: true }
}

/** Runtime check: also refuses a production config inside a debug (dev-client) build. */
export function checkRuntimeEnv(input: {
  appEnv: string | null | undefined
  apiUrl: string | null | undefined
  isDebugBuild: boolean
}): EnvCheck {
  const appEnv = parseAppEnv(input.appEnv)
  if (!appEnv) return { ok: false, problem: 'unknown_app_env' }
  if (appEnv === 'production' && input.isDebugBuild) return { ok: false, problem: 'prod_env_in_debug' }
  return checkApiUrl(appEnv, input.apiUrl ?? '')
}

/** Build-time variant: throws so `expo prebuild` / EAS Build fail loudly. */
export function assertBuildEnv(appEnv: string | null | undefined, apiUrl: string | null | undefined): AppEnv {
  const parsedEnv = parseAppEnv(appEnv)
  if (!parsedEnv) {
    throw new Error(`[ops-app] APP_ENV must be one of ${APP_ENVS.join(', ')} (got "${appEnv ?? ''}")`)
  }
  const check = checkApiUrl(parsedEnv, apiUrl ?? '')
  if (!check.ok) {
    const host = parseApiUrl(apiUrl ?? '')?.host ?? 'invalid URL'
    throw new Error(`[ops-app] refusing build: ${check.problem} (APP_ENV=${parsedEnv}, API host=${host})`)
  }
  return parsedEnv
}

export function isTenantAllowed(appEnv: AppEnv, tenantSlug: string): boolean {
  if (appEnv === 'production') return true
  return (NON_PROD_TENANT_SLUGS as readonly string[]).includes(tenantSlug.trim().toLowerCase())
}
