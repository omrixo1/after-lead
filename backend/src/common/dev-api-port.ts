/** Aligné sur `/dev-api-port.mjs` à la racine du monorepo. */
export const DEV_API_PORT = 5001
export const DEV_API_ORIGIN = `http://localhost:${DEV_API_PORT}` as const

const LOCAL_DB_HOSTS = new Set(['127.0.0.1', 'localhost', '::1'])

/**
 * Serveur API de test (`npm run test-server:api`, AFTERLEAD_TEST_SERVER=1) :
 * jamais sur le port dev, jamais sur Supabase. Retourne la raison du refus, sinon null.
 */
export function testServerRefusal(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.AFTERLEAD_TEST_SERVER !== '1') return null
  const port = Number(env.PORT)
  if (!port) return 'PORT must be set explicitly (TEST_API_PORT, default 5099).'
  if (port === DEV_API_PORT) return `PORT ${DEV_API_PORT} is the dev API port.`
  for (const key of ['DATABASE_URL', 'DIRECT_URL'] as const) {
    const value = env[key]
    if (!value) {
      if (key === 'DATABASE_URL') return 'DATABASE_URL is missing.'
      continue
    }
    let host: string
    try {
      host = new URL(value).hostname
    } catch {
      return `${key} is not a valid URL.`
    }
    if (!LOCAL_DB_HOSTS.has(host)) return `${key} must be a local Postgres (got host ${host}).`
  }
  return null
}
