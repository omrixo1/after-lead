import { isBackgroundJobsDisabled } from './background-jobs'
import {
  normalizePublicApiBase,
  readPublicApiUrlFromEnvFile,
} from '../apps/core/public-api-url.util'

/** Production webhook callback base — the only URL allowed for automatic registration. */
export const PROD_PUBLIC_API_URL = 'https://api.afterlead.io'

function envFlagTrue(name: string): boolean {
  const v = (process.env[name] ?? '').trim().toLowerCase()
  return v === '1' || v === 'true' || v === 'yes' || v === 'on'
}

/**
 * Jest worker only — unit tests may exercise registration with mocks.
 * Do not key off NODE_ENV=test alone (guard specs temporarily clear JEST_WORKER_ID).
 */
export function isExternalWebhookTestRuntime(): boolean {
  return Boolean(process.env.JEST_WORKER_ID)
}

/**
 * Block Shopify / carrier webhook registration & boot resync outside true prod.
 * Pass `publicApiUrl` when Nest already resolved PUBLIC_API_URL (preferred).
 */
export function getExternalWebhookMutationBlockReason(
  publicApiUrl?: string | null,
): string | null {
  if (isExternalWebhookTestRuntime()) return null

  if (envFlagTrue('ALLOW_REMOTE_DB')) {
    return 'Skipping external webhook registration/bootstrap (ALLOW_REMOTE_DB=1)'
  }
  if (isBackgroundJobsDisabled()) {
    return 'Skipping external webhook registration/bootstrap (DISABLE_BACKGROUND_JOBS=true)'
  }
  if (process.env.NODE_ENV !== 'production') {
    return `Skipping external webhook registration/bootstrap (NODE_ENV=${process.env.NODE_ENV ?? 'undefined'} ≠ production)`
  }

  const base = normalizePublicApiBase(
    (publicApiUrl?.trim() ||
      process.env.PUBLIC_API_URL?.trim() ||
      readPublicApiUrlFromEnvFile() ||
      '') as string,
  )
  if (base !== PROD_PUBLIC_API_URL) {
    return `Skipping external webhook registration/bootstrap (PUBLIC_API_URL=${base || '(empty)'} ≠ ${PROD_PUBLIC_API_URL})`
  }
  return null
}

export function externalWebhookMutationsAllowed(publicApiUrl?: string | null): boolean {
  return getExternalWebhookMutationBlockReason(publicApiUrl) === null
}
