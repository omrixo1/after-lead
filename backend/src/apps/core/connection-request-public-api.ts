import { PROD_PUBLIC_API_URL, isExternalWebhookTestRuntime } from '../../common/external-webhook-guard'
import {
  extractSupabaseProjectRef,
  resolveRuntimeDatabaseUrl,
} from '../../prisma/db-url'
import { normalizePublicApiBase } from './public-api-url.util'

/** Prod Supabase project ref prefix (sogddoq…). */
export const PROD_SUPABASE_REF_PREFIX = 'sogddoq'

export function isProdSupabaseDatabase(
  url: string | undefined = resolveRuntimeDatabaseUrl(),
): boolean {
  const ref = extractSupabaseProjectRef(url)
  if (ref?.toLowerCase().startsWith(PROD_SUPABASE_REF_PREFIX)) return true
  const haystack = [url, process.env.DATABASE_URL, process.env.DIRECT_URL]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return haystack.includes(PROD_SUPABASE_REF_PREFIX)
}

/**
 * Demandes / install links: when the runtime DB is the prod project, always
 * advertise https://api.afterlead.io — even if local PUBLIC_API_URL is api-dev.
 */
export function demandPublicApiBase(configuredBase: string): string {
  if (isProdSupabaseDatabase()) return PROD_PUBLIC_API_URL
  return normalizePublicApiBase(configuredBase) || configuredBase
}

/** Non-prod API + non-prod DB: do not issue install links from localhost admin. */
export function shouldBlockMarkReadyOnNonProdApi(configuredBase: string): boolean {
  if (isExternalWebhookTestRuntime()) return false
  if (isProdSupabaseDatabase()) return false
  const base = normalizePublicApiBase(configuredBase || '')
  return base !== PROD_PUBLIC_API_URL
}

/** Keep the install path/token; swap the host to the Demandes public API base. */
export function rewriteInstallUrlHost(
  installUrl: string | null | undefined,
  publicApiBase: string,
): string | null {
  if (!installUrl) return null
  try {
    const src = new URL(installUrl)
    const dest = new URL(publicApiBase)
    src.protocol = dest.protocol
    src.host = dest.host
    return src.toString()
  } catch {
    return installUrl
  }
}
