/** Aligné sur `/dev-api-port.mjs` à la racine du monorepo. */
export const DEV_API_PORT = 5001
export const DEV_API_ORIGIN = `http://localhost:${DEV_API_PORT}` as const

/**
 * Serveur API de revue (`npm run test-server:api`, AFTERLEAD_TEST_SERVER=1) : même base que
 * dev:api (backend/.env), jamais sur le port dev, jamais avec les jobs de fond.
 * Retourne la raison du refus, sinon null.
 */
export function testServerRefusal(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.AFTERLEAD_TEST_SERVER !== '1') return null
  const port = Number(env.PORT)
  if (!port) return 'PORT must be set explicitly (TEST_API_PORT, default 5099).'
  if (port === DEV_API_PORT) return `PORT ${DEV_API_PORT} is the dev API port.`
  if (!env.DATABASE_URL) return 'DATABASE_URL is missing.'
  try {
    new URL(env.DATABASE_URL)
  } catch {
    return 'DATABASE_URL is not a valid URL.'
  }
  if (env.DISABLE_BACKGROUND_JOBS !== 'true') return 'DISABLE_BACKGROUND_JOBS must be true.'
  if (!env.REVIEW_TENANT_ALLOWLIST?.trim()) return 'REVIEW_TENANT_ALLOWLIST must list the demo tenant slugs.'
  return null
}
